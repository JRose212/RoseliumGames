// Pure CSV builder - mirrors powderpuff-league/pokemon-schedule.js's
// exportMatchupCsv/teamCsvSection exactly (same row shapes, same column
// order), just fed structured data instead of reading live DOM/in-memory
// state. Kept framework-free so it's trivial to eyeball against the
// browser's own Export button output.

const csvField = (value) => {
  const str = String(value ?? "");
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};
const csvRow = (values) => values.map(csvField).join(",") + "\r\n";

const countByType = (typeKeys) => {
  const counts = new Map();
  typeKeys.forEach((key) => counts.set(key, (counts.get(key) || 0) + 1));
  return counts;
};

const activeStreak = (training) => {
  const t = training || {};
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const pad = (n) => String(n).padStart(2, "0");
  const yesterdayKey = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
  return t.lastTrainedDate && t.lastTrainedDate >= yesterdayKey ? t.currentStreak || 0 : 0;
};

// A non-final matchup (always true for a snapshot, which only ever
// freezes an upcoming game) has no cutoff yet - Infinity, same as the
// browser's own trainingCutoffMs for a not-yet-final game.
const trainingCutoffMs = (m) => {
  if (!m) return null;
  if (m.status !== "final") return Infinity;
  if (m.finalizedAt) return m.finalizedAt.toMillis();
  return m.date ? m.date.toMillis() : Infinity;
};

const trainingSinceLastGame = (trainingLog, currentMatchup, previousMatchup) => {
  if (!currentMatchup.date) return [];
  const startMs = previousMatchup ? trainingCutoffMs(previousMatchup) : null;
  const endMs = trainingCutoffMs(currentMatchup);
  return trainingLog
    .filter((log) => {
      const logMs = log.loggedAt ? log.loggedAt.toMillis() : new Date(`${log.date}T12:00:00`).getTime();
      return (startMs === null || logMs > startMs) && logMs <= endMs;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((log) => log.types || []);
};

const teamCsvSection = (matchup, label, teamData, constants) => {
  const training = teamData.training || {};
  const seasonCounts = countByType(teamData.trainingLog.flatMap((log) => log.types || []));
  const sinceLastCounts = countByType(trainingSinceLastGame(teamData.trainingLog, matchup, teamData.previousMatchup));

  let csv = "";
  csv += csvRow([`${label} Team`, teamData.teamName || "Unnamed Team"]);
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
    const pick = (teamData.slots || {})[position];
    csv += csvRow([constants.positionLabels[position] || position, pick ? pick.pokemonId : "", pick ? pick.pokemonName : ""]);
  });
  return csv;
};

const formatMatchupDate = (date) => {
  if (!date) return "";
  return date.toDate().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
};

const generateSnapshotCsv = ({ matchup, home, away, constants }) => {
  let csv = "";
  csv += csvRow(["Matchup", `Week ${matchup.week} - ${formatMatchupDate(matchup.date)}`]);
  csv += csvRow(["Home Team", home.teamName || "Unnamed Team"]);
  csv += csvRow(["Away Team", away.teamName || "Unnamed Team"]);
  csv += csvRow(["Scoring", `Touchdown = ${constants.touchdownPoints} points, no kicks or safeties`]);
  csv += "\r\n";
  csv += teamCsvSection(matchup, "Home", home, constants);
  csv += "\r\n";
  csv += teamCsvSection(matchup, "Away", away, constants);
  return csv;
};

module.exports = { generateSnapshotCsv };
