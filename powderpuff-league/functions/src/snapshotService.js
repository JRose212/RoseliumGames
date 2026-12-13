const admin = require("firebase-admin");
const { generateSnapshotCsv } = require("./snapshotGenerator");
const constants = require("./constants");

const db = () => admin.firestore();

// Mirrors the browser's previousMatchupFor (pokemon-schedule.js) as two
// targeted queries instead of scanning every matchup in memory. limit(5)
// per side, not 1 - the single most-recent-by-date match could be an
// exhibition (Thanksgiving special), which the browser's own
// isExhibition() check excludes, so a few extra candidates are kept to
// fall back through.
const previousMatchupFor = async (uid, currentMatchup) => {
  if (!currentMatchup.date) return null;
  const [asHome, asAway] = await Promise.all([
    db().collection("matchups").where("homeUid", "==", uid).where("date", "<", currentMatchup.date).orderBy("date", "desc").limit(5).get(),
    db().collection("matchups").where("awayUid", "==", uid).where("date", "<", currentMatchup.date).orderBy("date", "desc").limit(5).get(),
  ]);
  const candidates = [...asHome.docs, ...asAway.docs]
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((m) => m.round !== "exhibition");
  if (!candidates.length) return null;
  return candidates.reduce((latest, m) => (!latest || m.date.toMillis() > latest.date.toMillis() ? m : latest), null);
};

const loadSide = async (uid, matchup) => {
  const [teamSnap, logSnap, previousMatchup] = await Promise.all([
    db().collection("teams").doc(uid).get(),
    db().collection("trainingLog").where("uid", "==", uid).get(),
    previousMatchupFor(uid, matchup),
  ]);
  const team = teamSnap.exists ? teamSnap.data() : {};
  return {
    teamName: team.teamName,
    training: team.training,
    slots: team.slots || {},
    trainingLog: logSnap.docs.map((d) => d.data()),
    previousMatchup,
  };
};

// The one thing both the scheduled weekly sweep and any future manual
// trigger need: the exact CSV text the Export button would produce for
// this matchup right now, plus each side's full roster (for homeLineup/
// awayLineup - saved at freeze time rather than at post_result time, so a
// locked roster's snapshot can't drift from what actually gets posted).
const generateSnapshotForMatchup = async (matchupId) => {
  const matchupSnap = await db().collection("matchups").doc(matchupId).get();
  if (!matchupSnap.exists) throw new Error(`Matchup ${matchupId} not found.`);
  const matchup = { id: matchupSnap.id, ...matchupSnap.data() };

  const [home, away] = await Promise.all([loadSide(matchup.homeUid, matchup), loadSide(matchup.awayUid, matchup)]);
  const snapshotText = generateSnapshotCsv({ matchup, home, away, constants });
  return { matchup, snapshotText, homeLineup: home.slots, awayLineup: away.slots };
};

// The actual Firestore write for a snapshot - freezes the matchup and
// locks the league's rosters (reusing the existing admin "Lock Rosters"
// switch at leagueSettings/current.rostersLocked, rather than inventing a
// per-team field - every game in a week shares the same kickoff moment
// here, so a single league-wide lock is the correct granularity, not a
// simplification that loses anything).
const saveSnapshot = async (matchup, { snapshotText, homeLineup, awayLineup }) => {
  const snapshotAt = admin.firestore.Timestamp.now();
  const batch = db().batch();
  batch.set(db().collection("matchupSnapshots").doc(matchup.id), {
    matchupId: matchup.id,
    week: matchup.week,
    homeUid: matchup.homeUid,
    awayUid: matchup.awayUid,
    snapshotText,
    homeLineup,
    awayLineup,
    snapshotAt,
  });
  batch.update(db().collection("matchups").doc(matchup.id), { hasSnapshot: true, snapshotAt });
  batch.set(db().collection("leagueSettings").doc("current"), { rostersLocked: true }, { merge: true });
  await batch.commit();
  return snapshotAt;
};

module.exports = { generateSnapshotForMatchup, saveSnapshot };
