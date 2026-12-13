// Best-effort team-history reconstruction for one Pokemon. Defaults to
// "on the requesting team all season" - the only exception is a resolved
// trade that explicitly names this pokemonId, which splits the timeline
// at that trade's date. Free-agent pickup timing isn't backtracked
// (draftedPokemon is current-state-only, so there's no clean full
// acquisition history to mine beyond trades) - approved simplification,
// see the plan doc.
const admin = require("firebase-admin");

const db = () => admin.firestore();

// First week whose earliest matchup date is on/after the given timestamp
// - i.e. the trade takes effect starting the next week that hadn't
// started yet when it resolved.
const buildWeekForTimestamp = (matchups) => {
  const weeks = [...new Set(matchups.map((m) => m.week))].sort((a, b) => a - b);
  const minDateForWeek = new Map();
  matchups.forEach((m) => {
    if (!m.date) return;
    const ms = m.date.toMillis();
    if (!minDateForWeek.has(m.week) || ms < minDateForWeek.get(m.week)) minDateForWeek.set(m.week, ms);
  });
  return (ts) => {
    const hit = weeks.find((w) => minDateForWeek.has(w) && ts <= minDateForWeek.get(w));
    if (hit !== undefined) return hit;
    return weeks.length ? weeks[weeks.length - 1] + 1 : 1;
  };
};

const teamNameOf = (teamsByUid, uid) => (teamsByUid.get(uid) && teamsByUid.get(uid).teamName) || "Unnamed Team";

const resolveTeamHistory = async ({ pokemonId, currentUid, teamsByUid, matchups }) => {
  const tradesSnap = await db().collection("trades").where("status", "==", "accepted").get();
  const relevant = tradesSnap.docs
    .map((d) => d.data())
    .filter((t) => t.resolvedAt && ((t.give || []).some((i) => i.pokemonId === pokemonId) || (t.receive || []).some((i) => i.pokemonId === pokemonId)))
    .sort((a, b) => a.resolvedAt.toMillis() - b.resolvedAt.toMillis());

  if (!relevant.length) {
    return {
      teamHistory: [{ team: teamNameOf(teamsByUid, currentUid), fromWeek: 1, toWeek: null, acquiredBy: "draft" }],
      teamForWeek: () => currentUid,
    };
  }

  const weekForTimestamp = buildWeekForTimestamp(matchups);
  const stints = [];
  let uidCursor = null;
  relevant.forEach((trade, i) => {
    const inGive = (trade.give || []).some((item) => item.pokemonId === pokemonId);
    const beforeUid = inGive ? trade.fromUid : trade.toUid;
    const afterUid = inGive ? trade.toUid : trade.fromUid;
    if (i === 0) uidCursor = beforeUid;
    const splitWeek = weekForTimestamp(trade.resolvedAt.toMillis());
    stints.push({ uid: uidCursor, fromWeek: stints.length ? stints[stints.length - 1].toWeekNum + 1 : 1, toWeekNum: splitWeek - 1 });
    uidCursor = afterUid;
  });
  stints.push({ uid: uidCursor, fromWeek: stints.length ? stints[stints.length - 1].toWeekNum + 1 : 1, toWeekNum: null });

  const teamHistory = stints.map((s, i) => ({
    team: teamNameOf(teamsByUid, s.uid),
    fromWeek: s.fromWeek,
    toWeek: s.toWeekNum,
    acquiredBy: i === 0 ? "draft" : "trade",
  }));

  const teamForWeek = (week) => {
    const stint = stints.find((s) => week >= s.fromWeek && (s.toWeekNum === null || week <= s.toWeekNum));
    return stint ? stint.uid : currentUid;
  };

  return { teamHistory, teamForWeek };
};

module.exports = { resolveTeamHistory, buildWeekForTimestamp };
