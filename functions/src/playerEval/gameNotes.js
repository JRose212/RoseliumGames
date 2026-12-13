// Splits a matchup's free-text driveSummary into sentences, tagging each
// with whichever quarter marker (Q1-Q4) most recently preceded it in the
// text, best-effort - driveSummary is something the admin typed by hand,
// so a quarter marker won't always be there, and sentences without one
// are returned unprefixed rather than guessed at.
const QUARTER_MARKER = /\b(Q[1-4])\b/i;

const sentencesMentioning = (driveSummary, pokemonName) => {
  if (!driveSummary || !pokemonName) return [];
  const lines = driveSummary.split("\n");
  const matches = [];
  let currentQuarter = null;
  lines.forEach((line) => {
    const markerMatch = line.match(QUARTER_MARKER);
    if (markerMatch) currentQuarter = markerMatch[1].toUpperCase();
    // Split the line into sentences on ./!/? boundaries, keeping the
    // punctuation, and drop empty fragments left by the split.
    line
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((sentence) => {
        if (sentence.toLowerCase().includes(pokemonName.toLowerCase())) {
          matches.push(currentQuarter ? `${currentQuarter}: ${sentence}` : sentence);
        }
      });
  });
  return matches;
};

module.exports = { sentencesMentioning };
