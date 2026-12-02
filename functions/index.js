const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { runSnapshotSweep } = require("./src/snapshotJob");
const { snapshotNow, resnapshot } = require("./src/snapshotAdminActions");

admin.initializeApp();

exports.snapshotNow = snapshotNow;
exports.resnapshot = resnapshot;

// Trivial health check - confirms the deploy pipeline works end to end.
exports.ping = onRequest((req, res) => {
  res.status(200).send("pong");
});

// Every matchup whose kickoff has passed, isn't final yet, and has no
// snapshot gets one. This is the whole point of Part 1 of the connector
// spec - results can never be generated from a roster that changed after
// kickoff, because by the time anyone (or Claude) looks at a game, its
// snapshot already exists and is immutable.
exports.snapshotScheduledGames = onSchedule("every 1 minutes", async () => {
  const snapshotted = await runSnapshotSweep();
  if (snapshotted.length) {
    console.log(`Snapshotted ${snapshotted.length} matchup(s): ${snapshotted.join(", ")}`);
  }
});
