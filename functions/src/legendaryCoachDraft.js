const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const { requireAdmin } = require("./adminAuth");

// The 8 finalized Legendary coaches, in a fixed fallback order. Keep in
// sync with firestore.rules' validCoachRanking() and
// pokemon-legendary-coach.js's own copy of this list.
const DEFAULT_ORDER = [150, 151, 249, 384, 386, 487, 491, 493];
const NAME_BY_ID = {
  150: "Mewtwo",
  151: "Mew",
  249: "Lugia",
  384: "Rayquaza",
  386: "Deoxys",
  487: "Giratina",
  491: "Darkrai",
  493: "Arceus",
};

// Resolves one coach per playoff team: 8-seed picks first, 1-seed picks
// last, each team getting the highest remaining coach on their own
// ranking. Falls back to DEFAULT_ORDER for a manager with no (or an
// incomplete) ranking saved - shouldn't happen since the UI requires
// ranking all 8, but a draft must still resolve even if someone never set one.
const draftLegendaryCoaches = onCall(async (request) => {
  requireAdmin(request);
  const db = admin.firestore();

  const seasonSnap = await db.collection("seasonState").doc("current").get();
  const seasonState = seasonSnap.data();
  const playoffSeeds = seasonState && seasonState.playoffSeeds;
  if (!seasonState || seasonState.phase === "regular" || !Array.isArray(playoffSeeds) || playoffSeeds.length !== 8) {
    throw new HttpsError("failed-precondition", "Playoff seeds aren't set yet - generate quarterfinals first.");
  }

  const resultRef = db.collection("legendaryCoachDraft").doc("current");
  const existing = await resultRef.get();
  if (existing.exists && !(request.data && request.data.overwrite === true)) {
    throw new HttpsError("already-exists", "The Legendary Coach draft has already run. Pass overwrite to redo it.");
  }

  const [teamsSnap, rankingsSnap] = await Promise.all([
    db.collection("teams").get(),
    db.collection("coachDraftRankings").get(),
  ]);
  const teamsByUid = new Map(teamsSnap.docs.map((doc) => [doc.id, doc.data()]));
  const rankingsByUid = new Map(rankingsSnap.docs.map((doc) => [doc.id, doc.data().rankedIds || []]));

  const pickOrder = [...playoffSeeds].reverse();
  const taken = new Set();
  const picks = pickOrder.map((uid, index) => {
    const candidates = [...(rankingsByUid.get(uid) || []), ...DEFAULT_ORDER];
    const coachId = candidates.find((id) => NAME_BY_ID[id] && !taken.has(id));
    taken.add(coachId);
    return {
      uid,
      teamName: (teamsByUid.get(uid) && teamsByUid.get(uid).teamName) || "Unknown team",
      seed: 8 - index,
      coachId,
      coachName: NAME_BY_ID[coachId],
      pickNumber: index + 1,
    };
  });

  const batch = db.batch();
  picks.forEach((pick) => {
    batch.update(db.collection("teams").doc(pick.uid), {
      legendaryCoach: { id: pick.coachId, name: pick.coachName, pickNumber: pick.pickNumber },
    });
  });
  batch.set(resultRef, { ranAt: admin.firestore.FieldValue.serverTimestamp(), picks });
  await batch.commit();

  return { ok: true, picks };
});

module.exports = { draftLegendaryCoaches };
