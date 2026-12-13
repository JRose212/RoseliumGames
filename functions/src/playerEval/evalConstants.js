// Player Evaluation feature - constants shared by the payload builder, the
// request-creation callable, and the MCP tools' post_eval validation.
// Separate from functions/shared/constants.js on purpose: that file is
// hand-duplicated from config.js for browser/server parity of the two
// arrays every Cloud Function already needed (pokemonPositions,
// trainingTypes); nothing here is shared with the browser at all.

// No multi-season concept exists anywhere in this league's data model
// (confirmed - grepped the whole root tree, nothing). This constant
// exists purely to bucket the one evalRequests doc per manager per season
// (doc id `${uid}_${EVAL_SEASON}`) and to label the quota. Bump by hand
// next real season.
const EVAL_SEASON = 2026;
const EVAL_QUOTA_PER_SEASON = 1;

const SLOTS = [
  "QB", "RB", "FB", "WR1", "WR2", "TE", "LT", "RT", "LG", "RG", "C",
  "DE", "DT", "NT", "ILB1", "ILB2", "OLB1", "OLB2", "CB1", "CB2", "FS", "SS", "K",
];
const BENCH_SLOTS = ["BENCH1", "BENCH2", "BENCH3"];
const ALL_SLOTS = SLOTS.concat(BENCH_SLOTS);

// Baseline groups, per Player Eval Protocol.md.
const GROUP_OF_SLOT = {
  QB: "QB", RB: "RB", FB: "FB", WR1: "WR", WR2: "WR", TE: "TE",
  LT: "OT", RT: "OT", LG: "OG", RG: "OG", C: "C",
  DE: "DE", DT: "DT", NT: "NT",
  ILB1: "ILB", ILB2: "ILB", OLB1: "OLB", OLB2: "OLB",
  CB1: "CB", CB2: "CB", FS: "FS", SS: "SS", K: "K",
};
const GROUPS = ["QB", "RB", "FB", "WR", "TE", "OT", "OG", "C", "DE", "DT", "NT", "ILB", "OLB", "CB", "FS", "SS", "K"];

// group -> [statKey, sign] used for statGrade's z-score (sign flips for
// "-" stats, i.e. QB's int). These use the legacy combined box-score
// field names (tackles/int/defTD/passDeflections) - confirmed these are
// actually populated on every real saved box score alongside the split
// fields (functions/shared/boxScoreValidator.js's OPTIONAL_KEYS.DEFENSE
// comment), and they're exactly the names the protocol doc's own table
// uses, so no translation from the split shape is needed.
const KEY_STATS = {
  QB: [["passYds", 1], ["passTD", 1], ["int", -1], ["rushYds", 1]],
  RB: [["rushYds", 1], ["rushTD", 1], ["recYds", 1]],
  FB: [["rushYds", 1], ["rushTD", 1], ["recYds", 1]],
  WR: [["recYds", 1], ["receptions", 1], ["recTD", 1]],
  TE: [["recYds", 1], ["receptions", 1], ["recTD", 1]],
  OT: [["pancakes", 1]],
  OG: [["pancakes", 1]],
  C: [["pancakes", 1]],
  DE: [["sacks", 1], ["tfl", 1], ["tackles", 1]],
  DT: [["sacks", 1], ["tfl", 1], ["tackles", 1]],
  NT: [["tackles", 1], ["tfl", 1], ["sacks", 1]],
  ILB: [["tackles", 1], ["tfl", 1], ["sacks", 1], ["int", 1]],
  OLB: [["sacks", 1], ["tfl", 1], ["tackles", 1]],
  CB: [["int", 1], ["passDeflections", 1], ["tackles", 1]],
  FS: [["int", 1], ["passDeflections", 1], ["tackles", 1]],
  SS: [["tackles", 1], ["passDeflections", 1], ["int", 1]],
  K: [["fgPct", 1], ["fgMade", 1], ["long", 1]],
};

// Extra display-only stat shown in playerPerStart/leagueBaselines.stats
// alongside the key stats, for defense groups only - matches the one
// worked example in the payload schema docs (FS's stats included defTD
// alongside its three key stats). Not part of statGrade's z-score.
const DEFENSE_GROUPS = ["DE", "DT", "NT", "ILB", "OLB", "CB", "FS", "SS"];
const EXTRA_DISPLAY_STAT_BY_GROUP = Object.fromEntries(DEFENSE_GROUPS.map((g) => [g, "defTD"]));

// Trench groups eligible for the one-band grade move when basis is
// "stats+notes" - per both the protocol doc and the user's own post_eval
// validation rules.
const TRENCH_GROUPS = ["OT", "OG", "C", "DE", "DT", "NT"];

const GRADE_BANDS = ["below", "at", "above"]; // for the one-band-move check
const GRADE_ORDER = { below: 0, at: 1, above: 2 }; // limited_sample excluded - never move-eligible

module.exports = {
  EVAL_SEASON,
  EVAL_QUOTA_PER_SEASON,
  SLOTS,
  BENCH_SLOTS,
  ALL_SLOTS,
  GROUP_OF_SLOT,
  GROUPS,
  KEY_STATS,
  EXTRA_DISPLAY_STAT_BY_GROUP,
  TRENCH_GROUPS,
  GRADE_BANDS,
  GRADE_ORDER,
};
