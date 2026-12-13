// Small, pure math helpers for the league-wide stat scan - no Firestore
// calls in here, just arrays in, numbers out, so the z-score/rank logic
// is easy to eyeball against the protocol doc's own worked examples.

const round2 = (n) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

// Population standard deviation (not sample) - the protocol doc says
// "population standard deviation across the same observations."
const popStdDev = (values) => {
  if (!values.length) return null;
  const mu = mean(values);
  const variance = values.reduce((acc, v) => acc + (v - mu) ** 2, 0) / values.length;
  return Math.sqrt(variance);
};

// z = (player − leagueMean) / leagueStdDev, sign flipped for "-" stats.
// null if stdDev is 0 (or missing) - "skip any stat whose stdDev is 0."
const zScore = (playerValue, leagueMean, leagueStdDev, sign) => {
  if (playerValue === null || playerValue === undefined) return null;
  if (!leagueStdDev) return null;
  const z = (playerValue - leagueMean) / leagueStdDev;
  return sign < 0 ? -z : z;
};

const avgZ = (zValues) => {
  const nonNull = zValues.filter((z) => z !== null && z !== undefined);
  return nonNull.length ? nonNull.reduce((a, b) => a + b, 0) / nonNull.length : null;
};

// starts < 3 -> limited_sample regardless of z. Else above/below/at on
// the usual +-0.5 band, "at" when avgZ is null (stdDev-starved league).
const gradeFromAvgZ = (starts, avgZValue) => {
  if (starts < 3) return "limited_sample";
  if (avgZValue === null || avgZValue === undefined) return "at";
  if (avgZValue >= 0.5) return "above";
  if (avgZValue <= -0.5) return "below";
  return "at";
};

// Standard competition ranking (1,2,2,4,...) - "ties share the higher
// rank." `higherIsBetter` false flips the sort for "-" stats (QB int).
const rankWithTies = (values, higherIsBetter) => {
  const sorted = [...values].sort((a, b) => (higherIsBetter ? b - a : a - b));
  return (value) => sorted.findIndex((v) => v === value) + 1;
};

module.exports = { round2, mean, popStdDev, zScore, avgZ, gradeFromAvgZ, rankWithTies };
