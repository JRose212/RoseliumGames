const admin = require("firebase-admin");
const { generateSnapshotCsv } = require("./snapshotGenerator");
const constants = require("../shared/constants");

const db = () => admin.firestore();

// Mirrors the browser's previousMatchupFor (pokemon-schedule.js), but as
// two targeted queries instead of filtering every matchup in memory -
// cheap either way at this league's size, but this avoids needing the
// whole matchups collection just to find one row.
const previousMatchupDateFor = async (uid, beforeDate) => {
  const [asHome, asAway] = await Promise.all([
    db().collection("matchups").where("homeUid", "==", uid).where("date", "<", beforeDate).orderBy("date", "desc").limit(1).get(),
    db().collection("matchups").where("awayUid", "==", uid).where("date", "<", beforeDate).orderBy("date", "desc").limit(1).get(),
  ]);
  const dates = [...asHome.docs, ...asAway.docs].map((d) => d.data().date).filter(Boolean);
  if (!dates.length) return null;
  return dates.reduce((latest, d) => (d.toMillis() > latest.toMillis() ? d : latest));
};

const loadSide = async (uid, matchupDate) => {
  const [teamSnap, logSnap, previousMatchupDate] = await Promise.all([
    db().collection("teams").doc(uid).get(),
    db().collection("trainingLog").where("uid", "==", uid).get(),
    previousMatchupDateFor(uid, matchupDate),
  ]);
  const team = teamSnap.exists ? teamSnap.data() : {};
  return {
    teamName: team.teamName,
    training: team.training,
    slots: team.slots,
    trainingLog: logSnap.docs.map((d) => d.data()),
    previousMatchupDate,
  };
};

// slot -> pokemonName, straight from the roster data (not re-parsed out
// of the CSV text) - this is what Phase 4's validator checks a posted
// box score's pokemonName against, so it needs structured data, not text.
const rosterByPosition = (slots) => {
  const map = {};
  constants.pokemonPositions.forEach((position) => {
    const pick = (slots || {})[position];
    if (pick) map[position] = pick.pokemonName;
  });
  return map;
};

// The one thing both the scheduled snapshot job and the admin "Snapshot
// now"/"Re-snapshot" callables need: the exact CSV text the admin Export
// button would produce for this matchup right now, plus the structured
// roster the box-score validator checks pokemonName against.
const generateSnapshotForMatchup = async (matchupId) => {
  const matchupSnap = await db().collection("matchups").doc(matchupId).get();
  if (!matchupSnap.exists) throw new Error(`Matchup ${matchupId} not found.`);
  const matchup = { id: matchupSnap.id, ...matchupSnap.data() };

  const [weekSnap, home, away] = await Promise.all([
    db().collection("matchups").where("week", "==", matchup.week).get(),
    loadSide(matchup.homeUid, matchup.date),
    loadSide(matchup.awayUid, matchup.date),
  ]);
  const weekMatchups = weekSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const snapshotText = generateSnapshotCsv({ matchup, weekMatchups, home, away, constants });
  const roster = { home: rosterByPosition(home.slots), away: rosterByPosition(away.slots) };
  return { matchup, snapshotText, roster };
};

// Shared by the scheduled job (Phase 2) and the admin "Snapshot now"/
// "Re-snapshot" callables (Phase 3) - the actual Firestore write for a
// snapshot, so there's exactly one place that decides what a snapshot
// write looks like. Always appends a versions/ entry (so a re-snapshot
// keeps the old one in history) and overwrites the top-level doc with
// the latest.
const saveSnapshot = async (matchup, { snapshotText, roster, snapshotSource, createdBy, snapshotLate }) => {
  const snapshotAt = admin.firestore.Timestamp.now();
  const snapshotFields = { snapshotText, roster, snapshotAt, snapshotSource, snapshotLate: Boolean(snapshotLate) };

  const batch = db().batch();
  batch.set(db().collection("matchupSnapshots").doc(matchup.id), {
    matchupId: matchup.id,
    week: matchup.week,
    homeUid: matchup.homeUid,
    awayUid: matchup.awayUid,
    ...snapshotFields,
  });
  batch.set(db().collection("matchupSnapshots").doc(matchup.id).collection("versions").doc(), {
    ...snapshotFields,
    createdBy,
  });
  batch.update(db().collection("matchups").doc(matchup.id), {
    hasSnapshot: true,
    snapshotAt,
    snapshotSource,
    snapshotLate: Boolean(snapshotLate),
  });
  // Locks both teams' roster/lineup edits until this matchup is final
  // (cleared by resultCore's write plan in Phase 5) - firestore.rules
  // enforces this on the teams/{uid} slots field, not just the UI.
  batch.update(db().collection("teams").doc(matchup.homeUid), { rosterLocked: true });
  batch.update(db().collection("teams").doc(matchup.awayUid), { rosterLocked: true });
  await batch.commit();
  return snapshotAt;
};

module.exports = { generateSnapshotForMatchup, saveSnapshot };
