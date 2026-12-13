const { z } = require("zod");
const admin = require("firebase-admin");
const boxScoreValidator = require("../../shared/boxScoreValidator");
const resultCore = require("../../shared/resultCore");
const { generateSnapshotForMatchup } = require("../snapshotService");
const { generateSnapshotForChallenge } = require("../exhibitionSnapshotService");
const { registerEvalTools } = require("./evalTools");

const db = () => admin.firestore();
const EXHIBITION_PREFIX = "exh-";

const errorResult = (code, message, extra) => ({
  content: [{ type: "text", text: JSON.stringify({ ok: false, errors: [{ code, message, ...extra }] }) }],
  isError: true,
});
const jsonResult = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });

const teamNameFor = async (uid) => {
  const snap = await db().collection("teams").doc(uid).get();
  return (snap.exists && snap.data().teamName) || "Unknown team";
};

const logCall = async (tool, matchupId, success, errorCode) => {
  try {
    await db().collection("mcpCallLog").add({
      tool,
      matchupId: matchupId || null,
      timestamp: admin.firestore.Timestamp.now(),
      success,
      errorCode: errorCode || null,
    });
  } catch (error) {
    // Logging is best-effort - never let it block the actual tool call.
  }
};

// --- list_games ---

const currentWeek = async () => {
  const unplayedSnap = await db().collection("matchups").where("round", "==", "regular").where("status", "!=", "final").get();
  if (!unplayedSnap.empty) return Math.min(...unplayedSnap.docs.map((d) => d.data().week));
  const allSnap = await db().collection("matchups").get();
  const weeks = allSnap.docs.map((d) => d.data().week);
  return weeks.length ? Math.max(...weeks) : null;
};

const registerListGames = (server) => {
  server.registerTool(
    "list_games",
    {
      description:
        "Lists Pokeball League matchups so Claude can find the game the user means. With no arguments, defaults to the current week. Home/away match the game's actual Home Team/Away Team, not schedule display order.",
      inputSchema: {
        week: z.number().int().optional(),
        day: z.enum(["Thu", "Sun", "Mon"]).optional(),
        status: z.enum(["scheduled", "snapshotted", "final"]).optional(),
        includeExhibitions: z.boolean().optional(),
      },
    },
    async (args) => {
      const week = args.week ?? (await currentWeek());
      let query = db().collection("matchups");
      if (week !== null && week !== undefined) query = query.where("week", "==", week);
      const snap = await query.get();
      const dayMap = { thu: "Thu", sun: "Sun", mon: "Mon" };
      let games = await Promise.all(
        snap.docs.map(async (d) => {
          const m = d.data();
          const virtualStatus = m.status === "final" ? "final" : m.hasSnapshot ? "snapshotted" : "scheduled";
          return {
            matchupId: d.id,
            week: m.week,
            day: dayMap[m.day] || m.day,
            kickoff: m.date ? m.date.toDate().toISOString() : null,
            homeTeam: await teamNameFor(m.homeUid),
            awayTeam: await teamNameFor(m.awayUid),
            status: virtualStatus,
            hasSnapshot: Boolean(m.hasSnapshot),
            snapshotAt: m.snapshotAt ? m.snapshotAt.toDate().toISOString() : null,
            snapshotLate: Boolean(m.snapshotLate),
            isExhibition: false,
          };
        })
      );
      if (args.day) games = games.filter((g) => g.day === args.day);
      if (args.status) games = games.filter((g) => g.status === args.status);

      if (args.includeExhibitions) {
        const challengesSnap = await db().collection("challenges").where("status", "in", ["accepted", "final"]).get();
        const exhibitions = await Promise.all(
          challengesSnap.docs.map(async (d) => {
            const c = d.data();
            return {
              matchupId: `${EXHIBITION_PREFIX}${d.id}`,
              week: null,
              day: "Exhibition",
              kickoff: null,
              homeTeam: await teamNameFor(c.toUid),
              awayTeam: await teamNameFor(c.fromUid),
              status: c.status === "final" ? "final" : "snapshotted",
              hasSnapshot: true,
              snapshotAt: null,
              snapshotLate: false,
              isExhibition: true,
            };
          })
        );
        games = games.concat(args.status ? exhibitions.filter((g) => g.status === args.status) : exhibitions);
      }

      await logCall("list_games", null, true);
      return jsonResult({ ok: true, games });
    }
  );
};

// --- get_game_snapshot ---

const registerGetGameSnapshot = (server) => {
  server.registerTool(
    "get_game_snapshot",
    {
      description:
        "Returns the frozen kickoff data for one game - rosters and training as of kickoff, never generated live. Errors NO_SNAPSHOT if the game hasn't kicked off (or, for an exhibition, if the opponent hasn't accepted yet).",
      inputSchema: { matchupId: z.string() },
    },
    async (args) => {
      const { matchupId } = args;
      try {
        if (matchupId.startsWith(EXHIBITION_PREFIX)) {
          const challengeId = matchupId.slice(EXHIBITION_PREFIX.length);
          const { challenge, snapshotText } = await generateSnapshotForChallenge(challengeId);
          if (!["accepted", "final"].includes(challenge.status)) {
            await logCall("get_game_snapshot", matchupId, false, "NO_SNAPSHOT");
            return errorResult("NO_SNAPSHOT", "This exhibition hasn't been accepted yet - both lineups must be locked in first.");
          }
          await logCall("get_game_snapshot", matchupId, true);
          return jsonResult({
            ok: true,
            matchupId,
            week: null,
            homeTeam: await teamNameFor(challenge.toUid),
            awayTeam: await teamNameFor(challenge.fromUid),
            isExhibition: true,
            snapshotAt: null,
            snapshotLate: false,
            snapshotSource: "lineup",
            snapshotText,
          });
        }

        const snapDoc = await db().collection("matchupSnapshots").doc(matchupId).get();
        if (!snapDoc.exists) {
          const matchupDoc = await db().collection("matchups").doc(matchupId).get();
          const kickoff = matchupDoc.exists && matchupDoc.data().date ? matchupDoc.data().date.toDate().toISOString() : null;
          await logCall("get_game_snapshot", matchupId, false, "NO_SNAPSHOT");
          return errorResult("NO_SNAPSHOT", "This game hasn't kicked off yet - no snapshot exists.", { kickoff });
        }
        const data = snapDoc.data();
        await logCall("get_game_snapshot", matchupId, true);
        return jsonResult({
          ok: true,
          matchupId,
          week: data.week,
          homeTeam: await teamNameFor(data.homeUid),
          awayTeam: await teamNameFor(data.awayUid),
          isExhibition: false,
          snapshotAt: data.snapshotAt ? data.snapshotAt.toDate().toISOString() : null,
          snapshotLate: Boolean(data.snapshotLate),
          snapshotSource: data.snapshotSource,
          snapshotText: data.snapshotText,
        });
      } catch (error) {
        await logCall("get_game_snapshot", matchupId, false, "ERROR");
        return errorResult("NOT_FOUND", error.message);
      }
    }
  );
};

// --- get_game_result ---

const registerGetGameResult = (server) => {
  server.registerTool(
    "get_game_result",
    {
      description: "Returns the posted result for a final game (for re-score checks). Latest version by default.",
      inputSchema: { matchupId: z.string(), version: z.number().int().optional() },
    },
    async (args) => {
      const { matchupId, version } = args;
      try {
        if (matchupId.startsWith(EXHIBITION_PREFIX)) {
          const challengeId = matchupId.slice(EXHIBITION_PREFIX.length);
          const [challengeDoc, resultDoc] = await Promise.all([
            db().collection("challenges").doc(challengeId).get(),
            db().collection("challengeResults").doc(challengeId).get(),
          ]);
          if (!challengeDoc.exists || challengeDoc.data().status !== "final") {
            return errorResult("NOT_FINAL", "This exhibition doesn't have a posted result yet.");
          }
          const c = challengeDoc.data();
          const r = resultDoc.exists ? resultDoc.data() : {};
          return jsonResult({
            ok: true,
            matchupId,
            homeScore: c.homeScore,
            awayScore: c.awayScore,
            driveSummary: r.driveSummary || "",
            shortSummary: r.shortSummary || "",
            boxScore: { home: r.home || [], away: r.away || [] },
            version: 1,
            postedAt: r.enteredAt ? r.enteredAt.toDate().toISOString() : null,
            postedVia: "admin_form",
          });
        }

        if (version) {
          const versionDoc = await db().collection("matchupResults").doc(matchupId).collection("versions").doc(String(version)).get();
          if (!versionDoc.exists) return errorResult("NOT_FOUND", `No version ${version} for this matchup.`);
          const v = versionDoc.data();
          return jsonResult({
            ok: true,
            matchupId,
            homeScore: v.homeScore,
            awayScore: v.awayScore,
            driveSummary: v.driveSummary,
            shortSummary: v.shortSummary,
            boxScore: v.boxScore,
            version: v.version,
            postedAt: v.postedAt ? v.postedAt.toDate().toISOString() : null,
            postedVia: v.postedVia,
          });
        }

        const [matchupDoc, boxDoc] = await Promise.all([
          db().collection("matchups").doc(matchupId).get(),
          db().collection("boxScores").doc(matchupId).get(),
        ]);
        if (!matchupDoc.exists || matchupDoc.data().status !== "final") {
          return errorResult("NOT_FINAL", "This game doesn't have a posted result yet.");
        }
        const m = matchupDoc.data();
        const box = boxDoc.exists ? boxDoc.data() : { home: [], away: [] };
        return jsonResult({
          ok: true,
          matchupId,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          driveSummary: m.driveSummary || "",
          shortSummary: m.shortSummary || "",
          boxScore: { home: box.home || [], away: box.away || [] },
          version: m.resultVersion || 1,
          postedAt: null,
          postedVia: (m.resultVersion || 1) > 0 ? undefined : "admin_form",
        });
      } catch (error) {
        return errorResult("ERROR", error.message);
      }
    }
  );
};

// --- post_result ---

const postRegularResult = async (args) => {
  const { matchupId, homeScore, awayScore, driveSummary, shortSummary, boxScore, overwrite, acknowledgeWarnings } = args;
  const matchupDoc = await db().collection("matchups").doc(matchupId).get();
  if (!matchupDoc.exists) return errorResult("NOT_FOUND", `Matchup ${matchupId} not found.`);
  const matchup = matchupDoc.data();

  if (!matchup.hasSnapshot) return errorResult("NO_SNAPSHOT", "This game has no snapshot yet - it hasn't kicked off.");
  if (matchup.status === "final" && !overwrite) return errorResult("ALREADY_FINAL", "This game already has a result. Pass overwrite:true to replace it.");

  const snapDoc = await db().collection("matchupSnapshots").doc(matchupId).get();
  const roster = snapDoc.exists ? snapDoc.data().roster : undefined;
  const { errors, warnings } = boxScoreValidator.validateBoxScore({ boxScore, homeScore, awayScore, round: matchup.round, roster });
  if (errors.length) {
    await logCall("post_result", matchupId, false, "VALIDATION_ERROR");
    return jsonResult({ ok: false, errors, warnings: [] });
  }
  if (warnings.length && !acknowledgeWarnings) {
    await logCall("post_result", matchupId, false, "WARNINGS_NOT_ACKNOWLEDGED");
    return jsonResult({ ok: false, errors: [], warnings });
  }

  const [homeTeamDoc, awayTeamDoc] = await Promise.all([
    db().collection("teams").doc(matchup.homeUid).get(),
    db().collection("teams").doc(matchup.awayUid).get(),
  ]);
  const plan = resultCore.computeResultWritePlan({
    matchup,
    homeScore,
    awayScore,
    driveSummary: driveSummary || "",
    shortSummary: shortSummary || "",
    injuredSlots: [],
    teamBonusSessions: {
      [matchup.homeUid]: (homeTeamDoc.exists && homeTeamDoc.data().training?.bonusSessionsAvailable) || 0,
      [matchup.awayUid]: (awayTeamDoc.exists && awayTeamDoc.data().training?.bonusSessionsAvailable) || 0,
    },
    homeTeamName: (homeTeamDoc.exists && homeTeamDoc.data().teamName) || "Unknown team",
    awayTeamName: (awayTeamDoc.exists && awayTeamDoc.data().teamName) || "Unknown team",
  });

  const batch = db().batch();
  batch.update(db().collection("matchups").doc(matchupId), plan.matchupUpdate);
  Object.entries(plan.teamUpdates).forEach(([uid, fields]) => batch.update(db().collection("teams").doc(uid), fields));
  batch.set(db().collection("boxScores").doc(matchupId), { home: boxScore.home, away: boxScore.away, enteredAt: admin.firestore.Timestamp.now(), enteredBy: "connector" });
  batch.set(db().collection("matchupResults").doc(matchupId).collection("versions").doc(String(plan.resultVersion)), {
    matchupId,
    version: plan.resultVersion,
    homeScore,
    awayScore,
    driveSummary: driveSummary || "",
    shortSummary: shortSummary || "",
    boxScore,
    postedAt: admin.firestore.Timestamp.now(),
    postedVia: "connector",
    warningsAcknowledged: Boolean(acknowledgeWarnings && warnings.length),
  });
  if (plan.announceText) {
    batch.set(db().collection("chatMessages").doc(), {
      uid: "connector",
      system: true,
      text: plan.announceText,
      createdAt: admin.firestore.Timestamp.now(),
    });
  }
  await batch.commit();
  await logCall("post_result", matchupId, true);
  return jsonResult({ ok: true, matchupId, version: plan.resultVersion, homeScore, awayScore, warnings });
};

const postExhibitionResult = async (args) => {
  const { matchupId, homeScore, awayScore, driveSummary, shortSummary, boxScore, overwrite, acknowledgeWarnings } = args;
  const challengeId = matchupId.slice(EXHIBITION_PREFIX.length);
  const challengeDoc = await db().collection("challenges").doc(challengeId).get();
  if (!challengeDoc.exists) return errorResult("NOT_FOUND", `Exhibition ${challengeId} not found.`);
  const challenge = challengeDoc.data();

  if (!["accepted", "final"].includes(challenge.status)) return errorResult("NO_SNAPSHOT", "This exhibition hasn't been accepted yet.");
  if (challenge.status === "final" && !overwrite) return errorResult("ALREADY_FINAL", "This exhibition already has a result. Pass overwrite:true to replace it.");
  if (homeScore === awayScore) return errorResult("TIE_NOT_ALLOWED", "Exhibitions can't end in a tie.");

  const [homeLineupDoc, awayLineupDoc] = await Promise.all([
    db().collection("challengeLineups").doc(`${challengeId}_${challenge.toUid}`).get(),
    db().collection("challengeLineups").doc(`${challengeId}_${challenge.fromUid}`).get(),
  ]);
  const { pokemonPositions } = require("../../shared/constants");
  const rosterByPosition = (doc) => {
    const slots = (doc.exists && doc.data().slots) || {};
    const map = {};
    pokemonPositions.forEach((pos) => {
      if (slots[pos]) map[pos] = slots[pos].pokemonName;
    });
    return map;
  };
  const roster = { home: rosterByPosition(homeLineupDoc), away: rosterByPosition(awayLineupDoc) };
  const { errors, warnings } = boxScoreValidator.validateBoxScore({ boxScore, homeScore, awayScore, round: "exhibition", roster });
  if (errors.length) return jsonResult({ ok: false, errors, warnings: [] });
  if (warnings.length && !acknowledgeWarnings) return jsonResult({ ok: false, errors: [], warnings });

  const winnerUid = homeScore > awayScore ? challenge.toUid : challenge.fromUid;
  const ts = admin.firestore.Timestamp.now();
  const batch = db().batch();
  batch.update(db().collection("challenges").doc(challengeId), {
    status: "final",
    homeScore,
    awayScore,
    winnerUid,
    ...(challenge.status === "final" ? { resultUpdatedAt: ts } : { finalizedAt: ts }),
  });
  batch.set(db().collection("challengeResults").doc(challengeId), {
    driveSummary: driveSummary || "",
    shortSummary: shortSummary || "",
    home: boxScore.home,
    away: boxScore.away,
    enteredAt: ts,
    enteredBy: "connector",
  });
  await batch.commit();
  await logCall("post_result", matchupId, true);
  return jsonResult({ ok: true, matchupId, version: 1, homeScore, awayScore, warnings });
};

const registerPostResult = (server) => {
  server.registerTool(
    "post_result",
    {
      description:
        "Declares the result for a game, same as the admin's declare-result form. Validates the box score fully before saving - any error rejects and saves nothing; warnings-only requires acknowledgeWarnings:true. Requires a snapshot to exist. Already-final games need overwrite:true to replace.",
      inputSchema: {
        matchupId: z.string(),
        homeScore: z.number().int(),
        awayScore: z.number().int(),
        driveSummary: z.string().optional(),
        shortSummary: z.string().optional(),
        boxScore: z.object({ home: z.array(z.any()), away: z.array(z.any()) }),
        overwrite: z.boolean().optional(),
        acknowledgeWarnings: z.boolean().optional(),
      },
    },
    async (args) => {
      try {
        if (args.matchupId.startsWith(EXHIBITION_PREFIX)) return await postExhibitionResult(args);
        return await postRegularResult(args);
      } catch (error) {
        await logCall("post_result", args.matchupId, false, "ERROR");
        return errorResult("ERROR", error.message);
      }
    }
  );
};

const registerTools = (server) => {
  registerListGames(server);
  registerGetGameSnapshot(server);
  registerGetGameResult(server);
  registerPostResult(server);
  registerEvalTools(server);
};

module.exports = { registerTools };
