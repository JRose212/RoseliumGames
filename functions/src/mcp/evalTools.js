// Player Evaluation connector tools - added to the same Pokeball League
// MCP server as list_games/get_game_snapshot/get_game_result/post_result.
// A claude.ai Project (its own custom instructions = Player Eval
// Protocol.md, outside this backend's concern) picks up pending requests
// here and posts results back, on whatever schedule the user sets up -
// same split of responsibility as the results connector, just a
// different data shape (no box score to validate, a single prose
// evaluation instead). A request carries only the Pokemon's identity -
// Claude builds every stat and bit of context itself from the posted box
// scores, so post_eval checks format only. Docs written by the old code
// may still carry a `payload` field; nothing here reads it.
const admin = require("firebase-admin");
const { z } = require("zod");
const { SLOTS, GROUPS } = require("../playerEval/evalConstants");

const db = () => admin.firestore();

// Docs written before teamName was stored on the request fall back to the
// live team doc (never the legacy payload).
const teamNameFor = async (r) => {
  if (r.teamName) return r.teamName;
  if (!r.teamId) return null;
  const teamSnap = await db().collection("teams").doc(r.teamId).get();
  return (teamSnap.exists && teamSnap.data().teamName) || null;
};

const errorResult = (code, message, extra) => ({
  content: [{ type: "text", text: JSON.stringify({ ok: false, errors: [{ code, message, ...extra }] }) }],
  isError: true,
});
const jsonResult = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });

const registerListEvalRequests = (server) => {
  server.registerTool(
    "list_eval_requests",
    {
      description:
        "Lists pending Player Evaluation requests for the Pokeball League - managers requesting a scouting write-up of one of their own players. Includes requests already picked up (status processing) but not yet posted, so a stalled one gets retried on a later run.",
      inputSchema: {},
    },
    async () => {
      const snap = await db().collection("evalRequests").where("status", "in", ["pending", "processing"]).get();
      const requests = await Promise.all(snap.docs.map(async (d) => {
        const r = d.data();
        return {
          requestId: d.id,
          pokemonName: r.pokemonName,
          teamName: await teamNameFor(r),
          status: r.status,
          requestedAt: r.requestedAt ? r.requestedAt.toDate().toISOString() : null,
        };
      }));
      return jsonResult({ ok: true, requests });
    }
  );
};

const registerGetEvalRequest = (server) => {
  server.registerTool(
    "get_eval_request",
    {
      description:
        "Returns one Player Evaluation request: the Pokémon, the requesting team, and the slot it was in when requested. Claude builds all stats and context from the posted box scores. Flips status to processing on first fetch.",
      inputSchema: { requestId: z.string() },
    },
    async (args) => {
      const ref = db().collection("evalRequests").doc(args.requestId);
      const snap = await ref.get();
      if (!snap.exists) return errorResult("NOT_FOUND", `No eval request ${args.requestId}.`);
      const data = snap.data();
      if (data.status === "pending") await ref.update({ status: "processing" });
      else if (data.status !== "processing") {
        return errorResult("NOT_PENDING", `Request ${args.requestId} is already ${data.status}.`);
      }
      return jsonResult({
        ok: true,
        requestId: args.requestId,
        pokemonName: data.pokemonName,
        teamName: await teamNameFor(data),
        teamId: data.teamId,
        slot: data.slot,
        requestedAt: data.requestedAt ? data.requestedAt.toDate().toISOString() : null,
      });
    }
  );
};

const wordCount = (text) => String(text || "").trim().split(/\s+/).filter(Boolean).length;

// Pokemon-name comparison for post_eval. Ignores case, punctuation, and
// spaces vs. hyphens ("Mr. Mime" == "mr-mime"), plus a trailing form
// suffix on either side ("giratina-altered" == "Giratina") - roster names
// come straight from PokeAPI's list endpoint, which tacks forms on.
const slugify = (name) =>
  String(name || "")
    .toLowerCase()
    .trim()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const sameBaseName = (a, b) => {
  const x = slugify(a);
  const y = slugify(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(`${y}-`) || y.startsWith(`${x}-`);
};

const GRADE_VALUES = ["above", "at", "below", "limited_sample"];

// Format-only checks - nothing here compares against stats, since the
// request no longer carries any. requestId is the top-level connector-call
// argument; evalData.requestId must match it.
const validateEval = (evalData, storedPokemonName, requestId) => {
  const errors = [];

  if (evalData.requestId !== requestId) errors.push(`requestId "${evalData.requestId}" doesn't match "${requestId}".`);
  if (!sameBaseName(evalData.pokemonName, storedPokemonName)) {
    errors.push(`pokemonName "${evalData.pokemonName}" doesn't match the requested "${storedPokemonName}".`);
  }

  // grades[].slot holds a baseline GROUP name (QB, WR, OT, ...), not an
  // individual roster slot. An empty array is allowed.
  const grades = Array.isArray(evalData.grades) ? evalData.grades : [];
  grades.forEach((g, i) => {
    const label = `grades[${i}]`;
    if (GROUPS.indexOf(g.slot) === -1) errors.push(`${label}.slot "${g.slot}" isn't a valid group (${GROUPS.join(", ")}).`);
    if (GRADE_VALUES.indexOf(g.grade) === -1) errors.push(`${label}.grade "${g.grade}" must be one of ${GRADE_VALUES.join(", ")}.`);
    if (!Number.isInteger(g.starts) || g.starts < 0) errors.push(`${label}.starts must be a non-negative integer, got ${g.starts}.`);
  });

  const idealSlot = evalData.idealSlot || {};
  if (SLOTS.indexOf(idealSlot.slot) === -1) errors.push(`idealSlot.slot "${idealSlot.slot}" isn't a valid slot name.`);
  if (SLOTS.indexOf(idealSlot.alternate) === -1) errors.push(`idealSlot.alternate "${idealSlot.alternate}" isn't a valid slot name.`);

  const words = wordCount(evalData.evaluation);
  if (!evalData.evaluation || !evalData.evaluation.trim()) errors.push("evaluation must be non-empty.");
  else if (words < 405 || words > 880) errors.push(`evaluation is ${words} words - must be 450-800 (±10%, so 405-880).`);

  return errors;
};

const registerPostEval = (server) => {
  server.registerTool(
    "post_eval",
    {
      description:
        "Posts a completed Player Evaluation for a request. Checks format only (requestId and Pokémon name match the request, valid slot/group names and grade values, evaluation 405-880 words) - stats aren't checked. Any error rejects (nothing saved) and leaves the request's status as 'processing' so it can be fixed and posted again, same run or a later one.",
      inputSchema: {
        requestId: z.string(),
        eval: z.object({
          requestId: z.string(),
          pokemonName: z.string(),
          grades: z.array(
            z.object({ slot: z.string(), starts: z.number().int(), grade: z.string(), basis: z.string().optional(), summary: z.string().optional() })
          ),
          idealSlot: z.object({ slot: z.string(), alternate: z.string(), reasoning: z.string().optional() }),
          evaluation: z.string(),
        }),
      },
    },
    async (args) => {
      const ref = db().collection("evalRequests").doc(args.requestId);
      const snap = await ref.get();
      if (!snap.exists) return errorResult("NOT_FOUND", `No eval request ${args.requestId}.`);
      const data = snap.data();
      if (data.status !== "processing") {
        return errorResult("NOT_PROCESSING", `Request ${args.requestId} is ${data.status}, not processing - call get_eval_request first.`);
      }

      const errors = validateEval(args.eval, data.pokemonName, args.requestId);
      if (errors.length) return jsonResult({ ok: false, errors });

      const result = { ...args.eval, grades: args.eval.grades.map((g) => ({ ...g, basis: g.basis || "stats" })) };
      await ref.update({ status: "done", result, completedAt: admin.firestore.Timestamp.now() });
      return jsonResult({ ok: true, requestId: args.requestId });
    }
  );
};

const registerPostEvalFailure = (server) => {
  server.registerTool(
    "post_eval_failure",
    {
      description:
        "Marks an eval request as failed when it genuinely can't be completed (e.g. the box scores don't have enough on this Pokémon). A failed request doesn't count against the manager's season quota and stops showing up in list_eval_requests - they can submit a new one.",
      inputSchema: { requestId: z.string(), reason: z.string() },
    },
    async (args) => {
      const ref = db().collection("evalRequests").doc(args.requestId);
      const snap = await ref.get();
      if (!snap.exists) return errorResult("NOT_FOUND", `No eval request ${args.requestId}.`);
      const data = snap.data();
      if (data.status === "done") return errorResult("ALREADY_DONE", `Request ${args.requestId} is already done.`);

      await ref.update({ status: "failed", failureReason: args.reason, completedAt: admin.firestore.Timestamp.now() });
      return jsonResult({ ok: true, requestId: args.requestId });
    }
  );
};

const registerEvalTools = (server) => {
  registerListEvalRequests(server);
  registerGetEvalRequest(server);
  registerPostEval(server);
  registerPostEvalFailure(server);
};

module.exports = { registerEvalTools, validateEval };
