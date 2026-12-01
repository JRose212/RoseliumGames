const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { adminUid } = require("./shared/constants");
const { generateSnapshotForMatchup } = require("./src/snapshotService");

admin.initializeApp();

// Phase 0 bootstrap check only - confirms the deploy pipeline works end to
// end before anything real is built on top of it. Safe to delete once
// Phase 1+ functions are deployed and verified.
exports.ping = onRequest((req, res) => {
  res.status(200).send("pong");
});

// Phase 1 testing only - lets the admin generate a snapshot on demand and
// diff it character-for-character against the live Export button's
// output for the same matchup, without any scheduling/UI built yet.
// Delete once Phase 1 is verified and Phase 2/3 replace this.
exports.debugGenerateSnapshot = onCall(async (request) => {
  if (!request.auth || request.auth.uid !== adminUid) {
    throw new HttpsError("permission-denied", "Admin only.");
  }
  const matchupId = request.data && request.data.matchupId;
  if (!matchupId) throw new HttpsError("invalid-argument", "matchupId is required.");
  const { snapshotText } = await generateSnapshotForMatchup(matchupId);
  return { snapshotText };
});
