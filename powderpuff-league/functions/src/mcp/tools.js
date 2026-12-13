const { z } = require("zod");
const admin = require("firebase-admin");
const { applyResult } = require("../resultWriter");

const db = () => admin.firestore();

const errorResult = (code, message, extra) => ({
  content: [{ type: "text", text: JSON.stringify({ ok: false, errors: [{ code, message, ...extra }] }) }],
  isError: true,
});
const jsonResult = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }] });

const teamNameFor = async (uid) => {
  const snap = await db().collection("teams").doc(uid).get();
  return (snap.exists && snap.data().teamName) || "Unknown team";
};

// --- list_games ---

const currentWeek = async () => {
  const unplayedSnap = await db().collection("matchups").where("status", "!=", "final").get();
  const weeks = unplayedSnap.docs.map((d) => d.data().week).filter((w) => w !== undefined && w !== null);
  if (weeks.length) return Math.min(...weeks);
  const allSnap = await db().collection("matchups").get();
  const allWeeks = allSnap.docs.map((d) => d.data().week).filter((w) => w !== undefined && w !== null);
  return allWeeks.length ? Math.max(...allWeeks) : null;
};

const registerListGames = (server) => {
  server.registerTool(
    "list_games",
    {
      description:
        "Lists Powderpuff League matchups so Claude can find the games to post results for. With no arguments, defaults to the current week. Every matchup in a week shares one kickoff moment - there is no per-game day/time.",
      inputSchema: {
        week: z.number().int().optional(),
        status: z.enum(["scheduled", "snapshotted", "final"]).optional(),
      },
    },
    async (args) => {
      const week = args.week ?? (await currentWeek());
      let query = db().collection("matchups");
      if (week !== null && week !== undefined) query = query.where("week", "==", week);
      const snap = await query.get();
      let games = await Promise.all(
        snap.docs.map(async (d) => {
          const m = d.data();
          const virtualStatus = m.status === "final" ? "final" : m.hasSnapshot ? "snapshotted" : "scheduled";
          return {
            matchupId: d.id,
            week: m.week,
            round: m.round || "regular",
            kickoff: m.date ? m.date.toDate().toISOString() : null,
            homeTeam: await teamNameFor(m.homeUid),
            awayTeam: await teamNameFor(m.awayUid),
            status: virtualStatus,
            hasSnapshot: Boolean(m.hasSnapshot),
            snapshotAt: m.snapshotAt ? m.snapshotAt.toDate().toISOString() : null,
          };
        })
      );
      if (args.status) games = games.filter((g) => g.status === args.status);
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
        "Returns the frozen kickoff data for one game - rosters and training as of kickoff, never generated live. Errors NO_SNAPSHOT if the game hasn't kicked off yet (snapshots are taken automatically every Sunday at noon Eastern).",
      inputSchema: { matchupId: z.string() },
    },
    async (args) => {
      const { matchupId } = args;
      try {
        const snapDoc = await db().collection("matchupSnapshots").doc(matchupId).get();
        if (!snapDoc.exists) {
          const matchupDoc = await db().collection("matchups").doc(matchupId).get();
          if (!matchupDoc.exists) return errorResult("NOT_FOUND", `Matchup ${matchupId} not found.`);
          const kickoff = matchupDoc.data().date ? matchupDoc.data().date.toDate().toISOString() : null;
          return errorResult("NO_SNAPSHOT", "This game hasn't kicked off yet - no snapshot exists.", { kickoff });
        }
        const data = snapDoc.data();
        return jsonResult({
          ok: true,
          matchupId,
          week: data.week,
          homeTeam: await teamNameFor(data.homeUid),
          awayTeam: await teamNameFor(data.awayUid),
          snapshotAt: data.snapshotAt ? data.snapshotAt.toDate().toISOString() : null,
          snapshotText: data.snapshotText,
        });
      } catch (error) {
        return errorResult("ERROR", error.message);
      }
    }
  );
};

// --- get_game_result ---

const registerGetGameResult = (server) => {
  server.registerTool(
    "get_game_result",
    {
      description: "Returns the posted result for a final game - final score, short summary, and drive summary. There is no box score in Powderpuff League.",
      inputSchema: { matchupId: z.string() },
    },
    async (args) => {
      try {
        const matchupDoc = await db().collection("matchups").doc(args.matchupId).get();
        if (!matchupDoc.exists) return errorResult("NOT_FOUND", `Matchup ${args.matchupId} not found.`);
        const m = matchupDoc.data();
        if (m.status !== "final") return errorResult("NOT_FINAL", "This game doesn't have a posted result yet.");
        return jsonResult({
          ok: true,
          matchupId: args.matchupId,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          winnerUid: m.winnerUid || null,
          driveSummary: m.driveSummary || "",
          shortSummary: m.shortSummary || "",
          finalizedAt: m.finalizedAt ? m.finalizedAt.toDate().toISOString() : null,
        });
      } catch (error) {
        return errorResult("ERROR", error.message);
      }
    }
  );
};

// --- post_result ---

const registerPostResult = (server) => {
  server.registerTool(
    "post_result",
    {
      description:
        "Posts the final result for a game: score, short summary, drive summary. No box score - Powderpuff League only ever has these three things. Runs fully unattended, no approval needed. Requires a snapshot to exist (games snapshot automatically at kickoff). Already-final games need overwrite:true to replace. Regular-season games may tie; playoff games may not.",
      inputSchema: {
        matchupId: z.string(),
        homeScore: z.number().int().nonnegative(),
        awayScore: z.number().int().nonnegative(),
        driveSummary: z.string().min(1),
        shortSummary: z.string().min(1),
        overwrite: z.boolean().optional(),
      },
    },
    async (args) => {
      const { matchupId, homeScore, awayScore, driveSummary, shortSummary, overwrite } = args;
      try {
        const matchupDoc = await db().collection("matchups").doc(matchupId).get();
        if (!matchupDoc.exists) return errorResult("NOT_FOUND", `Matchup ${matchupId} not found.`);
        const matchup = { id: matchupDoc.id, ...matchupDoc.data() };

        if (!matchup.hasSnapshot) return errorResult("NO_SNAPSHOT", "This game has no snapshot yet - it hasn't kicked off.");
        if (matchup.status === "final" && !overwrite) {
          return errorResult("ALREADY_FINAL", "This game already has a posted result. Pass overwrite:true to replace it.");
        }
        if (homeScore === awayScore && matchup.round === "playoff") {
          return errorResult("TIE_NOT_ALLOWED", "Playoff games can't end in a tie.");
        }

        let homeLineupFromSnapshot;
        let awayLineupFromSnapshot;
        if (!matchup.homeLineup || !matchup.awayLineup) {
          const snapDoc = await db().collection("matchupSnapshots").doc(matchupId).get();
          if (snapDoc.exists) {
            homeLineupFromSnapshot = snapDoc.data().homeLineup;
            awayLineupFromSnapshot = snapDoc.data().awayLineup;
          }
        }

        const { winnerUid, announceText } = await applyResult({
          matchup,
          homeScore,
          awayScore,
          driveSummary,
          shortSummary,
          homeLineupFromSnapshot,
          awayLineupFromSnapshot,
        });

        return jsonResult({ ok: true, matchupId, homeScore, awayScore, winnerUid, announceText });
      } catch (error) {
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
};

module.exports = { registerTools };
