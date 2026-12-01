const { onRequest } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");

admin.initializeApp();

// Trivial health check - confirms the deploy pipeline works end to end.
exports.ping = onRequest((req, res) => {
  res.status(200).send("pong");
});
