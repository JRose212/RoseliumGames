const admin = require("firebase-admin");
const { generateSnapshotForMatchup, saveSnapshot } = require("./snapshotService");

const db = () => admin.firestore();

// Matchups past kickoff, not final, not yet snapshotted. "status != final"
// is a safe query filter (every matchup has always had a status); the
// hasSnapshot/date checks are done in memory for the same reason the
// Pokeball League's job does this - a raw inequality query on a field
// that didn't always exist would silently skip older docs.
const findDueMatchups = async (nowMs) => {
  const snap = await db().collection("matchups").where("status", "!=", "final").get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((m) => !m.hasSnapshot && m.date && m.date.toMillis() <= nowMs);
};

// Called by the weekly Sunday-noon scheduled function. Every matchup in a
// week shares the same kickoff moment here, so one sweep naturally
// freezes the whole week at once - no per-game timing to track. Returns
// the ids it snapshotted.
const runSnapshotSweep = async () => {
  const nowMs = Date.now();
  const due = await findDueMatchups(nowMs);
  for (const matchup of due) {
    const { snapshotText, homeLineup, awayLineup } = await generateSnapshotForMatchup(matchup.id);
    await saveSnapshot(matchup, { snapshotText, homeLineup, awayLineup });
  }
  return due.map((m) => m.id);
};

module.exports = { runSnapshotSweep };
