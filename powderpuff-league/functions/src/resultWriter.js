const admin = require("firebase-admin");

const db = () => admin.firestore();

// Mirrors powderpuff-league/pokemon-schedule.js's submitResult() exactly -
// same bonus-session undo/reapply on a winner change, same
// first-declaration lineup save, same announce-text shape - just over the
// Admin SDK instead of the client SDK, and reading the frozen snapshot's
// lineups instead of "whatever's in teams/{uid}.slots right now" (which
// is what the browser form does, safe there only because a human is
// looking at the live roster at the moment they submit; here nothing
// human reviews this, so the frozen-at-kickoff lineup is what actually
// gets saved).
const computeWritePlan = ({ matchup, homeScore, awayScore, driveSummary, shortSummary, homeTeam, awayTeam, homeLineupFromSnapshot, awayLineupFromSnapshot, teamNameOf }) => {
  const winnerUid = homeScore === awayScore ? null : homeScore > awayScore ? matchup.homeUid : matchup.awayUid;
  const isFirstDeclaration = matchup.status !== "final";
  const scoreChanged = homeScore !== matchup.homeScore || awayScore !== matchup.awayScore;
  const previousWinnerUid = matchup.winnerUid || null;
  const winnerChanged = winnerUid !== previousWinnerUid;

  const teamUpdates = new Map();
  const mergeTeamUpdate = (uid, fields) => teamUpdates.set(uid, Object.assign(teamUpdates.get(uid) || {}, fields));

  const matchupFields = {};
  const exhibition = matchup.round === "exhibition";
  const bonusOf = (uid) => ((uid === matchup.homeUid ? homeTeam : awayTeam) || {}).training?.bonusSessionsAvailable || 0;

  if (!exhibition && winnerChanged) {
    const opponentOf = (uid) => (uid === matchup.homeUid ? matchup.awayUid : matchup.homeUid);
    const bonus = new Map([matchup.homeUid, matchup.awayUid].map((uid) => [uid, bonusOf(uid)]));
    if (previousWinnerUid) {
      const previousLoserUid = opponentOf(previousWinnerUid);
      bonus.set(previousWinnerUid, bonus.get(previousWinnerUid) + (matchup.bonusClearedFromWinner || 0));
      bonus.set(previousLoserUid, Math.max(0, bonus.get(previousLoserUid) - 1));
    }
    matchupFields.bonusClearedFromWinner = 0;
    if (winnerUid) {
      const loserUid = opponentOf(winnerUid);
      matchupFields.bonusClearedFromWinner = bonus.get(winnerUid);
      bonus.set(winnerUid, 0);
      bonus.set(loserUid, bonus.get(loserUid) + 1);
    }
    bonus.forEach((sessions, uid) => mergeTeamUpdate(uid, { "training.bonusSessionsAvailable": sessions }));
  }

  if (isFirstDeclaration || !matchup.finalizedAt) {
    matchupFields.finalizedAt = admin.firestore.Timestamp.now();
  }
  if (!matchup.homeLineup) matchupFields.homeLineup = homeLineupFromSnapshot || {};
  if (!matchup.awayLineup) matchupFields.awayLineup = awayLineupFromSnapshot || {};

  const gameLabel = exhibition ? `Thanksgiving Exhibition, Week ${matchup.week}` : `Week ${matchup.week}`;
  const resultText = winnerUid
    ? `${teamNameOf(winnerUid)} defeated ${teamNameOf(winnerUid === matchup.homeUid ? matchup.awayUid : matchup.homeUid)} ${Math.max(homeScore, awayScore)}-${Math.min(homeScore, awayScore)} (${gameLabel})`
    : `${teamNameOf(matchup.homeUid)} and ${teamNameOf(matchup.awayUid)} tied ${homeScore}-${awayScore} (${gameLabel})`;
  const announceText = isFirstDeclaration ? resultText : scoreChanged ? `Score updated: ${resultText}` : null;

  return {
    matchupUpdate: { homeScore, awayScore, winnerUid, driveSummary, shortSummary, status: "final", ...matchupFields },
    teamUpdates: Object.fromEntries(teamUpdates),
    winnerUid,
    announceText,
  };
};

// Once a week's matchups are all final, release the league-wide roster
// lock set at snapshot time - it's a single switch, not per-team, so it
// only makes sense to flip back once nothing in that week is still
// pending (same week-at-a-time granularity the snapshot job itself uses).
const maybeUnlockRosters = async (week) => {
  const snap = await db().collection("matchups").where("week", "==", week).get();
  const stillPending = snap.docs.some((d) => d.data().status !== "final");
  if (!stillPending) {
    await db().collection("leagueSettings").doc("current").set({ rostersLocked: false }, { merge: true });
  }
};

const postDiscord = async (text) => {
  const { discordWebhookUrl, discordMessagePrefix } = require("./constants");
  if (!discordWebhookUrl) return;
  try {
    await fetch(discordWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: `${discordMessagePrefix}${text}` }),
    });
  } catch (error) {
    // Best-effort only, same as every other Discord mirror in this app.
  }
};

// The actual write: computes the plan, commits it, posts the announcement
// (chat + Discord), and releases the roster lock once the whole week is
// done. Returns { winnerUid, announceText }.
const applyResult = async ({ matchup, homeScore, awayScore, driveSummary, shortSummary, homeLineupFromSnapshot, awayLineupFromSnapshot }) => {
  const [homeTeamSnap, awayTeamSnap] = await Promise.all([
    db().collection("teams").doc(matchup.homeUid).get(),
    db().collection("teams").doc(matchup.awayUid).get(),
  ]);
  const homeTeam = homeTeamSnap.exists ? homeTeamSnap.data() : {};
  const awayTeam = awayTeamSnap.exists ? awayTeamSnap.data() : {};
  const teamNameOf = (uid) => ((uid === matchup.homeUid ? homeTeam : awayTeam) || {}).teamName || "Unnamed Team";

  const plan = computeWritePlan({
    matchup,
    homeScore,
    awayScore,
    driveSummary,
    shortSummary,
    homeTeam,
    awayTeam,
    homeLineupFromSnapshot,
    awayLineupFromSnapshot,
    teamNameOf,
  });

  const batch = db().batch();
  batch.update(db().collection("matchups").doc(matchup.id), plan.matchupUpdate);
  Object.entries(plan.teamUpdates).forEach(([uid, fields]) => batch.update(db().collection("teams").doc(uid), fields));
  if (plan.announceText) {
    batch.set(db().collection("chatMessages").doc(), {
      uid: "connector",
      system: true,
      text: plan.announceText,
      createdAt: admin.firestore.Timestamp.now(),
    });
  }
  await batch.commit();

  if (plan.announceText) await postDiscord(plan.announceText);
  await maybeUnlockRosters(matchup.week);

  return { winnerUid: plan.winnerUid, announceText: plan.announceText };
};

module.exports = { applyResult };
