const { HttpsError } = require("firebase-functions/v2/https");
const { adminUid } = require("./constants");

// Every admin-only callable needs this exact check - centralized so
// there's one place to update if the admin identity story ever changes.
const requireAdmin = (request) => {
  if (!request.auth || request.auth.uid !== adminUid) {
    throw new HttpsError("permission-denied", "Admin only.");
  }
};

module.exports = { requireAdmin };
