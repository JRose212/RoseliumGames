// The one pass over the whole season's box scores that every stat-shaped
// payload field is derived from: leagueBaselines, leagueLeaders,
// playerPerStart (incl. rank), and (via the exported stat helpers)
// roster[].seasonStats / upcoming[].opponentRoster[].seasonStats in
// buildEvalPayload.js. Everything here is a filter/reduce over a flat
// list of "one row per starter per finished game" - no premature
// per-player pre-aggregation, so every derived view stays consistent by
// construction.
const admin = require("firebase-admin");
const { GROUP_OF_SLOT, GROUPS, KEY_STATS, EXTRA_DISPLAY_STAT_BY_GROUP, SLOTS } = require("./evalConstants");
const { round2, mean, popStdDev, zScore, avgZ, gradeFromAvgZ, rankWithTies } = require("./statMath");
const { sameName, slugify } = require("./nameMatch");

const db = () => admin.firestore();
const num = (stats, key) => Number((stats && stats[key]) || 0);

// Loads every matchup and team once, plus the box score for every FINAL
// matchup - the one shared dataset every payload section reads from,
// fetched once per eval request rather than once per section.
const loadSeasonData = async () => {
  const [matchupsSnap, teamsSnap] = await Promise.all([db().collection("matchups").get(), db().collection("teams").get()]);
  const matchups = matchupsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const teamsByUid = new Map(teamsSnap.docs.map((d) => [d.id, d.data()]));

  const finalMatchups = matchups.filter((m) => m.status === "final");
  const throughWeek = finalMatchups.length ? Math.max(...finalMatchups.map((m) => m.week)) : 0;

  const boxScoresByMatchupId = new Map();
  await Promise.all(
    finalMatchups.map(async (m) => {
      const snap = await db().collection("boxScores").doc(m.id).get();
      if (snap.exists) boxScoresByMatchupId.set(m.id, snap.data());
    })
  );

  // Any matchup (any status), indexed by uid+week - gameLog/teamContext/
  // upcoming need "did this team play this week" even for a week whose
  // result isn't declared final yet (upcoming weeks are never final).
  const matchupByUidWeek = new Map();
  matchups.forEach((m) => {
    matchupByUidWeek.set(`${m.homeUid}_${m.week}`, m);
    matchupByUidWeek.set(`${m.awayUid}_${m.week}`, m);
  });

  return { matchups, teamsByUid, finalMatchups, throughWeek, boxScoresByMatchupId, matchupByUidWeek };
};

// One row per starter per finished game, across the whole league.
const buildObservations = (seasonData) => {
  const observations = [];
  seasonData.finalMatchups.forEach((m) => {
    const box = seasonData.boxScoresByMatchupId.get(m.id);
    if (!box) return;
    [["home", m.homeUid], ["away", m.awayUid]].forEach(([side, uid]) => {
      const team = seasonData.teamsByUid.get(uid);
      (box[side] || []).forEach((entry) => {
        if (!entry || !entry.slot || SLOTS.indexOf(entry.slot) === -1) return;
        observations.push({
          pokemonName: entry.pokemonName,
          teamName: (team && team.teamName) || "Unnamed Team",
          uid,
          week: m.week,
          slot: entry.slot,
          group: GROUP_OF_SLOT[entry.slot],
          stats: entry.stats || {},
        });
      });
    });
  });
  return observations;
};

const displayStatKeysFor = (group) =>
  KEY_STATS[group].map(([key]) => key).concat(EXTRA_DISPLAY_STAT_BY_GROUP[group] ? [EXTRA_DISPLAY_STAT_BY_GROUP[group]] : []);

// The per-start VALUE used for averaging/z/ranking - Kicker fgPct is a
// per-start make/attempt ratio (null when fgAtt is 0 that start), not a
// raw stored field; every other stat/group is just the raw box score key.
const perStartValue = (group, statKey, stats) => {
  if (group === "K" && statKey === "fgPct") {
    const fgAtt = num(stats, "fgAtt");
    return fgAtt > 0 ? num(stats, "fgMade") / fgAtt : null;
  }
  return num(stats, statKey);
};

// Season TOTAL for a stat across a set of observations. Kicker fgPct's
// "total" is the totals-based ratio (made/attempted across all of them),
// per the protocol's own player-level fgPct definition - not a sum of
// per-start ratios. Kicker "long" is a record (the single longest make of
// the season), not a cumulative stat - summing each game's long would
// double/triple count the same distance, so it's the max per-game value
// instead.
const sumStat = (obsList, group, statKey) => {
  if (group === "K" && statKey === "fgPct") {
    const totalMade = obsList.reduce((a, o) => a + num(o.stats, "fgMade"), 0);
    const totalAtt = obsList.reduce((a, o) => a + num(o.stats, "fgAtt"), 0);
    return totalAtt > 0 ? totalMade / totalAtt : null;
  }
  if (group === "K" && statKey === "long") {
    return obsList.length ? Math.max(...obsList.map((o) => num(o.stats, "long"))) : 0;
  }
  return obsList.reduce((a, o) => a + num(o.stats, statKey), 0);
};

// Per-start AVERAGE for a stat - same fgPct totals-ratio override (a
// per-start average of a ratio would be the "average of per-game
// percentages" the protocol doc explicitly says not to compute).
const avgStat = (obsList, group, statKey) => {
  if (group === "K" && statKey === "fgPct") return sumStat(obsList, group, statKey);
  const values = obsList.map((o) => perStartValue(group, statKey, o.stats)).filter((v) => v !== null);
  return values.length ? round2(mean(values)) : null;
};

// playerPerStart.<group>.stats / leagueBaselines display shape.
const perStartStatsObject = (obsList, group) => {
  const out = {};
  displayStatKeysFor(group).forEach((key) => {
    out[key] = avgStat(obsList, group, key);
  });
  return out;
};

// roster[].seasonStats / upcoming[].opponentRoster[].seasonStats shape -
// season totals, not per-start averages.
const totalStatsObject = (obsList, group) => {
  const out = { starts: obsList.length };
  displayStatKeysFor(group).forEach((key) => {
    out[key] = sumStat(obsList, group, key);
  });
  return out;
};

// Rank among players with >=3 starts in the group, by per-start value of
// one stat. null if the player himself has <3 starts in the group.
// Grouped by normalized (slugified) name, not the raw box-score string -
// the same physical player can show up differently-cased across games
// (see nameMatch.js), which would otherwise split him into two "players"
// with <3 starts each instead of one with enough to qualify.
const rankFor = (groupObs, group, statKey, sign, pokemonName) => {
  const byPlayer = new Map();
  groupObs.forEach((o) => {
    const key = slugify(o.pokemonName);
    if (!byPlayer.has(key)) byPlayer.set(key, []);
    byPlayer.get(key).push(o);
  });
  const qualifiers = [...byPlayer.entries()].filter(([, obs]) => obs.length >= 3);
  const playerEntry = qualifiers.find(([key]) => key === slugify(pokemonName));
  if (!playerEntry) return null;
  const values = qualifiers.map(([, obs]) => avgStat(obs, group, statKey));
  const rankOf = rankWithTies(values, sign > 0);
  return { rank: rankOf(avgStat(playerEntry[1], group, statKey)), of: qualifiers.length };
};

// Top 5 by season total for one stat in a group, plus the requested
// player appended as a 6th entry if he's not already in the top 5.
// Same normalized-key grouping as rankFor, so a player never appears
// twice under different capitalizations.
const leagueLeadersFor = (groupObs, group, statKey, pokemonName) => {
  const byPlayer = new Map();
  groupObs.forEach((o) => {
    const key = slugify(o.pokemonName);
    if (!byPlayer.has(key)) byPlayer.set(key, { pokemonName: o.pokemonName, teamName: o.teamName, obs: [] });
    const rec = byPlayer.get(key);
    rec.pokemonName = o.pokemonName; // latest-seen display name wins, same rule as teamName below
    rec.teamName = o.teamName; // latest team wins, for a traded player
    rec.obs.push(o);
  });
  const entries = [...byPlayer.values()].map((rec) => ({
    pokemonName: rec.pokemonName,
    team: rec.teamName,
    total: sumStat(rec.obs, group, statKey),
    perStart: avgStat(rec.obs, group, statKey),
  }));
  entries.sort((a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity));
  const top5 = entries.slice(0, 5);
  if (!top5.some((e) => sameName(e.pokemonName, pokemonName))) {
    const playerEntry = entries.find((e) => sameName(e.pokemonName, pokemonName));
    if (playerEntry) top5.push(playerEntry);
  }
  return top5;
};

// Produces leagueBaselines, leagueLeaders, and playerPerStart (incl.
// rank) for the requested player, from one flat observations list.
// leagueBaselines/leagueLeaders are scoped to "the same groups as
// playerPerStart" per the schema's own field rule - i.e. only the
// baseline groups the requested player actually started in, not all 17
// league-wide (a group he never played has no "append him as a 6th
// entry" to do anyway).
const computeLeagueScan = (observations, pokemonName) => {
  const playerGroups = GROUPS.filter((group) => observations.some((o) => o.group === group && sameName(o.pokemonName, pokemonName)));

  const leagueBaselines = {};
  const leagueLeaders = {};
  const playerPerStart = {};

  playerGroups.forEach((group) => {
    const groupObs = observations.filter((o) => o.group === group);

    const meanByKey = {};
    const stdDevByKey = {};
    displayStatKeysFor(group).forEach((key) => {
      const values = groupObs.map((o) => perStartValue(group, key, o.stats)).filter((v) => v !== null);
      meanByKey[key] = round2(mean(values));
      stdDevByKey[key] = round2(popStdDev(values));
    });
    leagueBaselines[group] = { starts: groupObs.length, mean: meanByKey, stdDev: stdDevByKey };

    const leaders = {};
    KEY_STATS[group].forEach(([key]) => {
      leaders[key] = leagueLeadersFor(groupObs, group, key, pokemonName);
    });
    leagueLeaders[group] = leaders;

    const playerObs = groupObs.filter((o) => sameName(o.pokemonName, pokemonName));
    if (playerObs.length) {
      const starts = playerObs.length;
      const slots = [...new Set(playerObs.map((o) => o.slot))];
      const stats = perStartStatsObject(playerObs, group);
      const z = {};
      KEY_STATS[group].forEach(([key, sign]) => {
        z[key] = zScore(stats[key], meanByKey[key], stdDevByKey[key], sign);
      });
      const avgZValue = avgZ(Object.values(z));
      const rank = {};
      KEY_STATS[group].forEach(([key, sign]) => {
        rank[key] = rankFor(groupObs, group, key, sign, pokemonName);
      });
      playerPerStart[group] = {
        starts,
        slots,
        stats,
        statGrade: { z, avgZ: avgZValue === null ? null : round2(avgZValue), grade: gradeFromAvgZ(starts, avgZValue) },
        rank,
      };
    }
  });

  return { leagueBaselines, leagueLeaders, playerPerStart };
};

module.exports = {
  loadSeasonData,
  buildObservations,
  computeLeagueScan,
  totalStatsObject,
  displayStatKeysFor,
};
