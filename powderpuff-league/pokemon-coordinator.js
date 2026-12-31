// Offense/Defense Coordinator (My Team). A sandbox: swaps here only touch
// a local draft of your own slots, never Firestore, until "Save to
// Roster" runs the same kind of per-key transactional merge the plain My
// Team roster editor uses. The two halves are pinned to their own shape
// (offense bottom, defense top) regardless of mode - only which team's
// roster fills a half, and whether it's editable, changes. Whichever half
// isn't yours is always the opponent's real, live roster - read-only, no
// local draft on their side at all.
(function () {
  const config = window.siteConfig || {};
  const statusEl = document.getElementById("coord-status");
  const cardEl = document.getElementById("coord-card");
  const tabOffenseEl = document.getElementById("coord-tab-offense");
  const tabDefenseEl = document.getElementById("coord-tab-defense");
  const matchupLabelEl = document.getElementById("coord-matchup-label");
  const opponentSelectEl = document.getElementById("coord-opponent-select");
  const fieldDefenseEl = document.getElementById("coord-field-defense");
  const fieldOffenseEl = document.getElementById("coord-field-offense");
  const poolEl = document.getElementById("coord-pool");
  const saveBtnEl = document.getElementById("coord-save-btn");
  const resetBtnEl = document.getElementById("coord-reset-btn");
  const actionsStatusEl = document.getElementById("coord-actions-status");
  const lineupFormEl = document.getElementById("coord-lineup-form");
  const lineupNameEl = document.getElementById("coord-lineup-name");
  const lineupSaveBtnEl = document.getElementById("coord-lineup-save-btn");
  const lineupsStatusEl = document.getElementById("coord-lineups-status");
  const lineupsListEl = document.getElementById("coord-lineups-list");
  const detailModalEl = document.getElementById("coord-detail-modal");
  const detailCloseBtnEl = document.getElementById("coord-detail-close-btn");
  const detailSpriteEl = document.getElementById("coord-detail-sprite");
  const detailNameEl = document.getElementById("coord-detail-name");
  const detailTypesEl = document.getElementById("coord-detail-types");
  const detailDimsEl = document.getElementById("coord-detail-dims");

  if (!cardEl) return;

  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const smallSpriteUrl = (pokemonId) =>
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemonId}.png`;
  const largeSpriteUrl = (pokemonId) =>
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemonId}.png`;

  // --- PokeAPI detail caching, duplicated from pokemon-myteam.js by this
  // repo's one-file-per-page convention. Same cache keys/TTLs. ---

  const readCache = (key, ttlMs) => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.fetchedAt > ttlMs) return null;
      return parsed.data;
    } catch (error) {
      return null;
    }
  };

  const writeCache = (key, data) => {
    try {
      localStorage.setItem(key, JSON.stringify({ fetchedAt: Date.now(), data }));
    } catch (error) {
      // Non-fatal.
    }
  };

  const detailTtl = config.pokemonDetailCacheTtlMs || 90 * 24 * 60 * 60 * 1000;
  const apiBase = config.pokeApiBaseUrl || "https://pokeapi.co/api/v2";

  const fetchDetail = async (id) => {
    const cacheKey = `pokedex:detail:${id}:v2`;
    const cached = readCache(cacheKey, detailTtl);
    if (cached) return cached;
    const response = await fetch(`${apiBase}/pokemon/${id}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Unable to load Pokémon #${id} (${response.status})`);
    const payload = await response.json();
    const detail = {
      id,
      name: payload.name,
      sprite: payload.sprites?.front_default || "",
      types: (payload.types || []).map((t) => t.type.name),
      heightM: payload.height / 10,
      weightKg: payload.weight / 10,
    };
    writeCache(cacheKey, detail);
    return detail;
  };

  const formatImperial = (heightM, weightKg) => {
    const totalInches = Math.round(heightM * 39.3701);
    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;
    const lbs = (weightKg * 2.20462).toFixed(1);
    return `${feet}'${inches}" · ${lbs} lbs`;
  };

  const typeBadgesHtml = (types) =>
    (types || []).map((type) => `<span class="type-badge type-badge--${escapeHtml(type)}">${escapeHtml(type)}</span>`).join("");

  // Mirrors the hex values in .type-badge--* (pokemon.css) exactly, so a
  // box's border reads as the same color as that type's badge everywhere
  // else on the site.
  const typeColorHex = {
    normal: "#8f96a3",
    fire: "#d1591f",
    water: "#2f6fed",
    electric: "#ffcb05",
    grass: "#3f8f4f",
    ice: "#5fb8c9",
    fighting: "#a3272a",
    poison: "#7a3e9e",
    ground: "#b7914a",
    flying: "#7c93d6",
    psychic: "#c0477a",
    bug: "#7c9420",
    rock: "#93873a",
    ghost: "#5a4a80",
    dragon: "#4b3fc9",
    dark: "#4a4440",
    steel: "#a8b4c2",
    fairy: "#c56f98",
  };

  const NEUTRAL_COLOR = "#3a3f46";

  // A box's border is split diagonally by its own mitered corners - the
  // top/left edges carry the first type's color, bottom/right carry the
  // second (or the same color twice for a single type), so the two meet
  // at a natural 45deg diagonal at the top-right and bottom-left corners.
  const colorsForTypes = (types) => {
    const a = (types && typeColorHex[types[0]]) || NEUTRAL_COLOR;
    const b = (types && typeColorHex[types[1]]) || a;
    return { a, b };
  };

  // --- Position groups/formation coordinates ---

  const positionGroups = config.positionGroups || {};
  const offensePositions = [...(positionGroups.offense || [])];
  const defensePositions = [...(positionGroups.defense || [])];
  const allPositions = config.pokemonPositions || [];
  const fieldFormations = config.fieldFormations || { offense: {}, defense: {} };
  const legendaryIds = new Set(config.legendaryPokemonIds || []);
  // Matches pokemon.css's own mobile breakpoint for this page.
  const mobileQuery = window.matchMedia("(max-width: 640px)");
  const offenseCoords = () =>
    mobileQuery.matches && fieldFormations.offenseMobile ? fieldFormations.offenseMobile : fieldFormations.offense;
  const defenseCoords = () =>
    mobileQuery.matches && fieldFormations.defenseMobile ? fieldFormations.defenseMobile : fieldFormations.defense;

  const shortLabel = (position) => position;

  if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") {
    statusEl.className = "status error";
    statusEl.textContent = "The Powderpuff League isn't set up yet.";
    return;
  }

  if (!firebase.apps.length) firebase.initializeApp(config.firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();

  let currentUser = null;
  let teamsByUid = new Map();
  let matchups = [];
  let leagueSettings = null;

  // Same roster rules as My Team: the admin's picks switch, the admin's
  // roster-lock switch (game day, or whenever they toggle it on), and
  // only playable Pokemon (a swap can't add a new Pokemon, but one the
  // admin has since made unplayable can't be moved around).
  const isRosterLocked = () => Boolean(leagueSettings && leagueSettings.rostersLocked);
  const rosterLockReason = () => {
    if (!(leagueSettings && leagueSettings.rosterPicksOpen)) return "Roster picks aren't open right now, so changes can't be saved.";
    if (isRosterLocked()) return "Rosters are locked right now - you can test changes here, but save them once the admin unlocks.";
    return null;
  };
  const isPlayable = (pokemonId) => {
    const overrides = (leagueSettings && leagueSettings.playable) || {};
    const override = overrides[String(pokemonId)];
    return typeof override === "boolean" ? override : !legendaryIds.has(pokemonId);
  };
  let mode = "offense"; // "offense" | "defense"
  // Which team the "Coordinator vs." dropdown compares against. null means
  // "follow the default" - your next scheduled opponent - so when the week
  // rolls over the page moves on to the new opponent by itself. Only an
  // explicit pick of some other team pins it.
  let chosenOpponentUid = null;
  let defaultOpponentUid = null;
  let opponentOptionsKey = "";

  // Saved Lineups: named snapshots of where each Pokémon sits, kept in
  // savedLineups/{uid} (private to you - see firestore.rules). The
  // Challenges page reads the same doc to prefill a challenge lineup.
  const MAX_SAVED_LINEUPS = 20;
  const MAX_LINEUP_NAME = 40;
  let savedLineups = []; // [{ id, name, slots, savedAt }], sorted by name

  // draftSlots is the sandbox's working copy of the whole slots map (all
  // 26 positions) - a cross-unit swap (e.g. testing a defender at WR)
  // touches keys outside the unit currently on screen, so one shared
  // draft covers everything rather than one per mode. baselineSlots is
  // what it was last synced from (page load, or right after a save) -
  // that's what Reset reverts to and what Save diffs against.
  let draftSlots = null;
  let baselineSlots = null;
  let selected = null; // { position } or null

  const cloneSlots = (slots) => JSON.parse(JSON.stringify(slots || {}));

  // Compare slots by content, not by JSON text: Firestore does not promise
  // the same key order for a map field on every read (the live listener vs
  // the transaction read in Save can disagree), so a plain JSON.stringify
  // compare flagged identical slots as different and Save always refused.
  const canonical = (v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.keys(v).sort().reduce((o, k) => ((o[k] = canonical(v[k])), o), {})
      : Array.isArray(v)
        ? v.map(canonical)
        : v;
  const sameSlot = (a, b) => JSON.stringify(canonical(a || null)) === JSON.stringify(canonical(b || null));

  const isDirty = () => {
    if (!draftSlots || !baselineSlots) return false;
    return allPositions.some((p) => !sameSlot(draftSlots[p], baselineSlots[p]));
  };

  const teamLabel = (team) => (team && team.teamName) || "Unnamed Team";

  // Rebuilt only when the team list (or the week's opponent) actually
  // changes - a live snapshot re-rendering the page would otherwise
  // replace the options and snap shut a dropdown someone has open.
  const renderOpponentOptions = (otherTeams, weekOpponentUid, matchup, opponentUid) => {
    const ordered = [
      ...otherTeams.filter(([uid]) => uid === weekOpponentUid),
      ...otherTeams.filter(([uid]) => uid !== weekOpponentUid),
    ];
    const options = ordered.map(([uid, team]) => ({
      uid,
      label: uid === weekOpponentUid && matchup ? `${teamLabel(team)} (Week ${matchup.week} opponent)` : teamLabel(team),
    }));
    const key = JSON.stringify(options);
    if (key !== opponentOptionsKey) {
      opponentOptionsKey = key;
      opponentSelectEl.innerHTML = options
        .map((o) => `<option value="${escapeHtml(o.uid)}">${escapeHtml(o.label)}</option>`)
        .join("");
    }
    opponentSelectEl.value = opponentUid;
  };

  const findOpponentMatchup = () => {
    if (!currentUser) return null;
    return (
      matchups
        .filter((m) => m.status === "scheduled" && (m.homeUid === currentUser.uid || m.awayUid === currentUser.uid) && m.date)
        .sort((a, b) => a.date.toMillis() - b.date.toMillis())[0] || null
    );
  };

  // --- Detail popup (read-only, for the opponent's static side) ---

  const closeDetail = () => {
    detailModalEl.hidden = true;
  };
  detailCloseBtnEl.addEventListener("click", closeDetail);

  const openDetail = async (pokemonId, pokemonName) => {
    detailNameEl.textContent = pokemonName;
    detailSpriteEl.src = largeSpriteUrl(pokemonId);
    detailSpriteEl.alt = pokemonName;
    detailTypesEl.innerHTML = "";
    detailDimsEl.textContent = "Loading…";
    detailModalEl.hidden = false;
    try {
      const detail = await fetchDetail(pokemonId);
      detailTypesEl.innerHTML = typeBadgesHtml(detail.types);
      detailDimsEl.textContent = formatImperial(detail.heightM, detail.weightKg);
    } catch (error) {
      detailDimsEl.textContent = "Unable to load details.";
    }
  };

  // --- Rendering ---

  const boxHtml = (position, pick, { editable, coords, mirrored }) => {
    const empty = !pick;
    const classes = ["coord-box"];
    if (empty) classes.push("coord-box--empty");
    if (!editable) classes.push("coord-box--readonly");
    if (selected && selected.position === position) classes.push("coord-box--selected");
    // coords.y is 0 at that unit's own line of scrimmage, increasing into
    // their own territory. The opponent's half sits on top, so their y=0
    // needs to land at the BOTTOM of their container (right against the
    // shared divider) rather than the top - mirrored flips that axis.
    const top = mirrored ? 100 - coords.y : coords.y;
    const style = `left:${coords.x}%; top:${top}%;`;
    if (empty) {
      return `<div class="${classes.join(" ")}" style="${style}" data-position="${escapeHtml(position)}">
                <span class="coord-box-position">${escapeHtml(shortLabel(position))}</span>
                <span class="coord-box-empty-label">—</span>
              </div>`;
    }
    // On your own (editable) side, clicking the box itself still
    // selects/swaps - the position label is a separate, already-outside-
    // the-sprite element, so on your side only it doubles as the "view
    // details" trigger instead, the same info the opponent's read-only
    // side shows on a click anywhere on the box.
    const labelClass = editable ? "coord-box-position coord-box-position--info" : "coord-box-position";
    const labelAttrs = editable ? ` data-poke-id="${pick.pokemonId}" data-poke-name="${escapeHtml(pick.pokemonName)}"` : "";
    return `<div class="${classes.join(" ")}" style="${style}" data-position="${escapeHtml(position)}" data-poke-id="${pick.pokemonId}" data-poke-name="${escapeHtml(pick.pokemonName)}">
              <span class="${labelClass}"${labelAttrs}>${escapeHtml(shortLabel(position))} ${editable ? `<span class="coord-info-icon">ⓘ</span>` : ""}</span>
              <img class="coord-box-sprite" src="${smallSpriteUrl(pick.pokemonId)}" alt="${escapeHtml(pick.pokemonName)}" loading="lazy" />
            </div>`;
  };

  const setBoxColors = (el, colors) => {
    el.style.setProperty("--coord-color-a", colors.a);
    el.style.setProperty("--coord-color-b", colors.b);
  };

  const applyBoxBorders = (containerEl) => {
    // Scoped to the box/pool-item itself, not the bare attribute - the
    // info-trigger label inside an editable box also carries
    // data-poke-id (so its own click handler can read it), and this
    // isn't meant to touch that.
    containerEl.querySelectorAll(".coord-box[data-poke-id], .coord-pool-item[data-poke-id]").forEach((el) => {
      setBoxColors(el, { a: NEUTRAL_COLOR, b: NEUTRAL_COLOR });
      fetchDetail(Number(el.dataset.pokeId))
        .then((detail) => setBoxColors(el, colorsForTypes(detail.types)))
        .catch(() => {});
    });
  };

  const poolItemHtml = (position, pick) => {
    const classes = ["coord-pool-item"];
    if (selected && selected.position === position) classes.push("coord-pool-item--selected");
    if (!pick) {
      classes.push("coord-pool-item--empty");
      return `<div class="${classes.join(" ")}" data-position="${escapeHtml(position)}">
                <span>${escapeHtml(shortLabel(position))}</span>
                <span style="font-size:0.6rem; color:var(--muted);">— empty —</span>
              </div>`;
    }
    // Every pool item is your own roster (the opponent's side never
    // shows here), so its label always doubles as the "view details"
    // trigger, same as an editable field box above.
    return `<div class="${classes.join(" ")}" data-position="${escapeHtml(position)}" data-poke-id="${pick.pokemonId}" data-poke-name="${escapeHtml(pick.pokemonName)}">
              <span class="coord-pool-item-label coord-pool-item-label--info" data-poke-id="${pick.pokemonId}" data-poke-name="${escapeHtml(pick.pokemonName)}">${escapeHtml(shortLabel(position))} <span class="coord-info-icon">ⓘ</span></span>
              <img src="${smallSpriteUrl(pick.pokemonId)}" alt="${escapeHtml(pick.pokemonName)}" loading="lazy" />
            </div>`;
  };

  const render = () => {
    if (!currentUser || !draftSlots) return;

    const matchup = findOpponentMatchup();
    const weekOpponentUid = matchup ? (matchup.homeUid === currentUser.uid ? matchup.awayUid : matchup.homeUid) : null;
    // Hidden teams (admin-only toggle, Rosters page) stay out of the
    // dropdown - unless one is somehow this week's actual opponent.
    const otherTeams = [...teamsByUid.entries()]
      .filter(([uid, team]) => uid !== currentUser.uid && (!team.hidden || uid === weekOpponentUid))
      .sort(([, a], [, b]) => teamLabel(a).localeCompare(teamLabel(b)));

    if (!otherTeams.length) {
      cardEl.hidden = true;
      statusEl.hidden = false;
      statusEl.className = "status";
      statusEl.textContent = "No other teams in the league yet - the Coordinator needs an opponent to compare against.";
      return;
    }

    // Default to this week's opponent; with no game scheduled (or their
    // team gone) fall back to the first team alphabetically so the page
    // still works as a scouting tool.
    defaultOpponentUid = weekOpponentUid && teamsByUid.has(weekOpponentUid) ? weekOpponentUid : otherTeams[0][0];
    if (chosenOpponentUid && !otherTeams.some(([uid]) => uid === chosenOpponentUid)) {
      chosenOpponentUid = null;
    }
    const opponentUid = chosenOpponentUid || defaultOpponentUid;
    const opponent = teamsByUid.get(opponentUid);
    const opponentSlots = (opponent && opponent.slots) || {};

    statusEl.hidden = true;
    cardEl.hidden = false;

    renderOpponentOptions(otherTeams, weekOpponentUid, matchup, opponentUid);

    // Always names this week's real opponent, even while scouting someone
    // else from the dropdown.
    const weekOpponent = weekOpponentUid ? teamsByUid.get(weekOpponentUid) : null;
    let matchupText = matchup
      ? `Week ${matchup.week} vs. ${weekOpponent ? teamLabel(weekOpponent) : "Unknown team"}`
      : "No upcoming matchup scheduled yet.";
    if (opponentUid !== weekOpponentUid) matchupText += ` · Now viewing ${teamLabel(opponent)}`;
    matchupLabelEl.textContent = matchupText;

    tabOffenseEl.classList.toggle("coord-mode-tab--active", mode === "offense");
    tabDefenseEl.classList.toggle("coord-mode-tab--active", mode === "defense");

    // The two halves are pinned to their own shape and screen position -
    // the offense formation always sits at the bottom, the defense
    // formation always at the top - so switching tabs never rearranges
    // the diagram itself. Only which team's roster fills each half, and
    // which one you can edit, changes. Realistic facing still holds:
    // Offensive Coordinator makes the bottom (offense) yours and the top
    // (defense) your opponent's; Defensive Coordinator flips that.
    const myPositions = mode === "offense" ? offensePositions : defensePositions;
    const offenseSlots = mode === "offense" ? draftSlots : opponentSlots;
    const defenseSlots = mode === "offense" ? opponentSlots : draftSlots;
    const offenseEditable = mode === "offense";
    const defenseEditable = mode === "defense";

    const renderHalf = (containerEl, positions, slotsSource, coordsMap, editable, mirrored) => {
      containerEl.innerHTML = positions
        .map((position) => boxHtml(position, slotsSource[position], { editable, coords: coordsMap[position], mirrored }))
        .join("");
      containerEl.querySelectorAll(".coord-box").forEach((el) => {
        if (editable) {
          el.addEventListener("click", () => handleSlotClick(el.dataset.position));
          // The label's own click is the "view details" trigger on your
          // side - stopPropagation keeps it from also firing the box's
          // select/swap click above.
          const infoLabel = el.querySelector(".coord-box-position--info");
          if (infoLabel) {
            infoLabel.addEventListener("click", (event) => {
              event.stopPropagation();
              openDetail(Number(infoLabel.dataset.pokeId), infoLabel.dataset.pokeName);
            });
          }
        } else if (el.dataset.pokeId) {
          el.addEventListener("click", () => openDetail(Number(el.dataset.pokeId), el.dataset.pokeName));
        }
      });
      applyBoxBorders(containerEl);
    };

    renderHalf(fieldDefenseEl, defensePositions, defenseSlots, defenseCoords(), defenseEditable, true);
    renderHalf(fieldOffenseEl, offensePositions, offenseSlots, offenseCoords(), offenseEditable, false);

    const poolPositions = allPositions.filter((p) => !myPositions.includes(p));
    poolEl.innerHTML = poolPositions.map((position) => poolItemHtml(position, draftSlots[position])).join("");
    poolEl.querySelectorAll(".coord-pool-item").forEach((el) => {
      el.addEventListener("click", () => handleSlotClick(el.dataset.position));
      const infoLabel = el.querySelector(".coord-pool-item-label--info");
      if (infoLabel) {
        infoLabel.addEventListener("click", (event) => {
          event.stopPropagation();
          openDetail(Number(infoLabel.dataset.pokeId), infoLabel.dataset.pokeName);
        });
      }
    });
    applyBoxBorders(poolEl);

    renderLineups();

    const dirty = isDirty();
    const lockReason = rosterLockReason();
    saveBtnEl.disabled = !dirty || Boolean(lockReason);
    resetBtnEl.disabled = !dirty;
    actionsStatusEl.textContent = dirty
      ? lockReason || "Unsaved test changes - not yet on your real roster."
      : "";
  };

  const handleSlotClick = (position) => {
    const pick = draftSlots[position];
    if (selected === null) {
      if (!pick) return;
      selected = { position };
      render();
      return;
    }
    if (selected.position === position) {
      selected = null;
      render();
      return;
    }
    const fromPosition = selected.position;
    selected = null;
    const fromValue = draftSlots[fromPosition] || null;
    const toValue = draftSlots[position] || null;
    draftSlots[fromPosition] = toValue;
    draftSlots[position] = fromValue;
    render();
  };

  // Re-pick desktop vs. mobile offense coordinates on rotation/resize
  // across the breakpoint (e.g. turning a phone sideways).
  mobileQuery.addEventListener("change", () => render());

  tabOffenseEl.addEventListener("click", () => {
    if (mode === "offense") return;
    mode = "offense";
    selected = null;
    render();
  });
  tabDefenseEl.addEventListener("click", () => {
    if (mode === "defense") return;
    mode = "defense";
    selected = null;
    render();
  });

  opponentSelectEl.addEventListener("change", () => {
    const uid = opponentSelectEl.value;
    chosenOpponentUid = uid && uid !== defaultOpponentUid ? uid : null;
    render();
  });

  // --- Saved Lineups ---

  // Lays a saved lineup over the roster you have right now: every Pokémon
  // still on it goes back to the slot it was saved in, ones you've lost
  // since leave that slot open, and ones you've picked up since fill the
  // open slots (bench first). The current slot objects are reused as-is,
  // so flags like "traded" ride along with their Pokémon.
  const applySavedLineup = (lineup, currentSlots) => {
    const roster = new Map();
    allPositions.forEach((p) => {
      const pick = currentSlots[p];
      if (pick && pick.pokemonId && !roster.has(Number(pick.pokemonId))) roster.set(Number(pick.pokemonId), pick);
    });
    const next = {};
    const placed = new Set();
    let missing = 0;
    allPositions.forEach((p) => {
      const saved = lineup.slots && lineup.slots[p];
      if (!saved || !saved.pokemonId) return;
      const id = Number(saved.pokemonId);
      if (!roster.has(id)) {
        missing += 1;
      } else if (!placed.has(id)) {
        next[p] = cloneSlots(roster.get(id));
        placed.add(id);
      }
    });
    const leftovers = [...roster.entries()].filter(([id]) => !placed.has(id)).map(([, pick]) => pick);
    const open = allPositions.filter((p) => !next[p]);
    const openOrdered = [...open.filter((p) => p.startsWith("BENCH")), ...open.filter((p) => !p.startsWith("BENCH"))];
    leftovers.forEach((pick, i) => {
      if (openOrdered[i]) next[openOrdered[i]] = cloneSlots(pick);
    });
    allPositions.forEach((p) => {
      if (!next[p]) next[p] = null;
    });
    return { slots: next, missing, added: leftovers.length };
  };

  const formatSavedAt = (ts) => {
    const ms = ts && ts.toMillis ? ts.toMillis() : 0;
    return ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "just now";
  };

  const setLineupsStatus = (text, isError) => {
    lineupsStatusEl.textContent = text || "";
    lineupsStatusEl.classList.toggle("coord-lineups-status--error", Boolean(isError));
  };

  const renderLineups = () => {
    if (!lineupsListEl) return;
    lineupSaveBtnEl.disabled = !draftSlots;
    if (!savedLineups.length) {
      lineupsListEl.innerHTML = `<li class="coord-lineups-empty">No saved lineups yet.</li>`;
      return;
    }
    lineupsListEl.innerHTML = savedLineups
      .map((l) => {
        const count = Object.keys(l.slots || {}).length;
        return `<li class="coord-lineup-item">
                  <div class="coord-lineup-info">
                    <span class="coord-lineup-name">${escapeHtml(l.name)}</span>
                    <span class="coord-lineup-meta">${count} Pokémon · saved ${escapeHtml(formatSavedAt(l.savedAt))}</span>
                  </div>
                  <div class="coord-lineup-buttons">
                    <button type="button" class="btn" data-lineup-load="${escapeHtml(l.id)}">Load</button>
                    <button type="button" class="btn btn-secondary" data-lineup-delete="${escapeHtml(l.id)}">Delete</button>
                  </div>
                </li>`;
      })
      .join("");
    lineupsListEl.querySelectorAll("[data-lineup-load]").forEach((btn) =>
      btn.addEventListener("click", () => loadLineup(btn.dataset.lineupLoad))
    );
    lineupsListEl.querySelectorAll("[data-lineup-delete]").forEach((btn) =>
      btn.addEventListener("click", () => deleteLineup(btn.dataset.lineupDelete))
    );
  };

  const lineupsDocRef = () => db.collection("savedLineups").doc(currentUser.uid);

  const loadLineup = (id) => {
    const lineup = savedLineups.find((l) => l.id === id);
    if (!lineup || !draftSlots) return;
    if (isDirty() && !window.confirm(`Load "${lineup.name}"? Your unsaved test changes will be replaced.`)) return;
    const { slots, missing, added } = applySavedLineup(lineup, draftSlots);
    draftSlots = slots;
    selected = null;
    render();
    const notes = [];
    if (missing) notes.push(`${missing} Pokémon no longer on your roster left open`);
    if (added) notes.push(`${added} newer Pokémon placed in open slots`);
    setLineupsStatus(
      `Loaded "${lineup.name}"${notes.length ? ` (${notes.join("; ")})` : ""}. Hit Save to Roster to make it your real roster.`
    );
  };

  const deleteLineup = async (id) => {
    const lineup = savedLineups.find((l) => l.id === id);
    if (!lineup || !window.confirm(`Delete the saved lineup "${lineup.name}"?`)) return;
    try {
      await lineupsDocRef().update({
        [`lineups.${id}`]: firebase.firestore.FieldValue.delete(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      setLineupsStatus(`Deleted "${lineup.name}".`);
    } catch (error) {
      setLineupsStatus(`Unable to delete: ${error.message}`, true);
    }
  };

  lineupFormEl.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser || !draftSlots) return;
    const name = lineupNameEl.value.trim().slice(0, MAX_LINEUP_NAME);
    if (!name) {
      setLineupsStatus("Give the lineup a name first.", true);
      return;
    }
    const existing = savedLineups.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (existing && !window.confirm(`Replace your saved lineup "${existing.name}" with what's on screen now?`)) return;
    if (!existing && savedLineups.length >= MAX_SAVED_LINEUPS) {
      setLineupsStatus(`You can keep up to ${MAX_SAVED_LINEUPS} saved lineups - delete one first.`, true);
      return;
    }
    // Only where each Pokémon sits - the roster itself always comes from
    // your real team when a lineup is loaded.
    const slots = {};
    allPositions.forEach((p) => {
      const pick = draftSlots[p];
      if (pick && pick.pokemonId) slots[p] = { pokemonId: Number(pick.pokemonId), pokemonName: pick.pokemonName || "" };
    });
    if (!Object.keys(slots).length) {
      setLineupsStatus("Your roster is empty - nothing to save yet.", true);
      return;
    }
    const id = existing ? existing.id : db.collection("savedLineups").doc().id;
    lineupSaveBtnEl.disabled = true;
    try {
      // mergeFields replaces this one lineup wholesale (a plain merge
      // would deep-merge its slots map and keep stale positions) and
      // leaves every other saved lineup alone.
      await lineupsDocRef().set(
        {
          lineups: { [id]: { name, slots, savedAt: firebase.firestore.FieldValue.serverTimestamp() } },
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { mergeFields: [`lineups.${id}`, "updatedAt"] }
      );
      lineupNameEl.value = "";
      setLineupsStatus(existing ? `Updated "${name}".` : `Saved "${name}".`);
    } catch (error) {
      setLineupsStatus(`Unable to save lineup: ${error.message}`, true);
    } finally {
      lineupSaveBtnEl.disabled = !draftSlots;
    }
  });

  resetBtnEl.addEventListener("click", () => {
    draftSlots = cloneSlots(baselineSlots);
    selected = null;
    render();
  });

  saveBtnEl.addEventListener("click", async () => {
    if (!currentUser || !draftSlots || !baselineSlots) return;
    const changedPositions = allPositions.filter(
      (p) => !sameSlot(draftSlots[p], baselineSlots[p])
    );
    if (!changedPositions.length) return;
    const lockReason = rosterLockReason();
    if (lockReason) {
      actionsStatusEl.textContent = lockReason;
      return;
    }
    const unplayable = changedPositions.map((p) => draftSlots[p]).find((pick) => pick && !isPlayable(pick.pokemonId));
    if (unplayable) {
      actionsStatusEl.textContent = `${unplayable.pokemonName} isn't playable in this league - swap it out on My Team first.`;
      return;
    }
    saveBtnEl.disabled = true;
    actionsStatusEl.textContent = "Saving…";
    try {
      const teamRef = db.collection("teams").doc(currentUser.uid);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(teamRef);
        if (!snap.exists) throw new Error("Team not found.");
        // baselineSlots can go stale while this tab sits open (another
        // tab/device, a trade, free agency, a draft pick) - the sandbox
        // deliberately doesn't auto-resync (see the subscribe() comment
        // below), so check here instead of trusting it: if Firestore's
        // current value at any position we're about to write no longer
        // matches what we diffed against, writing draftSlots[p] anyway
        // would stomp whatever changed it, which is exactly how the same
        // Pokemon ends up written into two slots at once.
        const freshSlots = snap.data().slots || {};
        const stale = changedPositions.find(
          (p) => !sameSlot(freshSlots[p], baselineSlots[p])
        );
        if (stale) {
          throw new Error(
            `Your roster changed elsewhere since this page loaded (${shortLabel(stale)}) - reload the Coordinator page and redo your changes.`
          );
        }
        const updates = {};
        changedPositions.forEach((p) => {
          updates[`slots.${p}`] = draftSlots[p] || null;
        });
        tx.update(teamRef, updates);
      });
      baselineSlots = cloneSlots(draftSlots);
      actionsStatusEl.textContent = "Saved to your real roster.";
      render();
    } catch (error) {
      actionsStatusEl.textContent = `Unable to save: ${error.message}`;
      saveBtnEl.disabled = false;
    }
  });

  // --- Live data ---

  let unsubscribeTeams = null;
  let unsubscribeMatchups = null;
  let unsubscribeLineups = null;
  let unsubscribeSettings = null;

  const subscribe = () => {
    if (unsubscribeLineups) unsubscribeLineups();
    unsubscribeLineups = null;
    savedLineups = [];
    setLineupsStatus("");
    [unsubscribeTeams, unsubscribeMatchups, unsubscribeSettings].forEach((u) => u && u());
    unsubscribeTeams = unsubscribeMatchups = unsubscribeSettings = null;
    draftSlots = null;
    baselineSlots = null;
    selected = null;

    if (!currentUser) {
      statusEl.hidden = false;
      statusEl.className = "status";
      statusEl.innerHTML = `Sign in on the <a href="pokemon-league.html">League Home</a> page to use the Coordinator.`;
      cardEl.hidden = true;
      return;
    }

    statusEl.hidden = false;
    statusEl.textContent = "Loading…";

    unsubscribeTeams = db.collection("teams").onSnapshot(
      (snapshot) => {
        if (window.leagueNotLoaded?.(snapshot)) return;
        teamsByUid = new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
        const myTeam = teamsByUid.get(currentUser.uid);
        if (!myTeam) {
          statusEl.hidden = false;
          statusEl.className = "status";
          statusEl.innerHTML = `You haven't joined the league yet - head to <a href="pokemon-league.html">League Home</a> to sign up.`;
          cardEl.hidden = true;
          return;
        }
        // Only adopt the live roster as the sandbox's baseline on first
        // load - once you're mid-test, further remote changes (an admin
        // injury flag, a trade) shouldn't silently overwrite what you're
        // trying out. Reset or reloading the page re-syncs.
        if (!baselineSlots) {
          baselineSlots = cloneSlots(myTeam.slots || {});
          draftSlots = cloneSlots(myTeam.slots || {});
        }
        render();
      },
      (error) => {
        statusEl.hidden = false;
        statusEl.className = "status error";
        statusEl.textContent = `Unable to load your team: ${error.message}`;
      }
    );

    unsubscribeSettings = db
      .collection("leagueSettings")
      .doc("current")
      .onSnapshot((doc) => {
        leagueSettings = doc.exists ? doc.data() : null;
        render();
      }, (error) => window.leagueLoadError?.(error));

    unsubscribeLineups = lineupsDocRef().onSnapshot(
      (doc) => {
        const lineups = (doc.exists && doc.data().lineups) || {};
        savedLineups = Object.entries(lineups)
          .filter(([, l]) => l && l.name)
          .map(([id, l]) => ({ id, ...l }))
          .sort((a, b) => a.name.localeCompare(b.name));
        renderLineups();
      },
      (error) => setLineupsStatus(`Unable to load saved lineups: ${error.message}`, true)
    );

    unsubscribeMatchups = db.collection("matchups").onSnapshot(
      (snapshot) => {
        // Exhibitions (Thanksgiving specials) are just for fun - never a
        // team's next game or a training cutoff here.
        matchups = snapshot.docs
          .map((doc) => ({ id: doc.id, ...doc.data() }))
          .filter((m) => m.round !== "exhibition" && m.special !== "thanksgiving");
        render();
      },
      (error) => window.leagueLoadError?.(error)
    );
  };

  auth.onAuthStateChanged((user) => {
    currentUser = user;
    subscribe();
  });
})();
