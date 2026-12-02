// Strict box-score validation (build spec Part 3), shared between the
// Cloud Functions connector (Node, via module.exports) and the admin
// declare-result form (browser, via window.BoxScoreValidator - loaded
// with a plain <script> tag, same convention as pokemon-gamecast-
// validator.js but with a Node export branch added). One implementation,
// two callers - see the project's plan doc for why this file lives here
// instead of in pokemon-schedule.js itself.
//
// Resolved disagreements between the build spec and the live site (see
// the plan doc's "Two things the spec itself asks to flag" section):
// - Defense keys use the SPLIT shape (soloTackles/assistTackles,
//   intTD/fumbleTD) that pokemon-stats.js actually reads, not the
//   combined tackles/defTD the spec's table also listed. Reconciliation
//   rules 5 and 6 (tackles = solo+assist, defTD = intTD+fumbleTD) are
//   therefore not applicable - there's no combined field to check a
//   split against - and are omitted below.
// - Rule 9 (exhibition games can't tie) doesn't apply here - exhibitions
//   are a fully separate system (pokemon-challenges.js) with their own
//   result flow that already enforces this independently.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BoxScoreValidator = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const SLOTS = [
    "QB", "RB", "FB", "WR1", "WR2", "TE", "LT", "RT", "LG", "RG", "C",
    "DE", "DT", "NT", "ILB1", "ILB2", "OLB1", "OLB2", "CB1", "CB2", "FS", "SS", "K",
  ];
  const BENCH_SLOTS = ["BENCH1", "BENCH2", "BENCH3"];
  const RECEIVER_SLOTS = ["RB", "FB", "WR1", "WR2", "TE"];
  const LINE_SLOTS = ["LT", "RT", "LG", "RG", "C"];
  const DEFENSE_SLOTS = ["DE", "DT", "NT", "ILB1", "ILB2", "OLB1", "OLB2", "CB1", "CB2", "FS", "SS"];

  const ALLOWED_KEYS = {
    QB: [
      "passCmp", "passAtt", "passYds", "passLong", "passTD", "int", "sacksTaken", "sackYdsLost",
      "rushAtt", "rushYds", "rushLong", "rushBig", "rushTD", "rushFum", "rushFumLost", "rushFD",
      "twoPtPass", "twoPtRush",
    ],
    RECEIVER: [
      "rushAtt", "rushYds", "rushLong", "rushBig", "rushTD", "rushFum", "rushFumLost", "rushFD",
      "targets", "receptions", "recYds", "recLong", "recBig", "recTD", "recFum", "recFumLost", "yac", "recFD",
      "twoPtRush", "twoPtRec",
    ],
    LINE: ["pancakes"],
    DEFENSE: [
      "soloTackles", "assistTackles", "sacks", "sackYds", "tfl", "passDeflections",
      "int", "intYds", "intLong", "intTD", "forcedFumbles", "fumbleRecoveries", "fumbleTD", "safeties",
    ],
    K: ["fgMade", "fgAtt", "long", "xpMade"],
  };

  // tackles/defTD: real saved box scores (confirmed against live Week 7+
  // data) carry these alongside the split keys, not instead of them -
  // apparently a legacy/compat pair kept for the Schedule page's terse
  // recap (config.js's boxScoreStatFields), which predates the Stats
  // page's split fields. Optional rather than required, since a
  // connector-posted box score (following the format already documented
  // to the user) won't include them - but when present, they're real
  // reconciliation targets (rules 5/6 below), not just tolerated noise.
  const OPTIONAL_KEYS = { DEFENSE: ["tackles", "defTD"] };

  const requiredKeysFor = (slot) => {
    if (slot === "QB") return ALLOWED_KEYS.QB;
    if (RECEIVER_SLOTS.indexOf(slot) !== -1) return ALLOWED_KEYS.RECEIVER;
    if (LINE_SLOTS.indexOf(slot) !== -1) return ALLOWED_KEYS.LINE;
    if (DEFENSE_SLOTS.indexOf(slot) !== -1) return ALLOWED_KEYS.DEFENSE;
    if (slot === "K") return ALLOWED_KEYS.K;
    return [];
  };
  const optionalKeysFor = (slot) => (DEFENSE_SLOTS.indexOf(slot) !== -1 ? OPTIONAL_KEYS.DEFENSE : []);
  const allowedKeysFor = (slot) => requiredKeysFor(slot).concat(optionalKeysFor(slot));

  const YARDAGE_KEYS = ["passYds", "rushYds", "recYds", "yac", "intYds"];
  // long key -> its yardage total, for the "may be negative only when
  // the matching total is negative or zero" structural rule. K's "long"
  // has no yardage total it's paired against (there's no such thing as
  // negative field goal yardage) - treated as a plain count stat below.
  const LONG_KEY_TOTALS = { passLong: "passYds", rushLong: "rushYds", recLong: "recYds", intLong: "intYds" };

  // "Mr. Mime" / "mr-mime" / "MR MIME" all become "mr-mime", same
  // convention as pokemon-stats.js's statsPokemonName, plus stripping
  // the form suffixes the spec calls out (a snapshot's roster was
  // generated from PokeAPI's default-form name, a posted box score might
  // use the plain species name instead, or vice versa).
  const FORM_SUFFIXES = ["-incarnate", "-male", "-standard", "-amped", "-two-segment", "-zero", "-single-strike"];
  const normalizeName = (name) => {
    let slug = String(name || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/['’.]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    for (let i = 0; i < FORM_SUFFIXES.length; i++) {
      const suffix = FORM_SUFFIXES[i];
      if (slug.length > suffix.length && slug.slice(-suffix.length) === suffix) {
        slug = slug.slice(0, -suffix.length);
        break;
      }
    }
    return slug;
  };

  const num = (stats, key) => Number((stats && stats[key]) || 0);

  // --- Structure: exactly the 23 slots, no duplicates/bench/unknowns,
  // every entry shaped right, every stat key allowed-and-present with a
  // legal integer value. Returns { entry-by-slot } (or null if the side
  // itself isn't even an array) so later passes don't have to re-scan. ---
  const validateStructure = (side, label, errors) => {
    if (!Array.isArray(side)) {
      errors.push({ code: "NOT_ARRAY", message: `boxScore.${label} must be an array.`, path: `boxScore.${label}` });
      return null;
    }
    const bySlot = {};
    side.forEach((entry, i) => {
      const entryPath = `boxScore.${label}[${i}]`;
      if (!entry || typeof entry !== "object") {
        errors.push({ code: "INVALID_ENTRY", message: `${label}[${i}] isn't an object.`, path: entryPath });
        return;
      }
      const slot = entry.slot;
      if (typeof slot !== "string" || !slot) {
        errors.push({ code: "MISSING_SLOT", message: `${label}[${i}] is missing "slot".`, path: `${entryPath}.slot` });
        return;
      }
      if (BENCH_SLOTS.indexOf(slot) !== -1) {
        errors.push({
          code: "BENCH_SLOT",
          message: `${label}[${i}] is a bench slot (${slot}) - only starters get box score stats.`,
          path: `${entryPath}.slot`,
        });
        return;
      }
      if (SLOTS.indexOf(slot) === -1) {
        errors.push({ code: "UNKNOWN_SLOT", message: `${label}[${i}] has an unrecognized slot "${slot}".`, path: `${entryPath}.slot` });
        return;
      }
      if (bySlot[slot]) {
        errors.push({ code: "DUPLICATE_SLOT", message: `${label} has slot "${slot}" more than once.`, path: `${entryPath}.slot` });
        return;
      }
      if (!entry.pokemonName) {
        errors.push({ code: "MISSING_NAME", message: `${label}.${slot} is missing "pokemonName".`, path: `${entryPath}.pokemonName` });
      }
      const stats = entry.stats || {};
      const required = requiredKeysFor(slot);
      const allowed = allowedKeysFor(slot);
      const statsPath = `boxScore.${label}.${slot}.stats`;
      allowed.forEach((key) => {
        if (!(key in stats)) {
          if (required.indexOf(key) !== -1) {
            errors.push({ code: "MISSING_STAT", message: `${label}.${slot}.stats is missing "${key}".`, path: `${statsPath}.${key}` });
          }
          return; // optional key simply absent - nothing to validate
        }
        const value = stats[key];
        if (typeof value !== "number" || !Number.isInteger(value)) {
          errors.push({ code: "NOT_INTEGER", message: `${label}.${slot}.stats.${key} must be an integer.`, path: `${statsPath}.${key}` });
          return;
        }
        if (YARDAGE_KEYS.indexOf(key) !== -1) return; // any sign allowed
        if (key in LONG_KEY_TOTALS) {
          const total = num(stats, LONG_KEY_TOTALS[key]);
          if (value < 0 && total > 0) {
            errors.push({
              code: "INVALID_LONG_SIGN",
              message: `${label}.${slot}.stats.${key} is negative but ${LONG_KEY_TOTALS[key]} is positive.`,
              path: `${statsPath}.${key}`,
            });
          }
          return;
        }
        if (value < 0) {
          errors.push({ code: "NEGATIVE_COUNT", message: `${label}.${slot}.stats.${key} can't be negative.`, path: `${statsPath}.${key}` });
        }
      });
      Object.keys(stats).forEach((key) => {
        if (allowed.indexOf(key) === -1) {
          errors.push({ code: "EXTRA_STAT", message: `${label}.${slot}.stats has an unexpected key "${key}".`, path: `${statsPath}.${key}` });
        }
      });
      bySlot[slot] = entry;
    });
    SLOTS.forEach((slot) => {
      if (!bySlot[slot]) {
        errors.push({ code: "MISSING_SLOT_ENTRY", message: `${label} is missing slot "${slot}".`, path: `boxScore.${label}` });
      }
    });
    return bySlot;
  };

  // --- pokemonName must match the snapshot's roster for that slot/side. ---
  const validateNames = (bySlot, label, rosterSide, errors) => {
    if (!bySlot || !rosterSide) return;
    SLOTS.forEach((slot) => {
      const entry = bySlot[slot];
      const expected = rosterSide[slot];
      if (!entry || !entry.pokemonName || !expected) return;
      if (normalizeName(entry.pokemonName) !== normalizeName(expected)) {
        errors.push({
          code: "NAME_MISMATCH",
          message: `${label}.${slot} pokemonName "${entry.pokemonName}" doesn't match the snapshot ("${expected}").`,
          path: `boxScore.${label}.${slot}.pokemonName`,
        });
      }
    });
  };

  // --- Reconciliation: cross-field math within and across the two sides.
  // Only runs when both sides passed structure validation cleanly -
  // there's no sound math to check against a side with missing slots. ---
  const computeScore = (bySlot) => {
    let score = 0;
    SLOTS.forEach((slot) => {
      const stats = (bySlot[slot] && bySlot[slot].stats) || {};
      if (slot === "QB" || RECEIVER_SLOTS.indexOf(slot) !== -1) {
        score += 6 * num(stats, "rushTD");
        score += 2 * num(stats, "twoPtRush");
      }
      if (RECEIVER_SLOTS.indexOf(slot) !== -1) {
        score += 6 * num(stats, "recTD");
        score += 2 * num(stats, "twoPtRec");
      }
      if (DEFENSE_SLOTS.indexOf(slot) !== -1) {
        score += 6 * (num(stats, "intTD") + num(stats, "fumbleTD"));
        score += 2 * num(stats, "safeties");
      }
      if (slot === "K") {
        score += num(stats, "xpMade") + 3 * num(stats, "fgMade");
      }
    });
    return score;
  };

  const sumAcross = (bySlot, slots, key) => slots.reduce((total, slot) => total + num((bySlot[slot] || {}).stats, key), 0);

  const validateReconciliation = (home, away, homeScore, awayScore, errors) => {
    [{ side: home, label: "home", score: homeScore }, { side: away, label: "away", score: awayScore }].forEach(({ side, label, score }) => {
      const computed = computeScore(side);
      if (computed !== score) {
        errors.push({
          code: "SCORE_MISMATCH",
          message: `${label}Score ${score} doesn't match the box score's computed total (${computed}).`,
          path: `${label}Score`,
        });
      }
    });

    [{ s: home, o: away, label: "home" }, { s: away, o: home, label: "away" }].forEach(({ s, o, label }) => {
      const qb = (s.QB && s.QB.stats) || {};
      const sumRec = (key) => sumAcross(s, RECEIVER_SLOTS, key);
      [
        ["passYds", sumRec("recYds"), "recYds"],
        ["passTD", sumRec("recTD"), "recTD"],
        ["passCmp", sumRec("receptions"), "receptions"],
        ["twoPtPass", sumRec("twoPtRec"), "twoPtRec"],
      ].forEach(([qbKey, receiverTotal, receiverKey]) => {
        const qbValue = num(qb, qbKey);
        if (qbValue !== receiverTotal) {
          errors.push({
            code: "PASS_REC_MISMATCH",
            message: `${label} QB ${qbKey} ${qbValue} != sum of ${receiverKey} ${receiverTotal}`,
            path: `boxScore.${label}.QB.stats.${qbKey}`,
          });
        }
      });

      const oInt = sumAcross(o, DEFENSE_SLOTS, "int");
      if (num(qb, "int") !== oInt) {
        errors.push({
          code: "INT_MISMATCH",
          message: `${label} QB int ${num(qb, "int")} != sum of opposing defenders' int ${oInt}`,
          path: `boxScore.${label}.QB.stats.int`,
        });
      }
      const oSacks = sumAcross(o, DEFENSE_SLOTS, "sacks");
      if (num(qb, "sacksTaken") !== oSacks) {
        errors.push({
          code: "SACK_MISMATCH",
          message: `${label} QB sacksTaken ${num(qb, "sacksTaken")} != sum of opposing defenders' sacks ${oSacks}`,
          path: `boxScore.${label}.QB.stats.sacksTaken`,
        });
      }
      const oSackYds = sumAcross(o, DEFENSE_SLOTS, "sackYds");
      if (num(qb, "sackYdsLost") !== oSackYds) {
        errors.push({
          code: "SACK_YDS_MISMATCH",
          message: `${label} QB sackYdsLost ${num(qb, "sackYdsLost")} != sum of opposing defenders' sackYds ${oSackYds}`,
          path: `boxScore.${label}.QB.stats.sackYdsLost`,
        });
      }
    });

    [{ side: home, label: "home" }, { side: away, label: "away" }].forEach(({ side, label }) => {
      SLOTS.forEach((slot) => {
        const entry = side[slot];
        if (!entry) return;
        const stats = entry.stats || {};
        const statsPath = `boxScore.${label}.${slot}.stats`;
        const bound = (key, maxKey) => {
          if (!(key in stats) || !(maxKey in stats)) return;
          if (num(stats, key) > num(stats, maxKey)) {
            errors.push({
              code: "BOUND_EXCEEDED",
              message: `${label}.${slot}.stats.${key} (${num(stats, key)}) exceeds ${maxKey} (${num(stats, maxKey)}).`,
              path: `${statsPath}.${key}`,
            });
          }
        };
        bound("passCmp", "passAtt");
        bound("receptions", "targets");
        bound("fgMade", "fgAtt");
        bound("rushFumLost", "rushFum");
        bound("recFumLost", "recFum");
        bound("rushBig", "rushAtt");
        bound("recBig", "receptions");
        bound("rushTD", "rushAtt");
        bound("recTD", "receptions");
        bound("intTD", "int");
        if (slot === "QB") bound("passTD", "passCmp");

        const zeroImpliesZero = (countKey, longKey) => {
          if (!(countKey in stats) || !(longKey in stats)) return;
          if (num(stats, countKey) === 0 && num(stats, longKey) !== 0) {
            errors.push({
              code: "LONG_WITHOUT_PLAYS",
              message: `${label}.${slot}.stats.${longKey} is ${num(stats, longKey)} but ${countKey} is 0.`,
              path: `${statsPath}.${longKey}`,
            });
          }
        };
        if (slot === "QB") {
          zeroImpliesZero("passCmp", "passLong");
          zeroImpliesZero("rushAtt", "rushLong");
        }
        if (RECEIVER_SLOTS.indexOf(slot) !== -1) {
          zeroImpliesZero("receptions", "recLong");
          zeroImpliesZero("rushAtt", "rushLong");
        }
        if (DEFENSE_SLOTS.indexOf(slot) !== -1) {
          zeroImpliesZero("int", "intLong");

          // Optional legacy/compat fields (see OPTIONAL_KEYS.DEFENSE) -
          // only checked when actually present, since a connector-posted
          // box score following the documented split-only format won't
          // have them at all.
          if ("tackles" in stats) {
            const expected = num(stats, "soloTackles") + num(stats, "assistTackles");
            if (num(stats, "tackles") !== expected) {
              errors.push({
                code: "TACKLES_MISMATCH",
                message: `${label}.${slot}.stats.tackles (${num(stats, "tackles")}) != soloTackles+assistTackles (${expected}).`,
                path: `${statsPath}.tackles`,
              });
            }
          }
          if ("defTD" in stats) {
            const expected = num(stats, "intTD") + num(stats, "fumbleTD");
            if (num(stats, "defTD") !== expected) {
              errors.push({
                code: "DEFTD_MISMATCH",
                message: `${label}.${slot}.stats.defTD (${num(stats, "defTD")}) != intTD+fumbleTD (${expected}).`,
                path: `${statsPath}.defTD`,
              });
            }
          }
        }
        if (slot === "K") {
          zeroImpliesZero("fgMade", "long");
        }
      });
    });
  };

  // --- Consistency warnings: can legitimately fail (special teams
  // plays, laterals), so these never block a save, only need
  // acknowledgement. ---
  const validateWarnings = (home, away, round, homeScore, awayScore, warnings) => {
    [{ s: home, o: away, label: "home" }, { s: away, o: home, label: "away" }].forEach(({ s, o, label }) => {
      const sFumblesLost = sumAcross(s, ["QB"].concat(RECEIVER_SLOTS), "rushFumLost") + sumAcross(s, RECEIVER_SLOTS, "recFumLost");
      const oRecoveries = sumAcross(o, DEFENSE_SLOTS, "fumbleRecoveries");
      if (sFumblesLost !== oRecoveries) {
        warnings.push({
          code: "FUMBLE_RECOVERY_MISMATCH",
          message: `${label}'s fumbles lost (${sFumblesLost}) don't match the opponent's fumble recoveries (${oRecoveries}).`,
          path: `boxScore.${label}`,
        });
      }
      const oForced = sumAcross(o, DEFENSE_SLOTS, "forcedFumbles");
      const sFumbles = sumAcross(s, ["QB"].concat(RECEIVER_SLOTS), "rushFum") + sumAcross(s, RECEIVER_SLOTS, "recFum");
      if (oForced > sFumbles) {
        warnings.push({
          code: "FORCED_FUMBLES_EXCEED_FUMBLES",
          message: `Opponent's forced fumbles (${oForced}) exceed ${label}'s total fumbles (${sFumbles}).`,
          path: `boxScore.${label}`,
        });
      }
    });

    [home, away].forEach((side, sideIndex) => {
      const label = sideIndex === 0 ? "home" : "away";
      SLOTS.forEach((slot) => {
        const entry = side[slot];
        if (!entry) return;
        const stats = entry.stats || {};
        [["passLong", "passYds"], ["rushLong", "rushYds"], ["recLong", "recYds"], ["intLong", "intYds"]].forEach(([longKey, totalKey]) => {
          if (!(longKey in stats) || !(totalKey in stats)) return;
          const total = num(stats, totalKey);
          if (total > 0 && num(stats, longKey) > total) {
            warnings.push({
              code: "LONG_EXCEEDS_TOTAL",
              message: `${label}.${slot}.stats.${longKey} (${num(stats, longKey)}) exceeds ${totalKey} (${total}).`,
              path: `boxScore.${label}.${slot}.stats.${longKey}`,
            });
          }
        });
        if (DEFENSE_SLOTS.indexOf(slot) !== -1 && num(stats, "sacks") > 0 && num(stats, "sackYds") === 0) {
          warnings.push({
            code: "SACK_WITHOUT_YARDAGE",
            message: `${label}.${slot} has sacks but no sackYds.`,
            path: `boxScore.${label}.${slot}.stats.sackYds`,
          });
        }
      });
    });

    const totalSafeties = sumAcross(home, DEFENSE_SLOTS, "safeties") + sumAcross(away, DEFENSE_SLOTS, "safeties");
    if (totalSafeties > 1) {
      warnings.push({ code: "MULTIPLE_SAFETIES", message: `This game has ${totalSafeties} safeties - unusual, but not impossible.`, path: "boxScore" });
    }

    if (round === "regular" && homeScore === awayScore) {
      warnings.push({ code: "REGULAR_SEASON_TIE", message: "This is a regular-season game ending in a tie.", path: "homeScore" });
    }
  };

  // input: { homeScore, awayScore, round, boxScore: {home, away}, roster: {home, away} }
  // roster sides are optional (slot -> pokemonName) - name-matching is
  // skipped for whichever side doesn't have one, rather than erroring,
  // since not every caller necessarily has a snapshot to check against.
  const validateBoxScore = (input) => {
    const errors = [];
    const warnings = [];
    const boxScore = input.boxScore || {};
    const roster = input.roster || {};

    const homeBySlot = validateStructure(boxScore.home, "home", errors);
    const awayBySlot = validateStructure(boxScore.away, "away", errors);
    if (homeBySlot) validateNames(homeBySlot, "home", roster.home, errors);
    if (awayBySlot) validateNames(awayBySlot, "away", roster.away, errors);

    if (homeBySlot && awayBySlot && errors.length === 0) {
      validateReconciliation(homeBySlot, awayBySlot, input.homeScore, input.awayScore, errors);
    }
    if (homeBySlot && awayBySlot) {
      validateWarnings(homeBySlot, awayBySlot, input.round, input.homeScore, input.awayScore, warnings);
    }

    return { errors, warnings };
  };

  return { validateBoxScore, normalizeName };
});
