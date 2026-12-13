const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { runSnapshotSweep } = require("./src/snapshotJob");
const { buildApp } = require("./src/mcp/app");

admin.initializeApp();

// The remote MCP server + its OAuth endpoints. The MCP endpoint itself is
// https://<this function's URL>/mcp - that's the URL to paste into the
// Powderpuff claude.ai Project's "Add custom connector" dialog.
exports.mcpServer = onRequest(buildApp());

// Trivial health check - confirms the deploy pipeline works end to end.
exports.ping = onRequest((req, res) => {
  res.status(200).send("pong");
});

// Every matchup in the current week shares one kickoff moment (Sunday
// noon Eastern), so one sweep right at that moment freezes the whole
// week at once - no per-game timing to track, unlike the Pokeball
// League's every-1-minute sweep. Cloud Scheduler's timeZone option
// handles DST natively.
exports.snapshotWeeklyGames = onSchedule({ schedule: "0 12 * * 0", timeZone: "America/New_York" }, async () => {
  const snapshotted = await runSnapshotSweep();
  if (snapshotted.length) {
    console.log(`Snapshotted ${snapshotted.length} matchup(s): ${snapshotted.join(", ")}`);
  }
});
