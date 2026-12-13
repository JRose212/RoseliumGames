// Player Evaluation connector tools - added to the same Pokeball League
// MCP server as list_games/get_game_snapshot/get_game_result/post_result.
// A claude.ai Project (its own custom instructions = Player Eval
// Protocol.md, outside this backend's concern) picks up pending requests
// here and posts results back, on whatever schedule the user sets up -
// same split of responsibility as the results connector, just a
// different data shape (no box score to validate, a single prose
// evaluation instead).
const admin = require("firebase-admin");
const { z } = require("zod");
const { SLOTS, TRENCH_GROUPS } = require("../playerEval/evalConstants");

const db = () => admin.firestore();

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
      const requests = snap.docs.map((d) => {
        const r = d.data();
        return {
          requestId: d.id,
          pokemonName: r.pokemonName,
          teamName: r.payload && r.payload.manager ? r.payload.manager.teamName : undefined,
          status: r.status,
          requestedAt: r.requestedAt ? r.requestedAt.toDate().toISOString() : null,
        };
      });
      return jsonResult({ ok: true, requests });
    }
  );
};

const registerGetEvalRequest = (server) => {
  server.registerTool(
    "get_eval_request",
    {
      description:
        "Returns the full payload JSON for one Player Evaluation request - everything needed to write the eval per Player Eval Protocol.md. Flips the request to status 'processing' on first fetch; safe to call again on an already-processing request (just re-returns the same payload).",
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
      return jsonResult({ ok: true, requestId: args.requestId, payload: data.payload });
    }
  );
};

const wordCount = (text) => String(text || "").trim().split(/\s+/).filter(Boolean).length;

const validateEval = (evalData, payload) => {
  const errors = [];

  if (evalData.requestId !== payload.requestId) errors.push(`requestId "${evalData.requestId}" doesn't match the payload's "${payload.requestId}".`);
  if (evalData.pokemonName !== payload.player.pokemonName) errors.push(`pokemonName "${evalData.pokemonName}" doesn't match the payload's "${payload.player.pokemonName}".`);

  const grades = Array.isArray(evalData.grades) ? evalData.grades : [];
  if (!grades.length) errors.push("grades must have at least one entry.");
  grades.forEach((g, i) => {
    const stored = payload.playerPerStart[g.slot];
    if (!stored) {
      errors.push(`grades[${i}].slot "${g.slot}" isn't a group the player started in this payload.`);
      return;
    }
    if (g.starts !== stored.starts) errors.push(`grades[${i}].starts ${g.starts} doesn't match the payload's ${stored.starts} for ${g.slot}.`);
    const storedGrade = stored.statGrade.grade;
    if (storedGrade === "limited_sample") {
      if (g.grade !== "limited_sample") errors.push(`grades[${i}].grade must be "limited_sample" for ${g.slot} (starts < 3) - never override it.`);
    } else if (g.grade !== storedGrade) {
      const bandOf = { below: 0, at: 1, above: 2 };
      const oneBandMove =
        TRENCH_GROUPS.indexOf(g.slot) !== -1 &&
        g.basis === "stats+notes" &&
        bandOf[g.grade] !== undefined &&
        Math.abs(bandOf[g.grade] - bandOf[storedGrade]) === 1;
      if (!oneBandMove) {
        errors.push(
          `grades[${i}].grade "${g.grade}" doesn't match statGrade.grade "${storedGrade}" for ${g.slot}, and isn't an allowed one-band move (basis stats+notes, trench group only).`
        );
      }
    }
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
        "Posts a completed Player Evaluation for a request. Validated against the stored payload before saving - any error rejects (nothing saved) and leaves the request's status as 'processing' so it can be fixed and posted again, same run or a later one.",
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

      const errors = validateEval(args.eval, data.payload);
      if (errors.length) return jsonResult({ ok: false, errors });

      await ref.update({ status: "done", result: args.eval, completedAt: admin.firestore.Timestamp.now() });
      return jsonResult({ ok: true, requestId: args.requestId });
    }
  );
};

const registerEvalTools = (server) => {
  registerListEvalRequests(server);
  registerGetEvalRequest(server);
  registerPostEval(server);
};

module.exports = { registerEvalTools, validateEval };
