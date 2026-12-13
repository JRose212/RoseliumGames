window.siteConfig = {
  playersCsvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRUSV8rqQT0DIb8xkeVcFxCv8ImYTb0KbRyhcKaLMqw9IA-erXFBCzyySFinxGe529jrA8Yw11Qzrjx/pub?gid=701366900&single=true&output=csv",
  diceThroneCharactersCsvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRUSV8rqQT0DIb8xkeVcFxCv8ImYTb0KbRyhcKaLMqw9IA-erXFBCzyySFinxGe529jrA8Yw11Qzrjx/pub?gid=0&single=true&output=csv",
  unmatchedCharactersCsvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRUSV8rqQT0DIb8xkeVcFxCv8ImYTb0KbRyhcKaLMqw9IA-erXFBCzyySFinxGe529jrA8Yw11Qzrjx/pub?gid=1410128693&single=true&output=csv",
  googleCalendarId: "840188158400048b02ec5482ae4b0571ceffb3210167cd0cab4532605b70b20d@group.calendar.google.com",
  googleCalendarApiKey: "AIzaSyCbZI-jOv-WBXT2yMOBsSyMCeTve9ZQcow",

  // Fantasy Pokemon League config. Paste the Firebase web app config from
  // Firebase Console > Project settings > General > Your apps here.
  firebaseConfig: {
    apiKey: "AIzaSyBlhD8kJ41PHg-C00mVMSSzwFbtlAIWch0",
    authDomain: "pokemon-fantasy-football.firebaseapp.com",
    projectId: "pokemon-fantasy-football",
    storageBucket: "pokemon-fantasy-football.firebasestorage.app",
    messagingSenderId: "592103385042",
    appId: "1:592103385042:web:96baa24c0c401bed9b0a0b",
  },

  // Player Evaluation feature (My Team page). No multi-season concept
  // exists in this league's data model, so this just buckets one
  // evalRequests doc per manager per season (doc id "{uid}_{evalSeason}")
  // and labels the quota shown in the UI. Mirrored by hand server-side in
  // functions/src/playerEval/evalConstants.js - bump both next real season.
  evalSeason: 2026,
  evalQuotaPerSeason: 1,

  // One slot per roster position. Easy to edit if the league's position
  // list changes - nothing else in the app hardcodes these names.
  pokemonPositions: [
    "QB", "RB", "FB", "WR1", "WR2", "TE", "LT", "RT", "LG", "RG", "C",
    "DE", "DT", "NT", "ILB1", "ILB2", "OLB1", "OLB2", "CB1", "CB2", "FS", "SS",
    "K",
    "BENCH1", "BENCH2", "BENCH3",
  ],

  // Same slots as pokemonPositions, grouped for the roster page's
  // offense/defense list layout. Keep in sync with pokemonPositions above
  // if the position list ever changes. Bench slots have no position
  // restriction, same as every other slot - they're just filled/displayed
  // last.
  positionGroups: {
    offense: ["QB", "RB", "FB", "WR1", "WR2", "TE", "LT", "RT", "LG", "RG", "C"],
    defense: ["DE", "DT", "NT", "ILB1", "ILB2", "OLB1", "OLB2", "CB1", "CB2", "FS", "SS"],
    specialTeams: ["K"],
    bench: ["BENCH1", "BENCH2", "BENCH3"],
  },

  // Offense/Defense Coordinator screens (My Team) - roughly where each
  // position lines up on a real field, as percentages within that unit's
  // own half (x: 0-100 left-to-right, y: 0 at the line of scrimmage up to
  // 100 deep in that unit's own territory). The Coordinator page mirrors
  // the y-axis for whichever unit is drawn on top, so both halves meet at
  // a shared line-of-scrimmage divider - y values for the line positions
  // (LT/LG/C/RG/RT/WR1/WR2 on offense, DE/NT/DT on defense) deliberately
  // keep real distance from y=0, not just a token amount: a box's own
  // half-height can otherwise poke past its field's edge and into the
  // other team's half (that's what "overlapping across the line of
  // scrimmage" was - not a stacking/z-index problem, an actual position
  // problem). Not league-specific - same real positions, same real field
  // - so there's no reason for this to differ between leagues. K rides
  // along with the offensive formation (see the Coordinator page) since
  // this league has no standalone special-teams screen.
  fieldFormations: {
    offense: {
      WR1: { x: 8, y: 9 },
      LT: { x: 33, y: 9 },
      LG: { x: 42, y: 9 },
      C: { x: 50, y: 9 },
      RG: { x: 58, y: 9 },
      RT: { x: 67, y: 9 },
      WR2: { x: 93, y: 9 },
      TE: { x: 80, y: 15 },
      QB: { x: 50, y: 40 },
      RB: { x: 40, y: 58 },
      FB: { x: 60, y: 58 },
      K: { x: 12, y: 80 },
    },
    // Narrow-screen-only override for the offensive formation's x spacing
    // - the desktop line's 8-9% gaps between LT/LG/C/RG/RT overlap once
    // boxes are mobile-sized, no matter how small the box gets, so this
    // isn't a uniform shrink of the desktop layout - it's wider line
    // spacing (11% gaps). y values match the desktop set above. Defense
    // doesn't need an x override - its desktop gaps (17%+) already have
    // enough room on mobile.
    offenseMobile: {
      WR1: { x: 10, y: 9 },
      LT: { x: 28, y: 9 },
      LG: { x: 39, y: 9 },
      C: { x: 50, y: 9 },
      RG: { x: 61, y: 9 },
      RT: { x: 72, y: 9 },
      WR2: { x: 92, y: 9 },
      TE: { x: 83, y: 15 },
      QB: { x: 50, y: 40 },
      RB: { x: 36, y: 58 },
      FB: { x: 64, y: 58 },
      K: { x: 12, y: 80 },
    },
    defense: {
      DE: { x: 33, y: 9 },
      NT: { x: 50, y: 9 },
      DT: { x: 67, y: 9 },
      OLB1: { x: 20, y: 24 },
      ILB1: { x: 42, y: 24 },
      ILB2: { x: 58, y: 24 },
      OLB2: { x: 80, y: 24 },
      CB1: { x: 6, y: 9 },
      CB2: { x: 94, y: 9 },
      SS: { x: 40, y: 78 },
      FS: { x: 60, y: 92 },
    },
    // Narrow-screen-only override - just SS/FS staying at the shallower
    // desktop-used-to-have depth. The field's overall height is tighter
    // on mobile, so pushing the safeties as deep as desktop does leaves
    // less room to work with there; the rest of the defense is identical
    // to the desktop set above.
    defenseMobile: {
      DE: { x: 33, y: 9 },
      NT: { x: 50, y: 9 },
      DT: { x: 67, y: 9 },
      OLB1: { x: 20, y: 24 },
      ILB1: { x: 42, y: 24 },
      ILB2: { x: 58, y: 24 },
      OLB2: { x: 80, y: 24 },
      CB1: { x: 6, y: 9 },
      CB2: { x: 94, y: 9 },
      SS: { x: 40, y: 64 },
      FS: { x: 60, y: 76 },
    },
  },

  // Legendary and Mythical Pokemon, excluded from the draft, pre-draft
  // rankings, and free agency entirely - shown grayed-out/labeled
  // "Legendary" everywhere they'd otherwise appear (including the plain
  // Pokedex browse page). PokeAPI has no bulk "is legendary" list - each
  // species' own detail page carries that flag, and fetching all ~1300
  // individually isn't practical for a static site - so this is a
  // hand-maintained list instead, grouped by generation for easy editing
  // if a new game's legendaries need adding. High confidence through Gen
  // 8; the Gen 9 DLC-era entries (Loyal Three, Ogerpon, Terapagos,
  // Pecharunt) are the ones most worth double-checking.
  legendaryPokemonIds: [
    // Gen 1: birds, Mewtwo, Mew
    144, 145, 146, 150, 151,
    // Gen 2: beasts, Lugia, Ho-Oh, Celebi
    243, 244, 245, 249, 250, 251,
    // Gen 3: Regis, Eon duo, weather trio, Jirachi, Deoxys
    377, 378, 379, 380, 381, 382, 383, 384, 385, 386,
    // Gen 4: lake trio, Dialga/Palkia/Giratina, Heatran, Regigigas,
    // Cresselia, Manaphy, Darkrai, Shaymin, Arceus
    480, 481, 482, 483, 484, 485, 486, 487, 488, 490, 491, 492, 493,
    // Gen 5: Victini, swords of justice, forces of nature, Kyurem,
    // Keldeo, Meloetta, Genesect
    494, 638, 639, 640, 641, 642, 643, 644, 645, 646, 647, 648, 649,
    // Gen 6: Xerneas, Yveltal, Zygarde, Diancie, Hoopa, Volcanion
    716, 717, 718, 719, 720, 721,
    // Gen 7: Tapus, cosmog line, Ultra Beasts, Magearna, Marshadow,
    // Necrozma, Zeraora, Meltan/Melmetal
    785, 786, 787, 788, 789, 790, 791, 792, 793, 794, 795, 796, 797, 798,
    799, 800, 801, 802, 803, 804, 805, 806, 807, 808, 809,
    // Gen 8: Zacian, Zamazenta, Eternatus, Zarude, Regieleki, Regidrago,
    // Glastrier, Spectrier, Calyrex
    888, 889, 890, 893, 894, 895, 896, 897, 898,
    // Gen 9: treasures of ruin, box legends (Walking Wake/Iron Leaves are
    // Paradox Pokemon, not legendary-flagged, so deliberately left out),
    // loyal three + Ogerpon, Terapagos, Pecharunt
    1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015, 1016, 1017, 1024, 1025,
  ],

  // Daily team training (My Team page). Each type's "item" is the PokeAPI
  // sprites repo item slug shown on its button - chosen to fit the
  // training concept rather than being literally about that item (the
  // stat-boosting vitamins map 1:1 onto attack/defense/sp.atk/sp.def,
  // which lines up neatly with run/pass offense/defense).
  trainingTypes: [
    { key: "passOffense", label: "Pass Offense", color: "#2f6fed", item: "calcium" },
    { key: "runOffense", label: "Run Offense", color: "#d9542f", item: "protein" },
    { key: "passDefense", label: "Pass Defense", color: "#2fa7c7", item: "zinc" },
    { key: "runDefense", label: "Run Defense", color: "#3f9e52", item: "iron" },
    { key: "filmSession", label: "Film Session", color: "#8e5fd9", item: "tm-normal" },
    { key: "teamBonding", label: "Team Bonding", color: "#d9a62f", item: "exp-share" },
  ],
  // Mirrors league activity (picks/autodraft, free agency, trades,
  // results) into a Discord channel - a plain Discord webhook URL, no
  // bot/backend involved. Treat this like a password: anyone who has it
  // can post to that channel, and it necessarily lives here in client-
  // side code since this site has no server to hide it behind. Leave as
  // "" to disable.
  discordWebhookUrl: "https://discord.com/api/webhooks/1560029114906443787/G4kdRTUO-smng_vuodGEcDHmLa7KN_F1bi4vSe4I8AxUZybusZhUWEQXAgnxybJFN-QB",

  // A separate webhook, posted to its own dedicated Discord channel,
  // announcing new broadcast episodes (see broadcasts.js). Not called from
  // any site code - publishing a new episode is a manual step (upload the
  // mp3, add an entry here, commit), so the announcement happens the same
  // way: by hand, at publish time, not from a live site event.
  discordBroadcastWebhookUrl: "https://discord.com/api/webhooks/1560033449048416316/Jx4lRD4VJ8aSiHKb_uHx18FXz4XznXDniYXttzRlPfAdOt834QlQ7vLCgmn2nuEOvzuH",

  trainingInfoBlurb:
    'Train your Team daily to enhance their abilities in their upcoming matchup. You are allowed to do one training session per day so choose wisely between "Pass Defense", "Run Defense", "Pass Offense", "Run Offense", "Film Session", "Team Bonding". Each training type provides different benefits to your team to edge out your opponent. Training more than your opponent for the week does not guarantee you win the matchup but it does help tip the scales. Determine your best training regiment and log in daily to get them right.\n\nLosing a matchup grants you a bonus practice session for the upcoming week, so be sure to use them. Bonus training sessions stack per week until your team wins a game.',

  pokeApiBaseUrl: "https://pokeapi.co/api/v2",
  pokemonListCacheTtlMs: 30 * 24 * 60 * 60 * 1000, // 30 days
  pokemonDetailCacheTtlMs: 90 * 24 * 60 * 60 * 1000, // 90 days
  minManagersToStartDraft: 8,

  // Client-side only - just controls whether admin buttons/screens are
  // shown. The real enforcement is isAdmin() in firestore.rules, which
  // has to hardcode this same uid separately since rules can't read this file.
  adminUid: "x9IEoSPGiDfg2xeYpLIX34Muqmh2",
  autodraftTimeoutMs: 20 * 1000, // 20 seconds - live draft night
  regularSeasonWeeks: 13,

  // Box score stats (Stats & Analytics page). One flat stat shape covers
  // every position - boxScoreStatFields says which of those keys are
  // relevant to show for a given roster slot, so e.g. a QB's row doesn't
  // display "0 sacks". Bench slots are deliberately left out - only
  // starters get box score stats, same as real fantasy football.
  boxScoreStatFields: {
    QB: ["passCmp", "passAtt", "passYds", "passTD", "int", "rushYds", "rushTD"],
    RB: ["rushAtt", "rushYds", "rushTD", "receptions", "recYds", "recTD"],
    FB: ["rushAtt", "rushYds", "rushTD", "receptions", "recYds", "recTD"],
    WR1: ["targets", "receptions", "recYds", "recTD", "rushYds", "rushTD"],
    WR2: ["targets", "receptions", "recYds", "recTD", "rushYds", "rushTD"],
    TE: ["targets", "receptions", "recYds", "recTD", "rushYds", "rushTD"],
    LT: ["pancakes"],
    RT: ["pancakes"],
    LG: ["pancakes"],
    RG: ["pancakes"],
    C: ["pancakes"],
    DE: ["tackles", "sacks", "tfl", "int", "defTD"],
    DT: ["tackles", "sacks", "tfl", "int", "defTD"],
    NT: ["tackles", "sacks", "tfl", "int", "defTD"],
    ILB1: ["tackles", "sacks", "tfl", "int", "defTD"],
    ILB2: ["tackles", "sacks", "tfl", "int", "defTD"],
    OLB1: ["tackles", "sacks", "tfl", "int", "defTD"],
    OLB2: ["tackles", "sacks", "tfl", "int", "defTD"],
    CB1: ["tackles", "int", "passDeflections", "defTD"],
    CB2: ["tackles", "int", "passDeflections", "defTD"],
    FS: ["tackles", "int", "passDeflections", "defTD"],
    SS: ["tackles", "int", "passDeflections", "defTD"],
    K: ["fgMade", "fgAtt", "long", "xpMade"],
  },
  boxScoreStatLabels: {
    passCmp: "Comp",
    passAtt: "Pass Att",
    passYds: "Pass Yds",
    passTD: "Pass TD",
    int: "INT",
    rushAtt: "Rush Att",
    rushYds: "Rush Yds",
    rushTD: "Rush TD",
    targets: "Targets",
    receptions: "Rec",
    recYds: "Rec Yds",
    recTD: "Rec TD",
    tackles: "Tackles",
    sacks: "Sacks",
    tfl: "TFL",
    passDeflections: "PD",
    defTD: "Def TD",
    pancakes: "Pancakes",
    fgMade: "FG Made",
    fgAtt: "FG Att",
    long: "Long",
    xpMade: "XP Made",
  },
  // Season leaderboard categories (Stats & Analytics page) - a curated
  // subset of the stat keys above, summed across every box score.
  boxScoreLeaderboardCategories: [
    { key: "passYds", label: "Passing Yards" },
    { key: "passTD", label: "Passing TDs" },
    { key: "rushYds", label: "Rushing Yards" },
    { key: "rushTD", label: "Rushing TDs" },
    { key: "receptions", label: "Receptions" },
    { key: "recYds", label: "Receiving Yards" },
    { key: "recTD", label: "Receiving TDs" },
    { key: "tackles", label: "Tackles" },
    { key: "sacks", label: "Sacks" },
    { key: "int", label: "Interceptions Caught", excludeSlots: ["QB"] },
    { key: "defTD", label: "Defensive TDs" },
    { key: "fgMade", label: "Field Goals Made" },
  ],

  // Fixed circular axis order for the type-composition radar charts (My
  // Team, Rosters). Computed once offline via simulated annealing: scored
  // every pair of types by "tension" (attack multiplier A-on-B plus B-on-
  // A, so e.g. Water/Fire = 2 + 0.5 = 2.5), then searched for the
  // ordering that puts high-tension pairs as far apart on the wheel as
  // possible. It can't be perfect - type effectiveness has cycles (Fire
  // beats Grass beats Water beats Fire), so not every rivalry can be
  // directly opposite - but most of the strongest rivalries land roughly
  // opposite or at least off to the side: Psychic/Bug, Water/Ground,
  // Fighting/Steel, Bug/Dark, Ice/Ground, Ground/Steel, and Grass/Rock all
  // land 90%+ of the way to fully opposite. A few strong pairs (Fire/
  // Ground, Water/Rock, Bug/Rock) end up closer together than ideal -
  // there just isn't room on one 18-point wheel to separate every strong
  // rivalry, so this is the best tradeoff the search found, not a perfect
  // mapping.
  typeWheelOrder: [
    "ghost", "poison", "rock", "normal", "ice", "water", "steel", "dark",
    "psychic", "electric", "grass", "dragon", "fire", "flying", "ground",
    "fairy", "fighting", "bug",
  ],
};
