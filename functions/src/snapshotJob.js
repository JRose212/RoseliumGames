const admin = require("firebase-admin");
const { generateSnapshotForMatchup } = require("./snapshotService");

const db = () => admin.firestore();

// More than this past kickoff counts as "late" (a cushion beyond the
// job's own 1-minute cadence, so normal on-time runs never get flagged).
const LATE_THRESHOLD_MS = 2 * 60 * 1000;

// Matchups past kickoff, not final, not yet snapshotted. Filtered in
// memory for the date/hasSnapshot checks rather than queried directly -
// Firestore's "!=" operator only matches docs where that field is
// actually present, which would silently skip every matchup created
// before hasSnapshot existed as a field. "status != final" is safe as a
// query filter since every matchup has always had a status.
const findDueMatchups = async (nowMs) => {
  const snap = await db().collection("matchups").where("status", "!=", "final").get();
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((m) => !m.hasSnapshot && m.date && m.date.toMillis() <= nowMs);
};

// Snapshots are immutable once taken - this is only ever called for a
// matchup that doesn't have one yet (findDueMatchups already filters on
// that), so there's no "first snapshot vs re-snapshot" branch to worry
// about here; Phase 3's admin re-snapshot callable is the only other
// writer of matchupSnapshots, and it's additive (appends a new version).
const snapshotMatchup = async (matchup, nowMs) => {
  const { snapshotText } = await generateSnapshotForMatchup(matchup.id);
  const snapshotAt = admin.firestore.Timestamp.fromMillis(nowMs);
  const snapshotLate = nowMs - matchup.date.toMillis() > LATE_THRESHOLD_MS;
  const snapshotFields = { snapshotText, snapshotAt, snapshotSource: "auto", snapshotLate };

  const batch = db().batch();
  batch.set(db().collection("matchupSnapshots").doc(matchup.id), {
    matchupId: matchup.id,
    week: matchup.week,
    homeUid: matchup.homeUid,
    awayUid: matchup.awayUid,
    ...snapshotFields,
  });
  batch.set(db().collection("matchupSnapshots").doc(matchup.id).collection("versions").doc(), {
    ...snapshotFields,
    createdBy: "system",
  });
  batch.update(db().collection("matchups").doc(matchup.id), {
    hasSnapshot: true,
    snapshotAt,
    snapshotSource: "auto",
    snapshotLate,
  });
  await batch.commit();
};

// Called by the every-1-minute scheduled function, and reusable from a
// manual trigger for testing. Returns the ids it snapshotted.
const runSnapshotSweep = async () => {
  const nowMs = Date.now();
  const due = await findDueMatchups(nowMs);
  for (const matchup of due) {
    await snapshotMatchup(matchup, nowMs);
  }
  return due.map((m) => m.id);
};

module.exports = { runSnapshotSweep };
