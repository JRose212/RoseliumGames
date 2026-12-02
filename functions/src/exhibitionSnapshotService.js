const admin = require("firebase-admin");
const { generateExhibitionSnapshotCsv } = require("./exhibitionSnapshotGenerator");
const constants = require("../shared/constants");

const db = () => admin.firestore();

// challenges/{id}: fromUid = away (the challenger), toUid = home (the
// challenged) - see pokemon-challenges.js's own awayUid/homeUid helpers.
// challengeLineups/{challengeId}_{uid}: each manager's own locked lineup.
const generateSnapshotForChallenge = async (challengeId) => {
  const challengeSnap = await db().collection("challenges").doc(challengeId).get();
  if (!challengeSnap.exists) throw new Error(`Challenge ${challengeId} not found.`);
  const challenge = { id: challengeSnap.id, ...challengeSnap.data() };
  const homeUid = challenge.toUid;
  const awayUid = challenge.fromUid;

  const [homeTeamSnap, awayTeamSnap, homeLineupSnap, awayLineupSnap] = await Promise.all([
    db().collection("teams").doc(homeUid).get(),
    db().collection("teams").doc(awayUid).get(),
    db().collection("challengeLineups").doc(`${challengeId}_${homeUid}`).get(),
    db().collection("challengeLineups").doc(`${challengeId}_${awayUid}`).get(),
  ]);

  const home = {
    teamName: (homeTeamSnap.exists && homeTeamSnap.data().teamName) || "Unknown team",
    slots: (homeLineupSnap.exists && homeLineupSnap.data().slots) || {},
  };
  const away = {
    teamName: (awayTeamSnap.exists && awayTeamSnap.data().teamName) || "Unknown team",
    slots: (awayLineupSnap.exists && awayLineupSnap.data().slots) || {},
  };

  const snapshotText = generateExhibitionSnapshotCsv({ home, away, constants });
  return { challenge, snapshotText };
};

module.exports = { generateSnapshotForChallenge };
