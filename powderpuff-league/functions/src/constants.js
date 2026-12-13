// Duplicated by hand from powderpuff-league/config.js - a Node Cloud
// Function can't require() a browser-only `window.siteConfig = {...}`
// file, so this is kept in sync by hand (same tradeoff as firestore.rules'
// isAdmin() uid).

const pokemonPositions = ["QB", "RB", "BLK1", "BLK2", "BLK3", "WR1", "WR2", "S", "LB", "T1", "T2", "T3", "CB1", "CB2"];

const positionLabels = {
  QB: "Quarterback",
  RB: "Running Back",
  BLK1: "Blocker 1",
  BLK2: "Blocker 2",
  BLK3: "Blocker 3",
  WR1: "Wide Receiver 1",
  WR2: "Wide Receiver 2",
  S: "Safety",
  LB: "Linebacker",
  T1: "Tackle 1",
  T2: "Tackle 2",
  T3: "Tackle 3",
  CB1: "Cornerback 1",
  CB2: "Cornerback 2",
};

const trainingTypes = [
  { key: "teamHike", label: "Team Hike" },
  { key: "touchdownChoreo", label: "Touchdown Celebration Choreo" },
  { key: "spaDay", label: "Spa Day" },
  { key: "teamYoga", label: "Team Yoga" },
  { key: "playOutside", label: "Play Outside" },
  { key: "gameplanning", label: "Gameplanning" },
];

const touchdownPoints = 7;

// Same literal uid as config.js's adminUid / firestore.rules's isAdmin().
const adminUid = "7pr4oGgKMtaB8vaPWhBEYAfU0Mk1";

// Same Discord webhook as the browser's config.js (shared server/channel
// with the other leagues) - the prefix is what keeps posts distinguishable.
const discordWebhookUrl =
  "https://discord.com/api/webhooks/1560029114906443787/G4kdRTUO-smng_vuodGEcDHmLa7KN_F1bi4vSe4I8AxUZybusZhUWEQXAgnxybJFN-QB";
const discordMessagePrefix = "🎀 Powderpuff: ";

module.exports = {
  pokemonPositions,
  positionLabels,
  trainingTypes,
  touchdownPoints,
  adminUid,
  discordWebhookUrl,
  discordMessagePrefix,
};
