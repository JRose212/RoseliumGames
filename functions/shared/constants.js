// Duplicated by hand from config.js (root) - pokemonPositions and
// trainingTypes only, the two arrays the snapshot generator needs. Keep
// in sync with config.js if the position list or training types ever
// change (same "keep in sync by hand" tradeoff as firestore.rules's
// isAdmin() uid, since config.js is browser-only `window.siteConfig =
// {...}`, not something a Node Cloud Function can require()).

const pokemonPositions = [
  "QB", "RB", "FB", "WR1", "WR2", "TE", "LT", "RT", "LG", "RG", "C",
  "DE", "DT", "NT", "ILB1", "ILB2", "OLB1", "OLB2", "CB1", "CB2", "FS", "SS",
  "K",
  "BENCH1", "BENCH2", "BENCH3",
];

const trainingTypes = [
  { key: "passOffense", label: "Pass Offense" },
  { key: "runOffense", label: "Run Offense" },
  { key: "passDefense", label: "Pass Defense" },
  { key: "runDefense", label: "Run Defense" },
  { key: "filmSession", label: "Film Session" },
  { key: "teamBonding", label: "Team Bonding" },
];

// Same literal uid as config.js's adminUid / firestore.rules's isAdmin() -
// kept in sync by hand for the same reason those two already are (rules
// and this Node code can't read config.js, which is browser-only).
const adminUid = "x9IEoSPGiDfg2xeYpLIX34Muqmh2";

module.exports = { pokemonPositions, trainingTypes, adminUid };
