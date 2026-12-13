// Assembles the full Player Eval Payload Schema v1.1 JSON for one
// manager's one player. Orchestrates the season-wide scan (leagueScan.js)
// plus the team-history/roster/notes helpers - this file is "the shape",
// those are "the math".
const admin = require("firebase-admin");
const { trainingTypes } = require("../../shared/constants");
const { loadSeasonData, buildObservations, computeLeagueScan } = require("./leagueScan");
const { resolveTeamHistory, buildWeekForTimestamp } = require("./teamHistory");
const { buildRosterSection } = require("./rosterSection");
const { sentencesMentioning } = require("./gameNotes");
const { fetchPokemonDetail } = require("./pokedexCache");
const { sameName } = require("./nameMatch");
const { EVAL_SEASON } = require("./evalConstants");

const db = () => admin.firestore();

const recordFor = (uid, finalMatchups) => {
  let wins = 0;
  let losses = 0;
  let ties = 0;
  finalMatchups
    .filter((m) => m.homeUid === uid || m.awayUid === uid)
    .forEach((m) => {
      if (m.winnerUid === null) {
        ties += 1;
      } else if (m.winnerUid === uid) {
        wins += 1;
      } else {
        losses += 1;
      }
    });
  return ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
};

// Every week in [1, throughWeek] has either a matchup for `uid` or a bye.
// `matchupForWeek` resolves to null on a bye.
const matchupForWeek = (matchupByUidWeek, uid, week) => matchupByUidWeek.get(`${uid}_${week}`) || null;

const resultFor = (matchup, uid) => {
  if (matchup.winnerUid === null) return "T";
  return matchup.winnerUid === uid ? "W" : "L";
};

const opponentOf = (matchup, uid) => (matchup.homeUid === uid ? matchup.awayUid : matchup.homeUid);
const sideOf = (matchup, uid) => (matchup.homeUid === uid ? "home" : "away");

const buildGameLogEntry = async ({ week, uid, matchup, pokemonName, seasonData, teamsByUid }) => {
  if (!matchup) {
    return { week, team: null, opponent: null, homeAway: "bye", result: null, teamScore: null, oppScore: null, started: false, slot: null, stats: {}, opponentLineup: [], notes: [] };
  }
  const side = sideOf(matchup, uid);
  const oppUid = opponentOf(matchup, uid);
  const box = seasonData.boxScoresByMatchupId.get(matchup.id);
  const mySide = box ? box[side] || [] : [];
  const oppSide = box ? box[side === "home" ? "away" : "home"] || [] : [];
  const myEntry = mySide.find((e) => e && sameName(e.pokemonName, pokemonName));

  const opponentLineup = await Promise.all(
    oppSide
      .filter((e) => e && e.slot)
      .map(async (e) => {
        const detail = await fetchPokemonDetail(e.pokemonName);
        return { slot: e.slot, pokemonName: e.pokemonName, types: detail.types || [], ability: detail.ability || null };
      })
  );

  return {
    week,
    team: (teamsByUid.get(uid) && teamsByUid.get(uid).teamName) || "Unnamed Team",
    opponent: (teamsByUid.get(oppUid) && teamsByUid.get(oppUid).teamName) || "Unnamed Team",
    homeAway: side,
    result: matchup.status === "final" ? resultFor(matchup, uid) : null,
    teamScore: matchup.status === "final" ? (side === "home" ? matchup.homeScore : matchup.awayScore) : null,
    oppScore: matchup.status === "final" ? (side === "home" ? matchup.awayScore : matchup.homeScore) : null,
    started: Boolean(myEntry),
    slot: myEntry ? myEntry.slot : matchup.status === "final" ? "BENCH1" : null,
    stats: myEntry ? myEntry.stats || {} : {},
    opponentLineup,
    notes: sentencesMentioning(matchup.driveSummary, pokemonName),
  };
};

const buildTeamContextEntry = ({ week, uid, matchup, playerOnTeam }) => {
  if (!matchup) return { week, result: null, teamScore: null, oppScore: null, playerSlot: null };
  const side = sideOf(matchup, uid);
  if (matchup.status !== "final") return { week, result: null, teamScore: null, oppScore: null, playerSlot: playerOnTeam };
  return {
    week,
    result: resultFor(matchup, uid),
    teamScore: side === "home" ? matchup.homeScore : matchup.awayScore,
    oppScore: side === "home" ? matchup.awayScore : matchup.homeScore,
    playerSlot: playerOnTeam,
  };
};

const buildUpcoming = async ({ uid, throughWeek, seasonData, teamsByUid }) => {
  const maxWeek = seasonData.matchups.length ? Math.max(...seasonData.matchups.map((m) => m.week)) : throughWeek;
  const entries = [];
  for (let week = throughWeek + 1; week <= maxWeek && entries.length < 3; week += 1) {
    const matchup = matchupForWeek(seasonData.matchupByUidWeek, uid, week);
    if (!matchup) {
      entries.push({ week, opponent: null, homeAway: "bye", isBye: true, isPlayoff: false, opponentRecord: null, opponentRoster: [] });
      continue;
    }
    const oppUid = opponentOf(matchup, uid);
    const oppTeam = teamsByUid.get(oppUid);
    const opponentRoster = await buildRosterSection(oppTeam, seasonData.observations);
    entries.push({
      week,
      opponent: (oppTeam && oppTeam.teamName) || "Unnamed Team",
      homeAway: sideOf(matchup, uid),
      isBye: false,
      isPlayoff: matchup.round !== "regular",
      opponentRecord: recordFor(oppUid, seasonData.finalMatchups),
      opponentRoster,
    });
  }
  return entries;
};

const buildEvalPayload = async ({ requestId, requestedAt, uid, slot }) => {
  const seasonData = await loadSeasonData();
  const observations = buildObservations(seasonData);
  seasonData.observations = observations; // convenience, used by buildUpcoming/buildRosterSection callers below

  const { teamsByUid, finalMatchups, throughWeek } = seasonData;
  const team = teamsByUid.get(uid);
  if (!team) throw new Error("Team not found.");
  const playerSlotEntry = (team.slots || {})[slot];
  if (!playerSlotEntry) throw new Error("No Pokemon in that slot.");
  const { pokemonId, pokemonName } = playerSlotEntry;

  const { teamHistory, teamForWeek } = await resolveTeamHistory({ pokemonId, currentUid: uid, teamsByUid, matchups: seasonData.matchups });
  const playerDetail = await fetchPokemonDetail(pokemonName);

  const gameLog = [];
  const teamContextByWeek = [];
  for (let week = 1; week <= throughWeek; week += 1) {
    const weekTeamUid = teamForWeek(week);
    const weekMatchup = matchupForWeek(seasonData.matchupByUidWeek, weekTeamUid, week);
    // eslint-disable-next-line no-await-in-loop
    gameLog.push(await buildGameLogEntry({ week, uid: weekTeamUid, matchup: weekMatchup, pokemonName, seasonData, teamsByUid }));

    const requestingTeamMatchup = matchupForWeek(seasonData.matchupByUidWeek, uid, week);
    const playerOnTeamThisWeek = weekTeamUid === uid;
    let playerSlotThisWeek = null;
    if (playerOnTeamThisWeek) {
      const box = requestingTeamMatchup && seasonData.boxScoresByMatchupId.get(requestingTeamMatchup.id);
      const side = requestingTeamMatchup ? sideOf(requestingTeamMatchup, uid) : null;
      const entry = box && side ? (box[side] || []).find((e) => e && sameName(e.pokemonName, pokemonName)) : null;
      playerSlotThisWeek = entry ? entry.slot : "BENCH1";
    }
    teamContextByWeek.push(buildTeamContextEntry({ week, uid, matchup: requestingTeamMatchup, playerOnTeam: playerSlotThisWeek }));
  }

  const { leagueBaselines, leagueLeaders, playerPerStart } = computeLeagueScan(observations, pokemonName);
  const roster = await buildRosterSection(team, observations);
  const upcoming = await buildUpcoming({ uid, throughWeek, seasonData, teamsByUid });

  // trainingLog is calendar-dated, not week-numbered - map each entry's
  // date to the week whose matchups started on/after it (same mapping
  // used for trade-driven team-history splits), then keep only the last
  // 3 weeks through throughWeek. volume = how many of that week's
  // training days included that type (trainingLog's `types` array is
  // already deduped per calendar day via arrayUnion, so this is exactly
  // a day count, not a double count).
  const weekForTimestamp = buildWeekForTimestamp(seasonData.matchups);
  const trainingLogSnap = await db().collection("trainingLog").where("uid", "==", uid).get();
  const volumeByWeekType = new Map();
  trainingLogSnap.docs.forEach((d) => {
    const log = d.data();
    const week = weekForTimestamp(new Date(`${log.date}T12:00:00`).getTime());
    if (week < throughWeek - 2 || week > throughWeek) return;
    (log.types || []).forEach((typeKey) => {
      const mapKey = `${week}_${typeKey}`;
      volumeByWeekType.set(mapKey, (volumeByWeekType.get(mapKey) || 0) + 1);
    });
  });
  const training = [...volumeByWeekType.entries()]
    .map(([key, volume]) => {
      const [week, typeKey] = key.split("_");
      const label = (trainingTypes.find((t) => t.key === typeKey) || {}).label || typeKey;
      return { week: Number(week), type: label, volume };
    })
    .sort((a, b) => a.week - b.week);

  return {
    schemaVersion: "1.1",
    requestId,
    requestedAt,
    season: EVAL_SEASON,
    throughWeek,
    manager: { managerId: uid, teamName: team.teamName, record: recordFor(uid, finalMatchups) },
    player: {
      pokemonName,
      types: playerDetail.types || [],
      ability: playerDetail.ability || null,
      currentTeam: team.teamName,
      currentSlot: slot,
      teamHistory,
    },
    gameLog,
    playerPerStart,
    leagueBaselines,
    leagueLeaders,
    teamContext: { byWeek: teamContextByWeek },
    roster,
    training,
    upcoming,
  };
};

module.exports = { buildEvalPayload };
