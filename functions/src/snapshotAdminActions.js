const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { requireAdmin } = require("./adminAuth");
const { generateSnapshotForMatchup, saveSnapshot } = require("./snapshotService");

const loadMatchupOr404 = async (matchupId) => {
  const snap = await admin.firestore().collection("matchups").doc(matchupId).get();
  if (!snap.exists) throw new HttpsError("not-found", `Matchup ${matchupId} not found.`);
  return { id: snap.id, ...snap.data() };
};

// Creates a snapshot where none exists yet. The admin UI only shows this
// button when hasSnapshot is false, but this still checks server-side -
// the UI hiding a button is not access control.
const snapshotNow = onCall(async (request) => {
  requireAdmin(request);
  const matchupId = request.data && request.data.matchupId;
  if (!matchupId) throw new HttpsError("invalid-argument", "matchupId is required.");
  const matchup = await loadMatchupOr404(matchupId);
  if (matchup.hasSnapshot) {
    throw new HttpsError("already-exists", "This matchup already has a snapshot - use Re-snapshot instead.");
  }
  const { snapshotText, roster } = await generateSnapshotForMatchup(matchupId);
  // Manual snapshots are a deliberate admin action, not the scheduled
  // job catching up late, so snapshotLate never applies here.
  await saveSnapshot(matchup, { snapshotText, roster, snapshotSource: "manual", createdBy: request.auth.uid, snapshotLate: false });
  return { ok: true };
});

// Replaces an existing snapshot - the admin UI gates this behind a
// confirm() dialog, since it's the one action that can genuinely change
// what the connector/export data says about a game after the fact.
// saveSnapshot always appends to versions/ before overwriting the
// current doc, so the old snapshot stays in history either way.
const resnapshot = onCall(async (request) => {
  requireAdmin(request);
  const matchupId = request.data && request.data.matchupId;
  if (!matchupId) throw new HttpsError("invalid-argument", "matchupId is required.");
  const matchup = await loadMatchupOr404(matchupId);
  if (!matchup.hasSnapshot) {
    throw new HttpsError("failed-precondition", "This matchup has no snapshot yet - use Snapshot Now instead.");
  }
  const { snapshotText, roster } = await generateSnapshotForMatchup(matchupId);
  await saveSnapshot(matchup, { snapshotText, roster, snapshotSource: "manual", createdBy: request.auth.uid, snapshotLate: false });
  return { ok: true };
});

module.exports = { snapshotNow, resnapshot };
