// Admin-only Player Evaluation management (pokemon-schedule.js's admin
// panel). Deliberately never returns payload/result - the admin can see
// and manage USAGE status (so a manager's quota can be reset) without ever
// reading the write-up itself, same privacy intent the feature was built
// around ("admin never sees evals").
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { adminUid } = require("../../shared/constants");
const { EVAL_SEASON } = require("./evalConstants");

const db = () => admin.firestore();

const requireAdmin = (request) => {
  if (!request.auth || request.auth.uid !== adminUid) {
    throw new HttpsError("permission-denied", "Admin only.");
  }
};

const adminListEvaluations = onCall(async (request) => {
  requireAdmin(request);
  const [teamsSnap, evalsSnap] = await Promise.all([db().collection("teams").get(), db().collection("evalRequests").get()]);
  const evalByDocId = new Map(evalsSnap.docs.map((d) => [d.id, d.data()]));

  const managers = teamsSnap.docs.map((doc) => {
    const team = doc.data();
    const evalReq = evalByDocId.get(`${doc.id}_${EVAL_SEASON}`);
    return {
      uid: doc.id,
      teamName: team.teamName || "Unnamed Team",
      hidden: Boolean(team.hidden),
      status: evalReq ? evalReq.status : null,
      pokemonName: evalReq ? evalReq.pokemonName : null,
      slot: evalReq ? evalReq.slot : null,
      requestedAt: evalReq && evalReq.requestedAt ? evalReq.requestedAt.toDate().toISOString() : null,
    };
  });
  managers.sort((a, b) => a.teamName.localeCompare(b.teamName));
  return { ok: true, managers };
});

// Deletes a manager's request for the current season regardless of status -
// unlike the manager's own cancelEvaluationRequest (which refuses to touch
// a "done" one), this is an explicit admin override: the whole point is to
// grant a fresh evaluation even after one was already used.
const adminResetEvaluation = onCall(async (request) => {
  requireAdmin(request);
  const uid = request.data && request.data.uid;
  if (!uid) throw new HttpsError("invalid-argument", "Missing uid.");
  await db().collection("evalRequests").doc(`${uid}_${EVAL_SEASON}`).delete();
  return { ok: true };
});

module.exports = { adminListEvaluations, adminResetEvaluation };
