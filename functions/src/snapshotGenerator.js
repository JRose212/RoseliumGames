// Ported from pokemon-schedule.js's exportMatchupCsv/teamCsvSection (the
// existing admin Export button) - same CSV text, byte-for-byte, just
// taking data as explicit arguments instead of closing over the
// browser's live onSnapshot listener state. Keep this in lockstep with
// the browser version; if Export's output format ever changes, this
// has to change the same way or the kickoff snapshot stops matching it.

const dayLabel = { thu: "Thursday", sun: "Sunday", mon: "Monday" };

const timeForSlot = (day, sunIndex) => {
  if (day !== "sun") return "8:00 PM";
  if (sunIndex < 2) return "1:00 PM";
  if (sunIndex < 4) return "4:00 PM";
  return "8:00 PM";
};

const matchupTime = (m, weekMatchups) => {
  if (m.time) return m.time;
  if (m.day !== "sun") return "8:00 PM";
  const sunSorted = weekMatchups.filter((x) => x.day === "sun").sort((a, b) => a.id.localeCompare(b.id));
  const idx = sunSorted.findIndex((x) => x.id === m.id);
  return timeForSlot("sun", idx);
};

const formatMatchupDate = (date) => {
  if (!date) return "";
  return date.toDate().toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

const countByType = (typeKeys) => {
  const counts = new Map();
  typeKeys.forEach((key) => counts.set(key, (counts.get(key) || 0) + 1));
  return counts;
};

const csvField = (value) => {
  const str = String(value ?? "");
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};
const csvRow = (values) => values.map(csvField).join(",") + "\r\n";

// Same "0 once the last session is older than yesterday" rule as the
// site's own activeStreak - "yesterday" is real-world now(), not the
// matchup's kickoff time. Fine for the scheduled job (runs within ~1
// minute of kickoff) and for a manual admin snapshot (describes the
// streak at the moment of snapshotting, same as clicking Export does).
const activeStreak = (training) => {
  const t = training || {};
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const pad = (n) => String(n).padStart(2, "0");
  const yesterdayKey = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
  return t.lastTrainedDate && t.lastTrainedDate >= yesterdayKey ? t.currentStreak || 0 : 0;
};

// trainingLog here is already filtered to this one team's own entries,
// and previousMatchupDate is already resolved by the caller - a direct
// Firestore query for "this team's most recent earlier matchup" is
// cheap, no reason to fetch every matchup just to find it in memory the
// way the browser version (closing over a live listener) does.
const trainingSinceLastGame = (trainingLog, currentMatchupDate, previousMatchupDate) => {
  if (!currentMatchupDate) return [];
  const startMs = previousMatchupDate ? previousMatchupDate.toMillis() : null;
  const endMs = currentMatchupDate.toMillis();
  return trainingLog
    .filter((log) => {
      const logMs = log.loggedAt ? log.loggedAt.toMillis() : new Date(`${log.date}T12:00:00`).getTime();
      return (startMs === null || logMs > startMs) && logMs <= endMs;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((log) => log.types || []);
};

// side: { teamName, training, slots, trainingLog (this uid's own entries,
// unfiltered by date), previousMatchupDate (Timestamp|null) }
const teamCsvSection = (side, label, currentMatchupDate, constants) => {
  const training = side.training || {};
  const seasonCounts = countByType(side.trainingLog.flatMap((log) => log.types || []));
  const sinceLastCounts = countByType(trainingSinceLastGame(side.trainingLog, currentMatchupDate, side.previousMatchupDate));

  let csv = "";
  csv += csvRow([`${label} Team`, side.teamName || "Unnamed Team"]);
  csv += csvRow(["Training Streak (days)", activeStreak(training)]);
  csv += csvRow(["Bonus Sessions Banked", training.bonusSessionsAvailable || 0]);
  csv += "\r\n";

  csv += csvRow(["Training Since Last Game", "Count"]);
  constants.trainingTypes.forEach((type) => (csv += csvRow([type.label, sinceLastCounts.get(type.key) || 0])));
  csv += "\r\n";

  csv += csvRow(["Training Totals (Season)", "Count"]);
  constants.trainingTypes.forEach((type) => (csv += csvRow([type.label, seasonCounts.get(type.key) || 0])));
  csv += "\r\n";

  csv += csvRow(["Roster Position", "Pokemon ID", "Pokemon Name"]);
  constants.pokemonPositions.forEach((position) => {
    const pick = (side.slots || {})[position];
    csv += csvRow([position, pick ? pick.pokemonId : "", pick ? pick.pokemonName : ""]);
  });
  return csv;
};

// matchup: { id, week, day, date (Firestore Timestamp), time?, homeUid, awayUid }
// weekMatchups: every matchup in matchup.week, [{id, day, time?}] (for matchupTime's Sunday-slot ordering)
// home / away: the side shape described above for teamCsvSection
// constants: { pokemonPositions, trainingTypes } (see ../shared/constants.js)
const generateSnapshotCsv = ({ matchup, weekMatchups, home, away, constants }) => {
  let csv = "";
  csv += csvRow([
    "Matchup",
    `Week ${matchup.week} - ${dayLabel[matchup.day] || matchup.day}, ${formatMatchupDate(matchup.date)} - ${matchupTime(matchup, weekMatchups)}`,
  ]);
  csv += csvRow(["Home Team", home.teamName || "Unknown team"]);
  csv += csvRow(["Away Team", away.teamName || "Unknown team"]);
  csv += "\r\n";
  csv += teamCsvSection(home, "Home", matchup.date, constants);
  csv += "\r\n";
  csv += teamCsvSection(away, "Away", matchup.date, constants);
  return csv;
};

module.exports = { generateSnapshotCsv };
