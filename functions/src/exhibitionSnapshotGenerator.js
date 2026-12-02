// Ported from pokemon-challenges.js's exportChallengeCsv - same CSV text,
// byte-for-byte, as data arguments instead of closures. Exhibition
// lineups are already immutable the moment each manager submits theirs
// (challengeLineups), so unlike the regular season there's no kickoff
// race to snapshot against - this just needs to read them on demand.

const csvField = (value) => {
  const str = String(value ?? "");
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};
const csvRow = (values) => values.map(csvField).join(",") + "\r\n";

const section = (teamName, label, slots, constants) => {
  let csv = csvRow([`${label} Team`, teamName]);
  csv += "\r\n";
  csv += csvRow(["Roster Position", "Pokemon ID", "Pokemon Name"]);
  constants.pokemonPositions.forEach((pos) => {
    const pick = (slots || {})[pos];
    csv += csvRow([pos, pick ? pick.pokemonId : "", pick ? pick.pokemonName : ""]);
  });
  return csv;
};

// home / away: { teamName, slots }
const generateExhibitionSnapshotCsv = ({ home, away, constants }) => {
  let csv = "";
  csv += csvRow(["Matchup", `Exhibition - ${away.teamName} @ ${home.teamName}`]);
  csv += csvRow(["Home Team", home.teamName]);
  csv += csvRow(["Away Team", away.teamName]);
  csv += csvRow(["Notes", "Exhibition: no training bonuses, no injuries, no ties (overtime until there's a winner)"]);
  csv += "\r\n";
  csv += section(home.teamName, "Home", home.slots, constants);
  csv += "\r\n";
  csv += section(away.teamName, "Away", away.slots, constants);
  return csv;
};

module.exports = { generateExhibitionSnapshotCsv };
