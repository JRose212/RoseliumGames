// Player Evaluation feature - constants shared by the request-creation
// callable, the admin callables, and the MCP tools' post_eval validation.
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

// Baseline groups, per Player Eval Protocol.md - the values allowed in a
// posted eval's grades[].slot.
const GROUPS = ["QB", "RB", "FB", "WR", "TE", "OT", "OG", "C", "DE", "DT", "NT", "ILB", "OLB", "CB", "FS", "SS", "K"];

module.exports = {
  EVAL_SEASON,
  EVAL_QUOTA_PER_SEASON,
  SLOTS,
  BENCH_SLOTS,
  ALL_SLOTS,
  GROUPS,
};
