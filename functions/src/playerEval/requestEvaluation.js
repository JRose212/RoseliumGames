const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { ALL_SLOTS, EVAL_SEASON, EVAL_QUOTA_PER_SEASON } = require("./evalConstants");
const { buildEvalPayload } = require("./buildEvalPayload");

const db = () => admin.firestore();

// onCall, signed-in manager only - requests their own one eval for the
// season. All the checks the spec wants server-side (never trust the UI
// alone), each a clear rejected-with-reason error.
const requestEvaluation = onCall(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const uid = request.auth.uid;
  const slot = request.data && request.data.slot;
  if (!slot || ALL_SLOTS.indexOf(slot) === -1) {
    throw new HttpsError("invalid-argument", "Pick a valid roster slot.");
  }

  const teamSnap = await db().collection("teams").doc(uid).get();
  if (!teamSnap.exists) throw new HttpsError("failed-precondition", "No team found for this account.");
  const team = teamSnap.data();
  const playerEntry = (team.slots || {})[slot];
  if (!playerEntry) throw new HttpsError("failed-precondition", "There's no Pokemon in that slot.");

  const requestId = `${uid}_${EVAL_SEASON}`;
  const requestRef = db().collection("evalRequests").doc(requestId);
  const existing = await requestRef.get();
  if (existing.exists && ["pending", "processing", "done"].indexOf(existing.data().status) !== -1) {
    throw new HttpsError(
      "already-exists",
      `You've already used your evaluation for this season (${EVAL_QUOTA_PER_SEASON} of ${EVAL_QUOTA_PER_SEASON} used).`
    );
  }

  const [finalMatchupSnap, firstPlayoffSnap] = await Promise.all([
    db().collection("matchups").where("status", "==", "final").limit(1).get(),
    db().collection("matchups").where("round", "==", "quarterfinal").orderBy("date", "asc").limit(1).get(),
  ]);
  if (finalMatchupSnap.empty) {
    throw new HttpsError("failed-precondition", "No games have been scored yet this season - check back after Week 1.");
  }
  if (!firstPlayoffSnap.empty) {
    const cutoff = firstPlayoffSnap.docs[0].data().date;
    if (cutoff && admin.firestore.Timestamp.now().toMillis() >= cutoff.toMillis()) {
      throw new HttpsError("failed-precondition", "Evaluations are closed for this season - the playoffs have started.");
    }
  }

  const requestedAt = new Date().toISOString();
  const payload = await buildEvalPayload({ requestId, requestedAt, uid, slot });

  await requestRef.set({
    managerId: uid,
    teamId: uid,
    season: EVAL_SEASON,
    pokemonName: playerEntry.pokemonName,
    slot,
    status: "pending",
    payload,
    requestedAt: admin.firestore.Timestamp.now(),
  });

  return { ok: true, requestId };
});

// Lets a manager call off their own request while there's still something
// to call off - a "done" write-up is theirs to keep, no take-backs, but
// "pending" (not picked up yet) or "processing" (picked up, not yet
// posted) can still be withdrawn. Deletes the doc outright rather than
// marking it failed, so EVAL_QUOTA_PER_SEASON is genuinely free again
// (a cancelled request was never completed, so there's nothing to keep
// around as history).
const cancelEvaluationRequest = onCall(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const uid = request.auth.uid;
  const requestRef = db().collection("evalRequests").doc(`${uid}_${EVAL_SEASON}`);
  const snap = await requestRef.get();
  if (!snap.exists) throw new HttpsError("not-found", "You don't have a pending evaluation request.");
  if (snap.data().status === "done") {
    throw new HttpsError("failed-precondition", "That evaluation is already finished - it can't be cancelled.");
  }
  await requestRef.delete();
  return { ok: true };
});

module.exports = { requestEvaluation, cancelEvaluationRequest };
