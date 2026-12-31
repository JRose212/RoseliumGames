(function () {
  const config = window.siteConfig || {};
  const statusEl = document.getElementById("dex-status");
  const faLimitStatusEl = document.getElementById("fa-limit-status");
  const gridEl = document.getElementById("dex-grid");
  const searchEl = document.getElementById("dex-search");
  const typeFilterEl = document.getElementById("dex-type-filter");
  const sortWrapEl = document.getElementById("dex-sort-wrap");
  const sortEl = document.getElementById("dex-sort");
  const faModalEl = document.getElementById("fa-sign-modal");
  const faModalNameEl = document.getElementById("fa-sign-pokemon-name");
  const faModalMessageEl = document.getElementById("fa-sign-message");
  const faModalGridEl = document.getElementById("fa-sign-slot-grid");
  const faModalConfirmEl = document.getElementById("fa-sign-confirm-btn");
  const faModalCancelEl = document.getElementById("fa-sign-cancel-btn");
  const legendaryIds = new Set(config.legendaryPokemonIds || []);
  const positions = config.pokemonPositions || [];
  const MAX_SIGNINGS_PER_WEEK = 2;

  if (!gridEl) return;

  const escapeHtml = (value) => {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  // Best-effort only - never block the real action on this. Called AFTER
  // a transaction commits, never from inside its callback (which Firestore
  // can retry on contention - a fetch() isn't part of the transaction's
  // buffered writes, so calling it inside would risk duplicate posts).
  const notifyDiscord = (text) => {
    if (!config.discordWebhookUrl) return;
    fetch(config.discordWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
    }).catch(() => {});
  };

  // Cheerleader slots are cosmetic-only and were never meant to let a
  // manager "hoard" a Pokemon by parking it there - once it's actually
  // signed as a free agent (or drafted/autodrafted - see pokemon-draft.js
  // for that duplicate), clear it out of whichever team(s) had it as a
  // cheerleader. Best-effort, called AFTER the sign transaction commits,
  // never from inside it (same reasoning as notifyDiscord). Scans every
  // team rather than querying, since Firestore can't query inside a map's
  // values and the league is small enough for this to be cheap either way.
  const clearCheerleaderReferences = async (pokemonId) => {
    try {
      const teamsSnapshot = await db.collection("teams").get();
      const batch = db.batch();
      let any = false;
      teamsSnapshot.docs.forEach((doc) => {
        const cheerSlots = doc.data().cheerSlots;
        if (!cheerSlots) return;
        const updates = {};
        ["0", "1", "2", "3", "4"].forEach((key) => {
          const slot = cheerSlots[key];
          if (slot && slot.pokemonId === pokemonId) updates[`cheerSlots.${key}`] = null;
        });
        if (Object.keys(updates).length) {
          batch.update(doc.ref, updates);
          any = true;
        }
      });
      if (any) await batch.commit();
    } catch (error) {
      // Cosmetic cleanup only - never surface this to the signing user.
    }
  };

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
      // localStorage can be full/unavailable (private browsing); non-fatal.
    }
  };

  const listTtl = config.pokemonListCacheTtlMs || 30 * 24 * 60 * 60 * 1000;
  const detailTtl = config.pokemonDetailCacheTtlMs || 90 * 24 * 60 * 60 * 1000;
  const apiBase = config.pokeApiBaseUrl || "https://pokeapi.co/api/v2";

  const fetchList = async () => {
    const cached = readCache("pokedex:list:v1", listTtl);
    if (cached) return cached;

    const response = await fetch(`${apiBase}/pokemon?limit=1025`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Unable to load Pokédex list (${response.status})`);
    const payload = await response.json();
    const list = payload.results
      .map((entry) => {
        const match = entry.url.match(/\/pokemon\/(\d+)\/?$/);
        return match ? { id: Number(match[1]), name: entry.name } : null;
      })
      .filter(Boolean);
    writeCache("pokedex:list:v1", list);
    return list;
  };

  const fetchDetail = async (id) => {
    // v2: added heightM/weightKg - bumped so caches from before that existed
    // (missing those fields, served for up to 90 days otherwise) get refetched.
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

  const fetchTypeMemberIds = async (typeName) => {
    const cacheKey = `pokedex:type:${typeName}:v1`;
    const cached = readCache(cacheKey, listTtl);
    if (cached) return new Set(cached);

    const response = await fetch(`${apiBase}/type/${typeName}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`Unable to load type "${typeName}" (${response.status})`);
    const payload = await response.json();
    const ids = payload.pokemon
      .map((entry) => {
        const match = entry.pokemon.url.match(/\/pokemon\/(\d+)\/?$/);
        return match ? Number(match[1]) : null;
      })
      .filter(Boolean);
    writeCache(cacheKey, ids);
    return new Set(ids);
  };

  // Base stat totals, speeds and weights for every Pokemon, keyed by id - used only
  // to sort the grid (admin-only, never displayed). PokeAPI has no bulk stats
  // endpoint, so the first load fetches each Pokemon (a few at a time) and
  // caches the whole map; after that it's instant until the cache expires.
  let bstById = null;
  let bstLoading = null;

  const fetchAllBst = (ids, onProgress) => {
    if (bstById) return Promise.resolve(bstById);
    if (bstLoading) return bstLoading;
    bstLoading = (async () => {
      // v3: values are { bst, speed, weightKg } - bumped so caches from before
      // speed existed get refetched.
      const cacheKey = "pokedex:bst:v3";
      const cached = readCache(cacheKey, detailTtl) || {};
      const map = new Map(Object.entries(cached).map(([id, stats]) => [Number(id), stats]));
      const missing = ids.filter((id) => !map.has(id));
      let done = 0;
      let next = 0;
      const worker = async () => {
        while (next < missing.length) {
          const id = missing[next++];
          try {
            const response = await fetch(`${apiBase}/pokemon/${id}`);
            if (response.ok) {
              const payload = await response.json();
              map.set(id, {
                bst: (payload.stats || []).reduce((total, s) => total + (s.base_stat || 0), 0),
                speed: (payload.stats || []).find((s) => s.stat.name === "speed")?.base_stat,
                weightKg: payload.weight / 10,
              });
            }
          } catch (error) {
            // Skip it - unknown stats just sort to the end.
          }
          done += 1;
          if (onProgress) onProgress(done, missing.length);
        }
      };
      await Promise.all(Array.from({ length: 12 }, worker));
      if (missing.length) writeCache(cacheKey, Object.fromEntries(map));
      bstById = map;
      bstLoading = null;
      return map;
    })();
    return bstLoading;
  };

  // --- Firebase (drafted overlay + free agency) ---

  let db = null;
  let auth = null;
  let currentUser = null;
  let myTeam = null;
  let seasonState = null;
  let matchups = [];
  let draftedMap = new Map();

  // The regular season's "active" week - the earliest week number that
  // still has an unplayed game. Not seasonState.currentWeek, since
  // nothing auto-advances that during the regular season (only playoffs
  // do) - same derivation pokemon-teams.js/pokemon-myteam.js already use
  // for injury "OUT for week" logic, reused here for the free agency cap
  // so it actually resets week to week instead of only ever "week 1".
  const currentActiveWeek = () => {
    const unplayed = matchups.filter((m) => m.round === "regular" && m.status !== "final");
    if (!unplayed.length) return null;
    return Math.min(...unplayed.map((m) => m.week));
  };

  // Free agency closes for good once the last regular-season game is
  // final - there has to be at least one regular-season matchup, so an
  // empty schedule (not generated yet) doesn't read as "season over."
  const regularSeasonIsOver = () => {
    const regular = matchups.filter((m) => m.round === "regular");
    return regular.length > 0 && regular.every((m) => m.status === "final");
  };

  const firebaseReady = Boolean(config.firebaseConfig && config.firebaseConfig.apiKey !== "YOUR_FIREBASE_API_KEY");
  if (firebaseReady) {
    try {
      firebase.initializeApp(config.firebaseConfig);
      db = firebase.firestore();
      auth = firebase.auth();
    } catch (error) {
      db = null;
      auth = null;
    }
  }

  const seasonHasStarted = () => Boolean(seasonState);

  const signingsUsedThisWeek = () => {
    if (!myTeam || !seasonState) return 0;
    const week = currentActiveWeek();
    if (week === null) return 0;
    const fa = myTeam.freeAgency || {};
    return fa.week === week ? fa.signings || 0 : 0;
  };

  const canSignFreeAgents = () => Boolean(currentUser && myTeam && seasonHasStarted() && !regularSeasonIsOver());

  const isSignable = (id) => canSignFreeAgents() && !legendaryIds.has(id) && !draftedMap.has(id);

  const renderFaLimitStatus = () => {
    if (!faLimitStatusEl) return;
    if (!currentUser) {
      faLimitStatusEl.hidden = true;
      return;
    }
    if (!seasonHasStarted()) {
      faLimitStatusEl.hidden = false;
      faLimitStatusEl.className = "status";
      faLimitStatusEl.textContent = "Free agency opens once the season starts.";
      return;
    }
    if (regularSeasonIsOver()) {
      faLimitStatusEl.hidden = false;
      faLimitStatusEl.className = "status";
      faLimitStatusEl.textContent = "Free agency is closed - the regular season is over.";
      return;
    }
    const used = signingsUsedThisWeek();
    faLimitStatusEl.hidden = false;
    faLimitStatusEl.className = "status";
    faLimitStatusEl.textContent = `Free agent signings used this week: ${used}/${MAX_SIGNINGS_PER_WEEK}`;
  };

  const applyDraftedOverlay = () => {
    gridEl.querySelectorAll(".poke-card").forEach((card) => {
      const id = Number(card.dataset.id);
      const drafted = draftedMap.get(id);
      const existingRibbon = card.querySelector(".poke-card-drafted-by, .poke-card-legendary-badge");
      if (legendaryIds.has(id)) {
        card.classList.remove("poke-card--drafted", "poke-card--pickable");
        card.classList.add("poke-card--legendary");
        if (!existingRibbon || existingRibbon.className !== "poke-card-legendary-badge") {
          if (existingRibbon) existingRibbon.remove();
          const badge = document.createElement("p");
          badge.className = "poke-card-legendary-badge";
          badge.textContent = "Legendary";
          card.appendChild(badge);
        }
      } else if (drafted) {
        card.classList.remove("poke-card--legendary", "poke-card--pickable");
        card.classList.add("poke-card--drafted");
        if (!existingRibbon || existingRibbon.className !== "poke-card-drafted-by") {
          if (existingRibbon) existingRibbon.remove();
          const ribbon = document.createElement("p");
          ribbon.className = "poke-card-drafted-by";
          ribbon.textContent = `Drafted by ${drafted.teamName}`;
          card.appendChild(ribbon);
        }
      } else {
        card.classList.remove("poke-card--drafted", "poke-card--legendary");
        if (existingRibbon) existingRibbon.remove();
        card.classList.toggle("poke-card--pickable", canSignFreeAgents());
      }
    });
    renderSelectionUI();
    renderFaLimitStatus();
  };

  if (db && auth) {
    let unsubscribeDrafted = null;
    let unsubscribeTeam = null;
    let unsubscribeSeason = null;
    let unsubscribeMatchups = null;

    auth.onAuthStateChanged((user) => {
      currentUser = user;
      updateSortVisibility();
      [unsubscribeDrafted, unsubscribeTeam, unsubscribeSeason, unsubscribeMatchups].forEach((u) => u && u());
      unsubscribeDrafted = unsubscribeTeam = unsubscribeSeason = unsubscribeMatchups = null;

      if (!user) {
        draftedMap = new Map();
        myTeam = null;
        seasonState = null;
        matchups = [];
        clearSelection();
        applyDraftedOverlay();
        return;
      }

      unsubscribeDrafted = db.collection("draftedPokemon").onSnapshot(
        (snapshot) => {
          draftedMap = new Map();
          snapshot.forEach((doc) => draftedMap.set(Number(doc.id), doc.data()));
          applyDraftedOverlay();
        },
        (error) => window.leagueLoadError?.(error)
      );

      unsubscribeTeam = db
        .collection("teams")
        .doc(user.uid)
        .onSnapshot(
          (doc) => {
            myTeam = doc.exists ? doc.data() : null;
            applyDraftedOverlay();
          },
          (error) => window.leagueLoadError?.(error)
        );

      unsubscribeSeason = db
        .collection("seasonState")
        .doc("current")
        .onSnapshot(
          (doc) => {
            seasonState = doc.exists ? doc.data() : null;
            applyDraftedOverlay();
          },
          (error) => window.leagueLoadError?.(error)
        );

      unsubscribeMatchups = db.collection("matchups").onSnapshot(
        (snapshot) => {
          matchups = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
          applyDraftedOverlay();
        },
        (error) => window.leagueLoadError?.(error)
      );
    });
  }

  // --- Click-to-select-then-confirm, same pattern as the Draft Room's
  // live picker: clicking an eligible card shows an inline "Sign Free
  // Agent" button; only that button opens the drop-slot modal. ---

  let selectedSignId = null;
  let selectedSignName = null;

  const clearSelection = () => {
    selectedSignId = null;
    selectedSignName = null;
    gridEl.querySelectorAll(".poke-card--selected").forEach((el) => {
      el.classList.remove("poke-card--selected");
      const btn = el.querySelector(".poke-card-draft-btn");
      if (btn) btn.remove();
    });
  };

  function renderSelectionUI() {
    if (selectedSignId === null) return;
    const card = gridEl.querySelector(`.poke-card[data-id="${selectedSignId}"]`);
    if (!card || !card.classList.contains("poke-card--pickable")) {
      selectedSignId = null;
      selectedSignName = null;
      return;
    }
    card.classList.add("poke-card--selected");
    if (!card.querySelector(".poke-card-draft-btn")) {
      const limitReached = signingsUsedThisWeek() >= MAX_SIGNINGS_PER_WEEK;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn poke-card-draft-btn";
      btn.textContent = limitReached ? "Weekly Limit Reached" : "Sign Free Agent";
      btn.disabled = limitReached;
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        openFreeAgentSignModal(selectedSignId, selectedSignName);
      });
      card.appendChild(btn);
    }
  }

  const selectForSigning = (id, name) => {
    if (selectedSignId === id) {
      clearSelection();
      return;
    }
    clearSelection();
    selectedSignId = id;
    selectedSignName = name;
    renderSelectionUI();
  };

  // --- Sign/drop modal ---

  let pendingSign = null;

  const showFaModalMessage = (text, isError) => {
    faModalMessageEl.hidden = false;
    faModalMessageEl.className = `status${isError ? " error" : ""}`;
    faModalMessageEl.textContent = text;
  };

  const openFreeAgentSignModal = (pokemonId, pokemonName) => {
    if (!myTeam || !myTeam.slots) return;
    pendingSign = { pokemonId, pokemonName, slot: null };
    faModalNameEl.textContent = pokemonName;
    faModalMessageEl.hidden = true;
    faModalConfirmEl.disabled = true;
    faModalGridEl.innerHTML = positions
      .map((position) => {
        const filled = myTeam.slots[position];
        return `<button type="button" class="slot-picker-slot" data-slot="${escapeHtml(position)}">
                  <span class="slot-picker-slot-position">${escapeHtml(position)}</span>
                  <span class="slot-picker-slot-value">${filled ? `Drop ${escapeHtml(filled.pokemonName)}` : "— empty —"}</span>
                </button>`;
      })
      .join("");
    faModalGridEl.querySelectorAll(".slot-picker-slot").forEach((btn) => {
      btn.addEventListener("click", () => {
        faModalGridEl.querySelectorAll(".slot-picker-slot--selected").forEach((el) => el.classList.remove("slot-picker-slot--selected"));
        btn.classList.add("slot-picker-slot--selected");
        pendingSign.slot = btn.dataset.slot;
        faModalConfirmEl.disabled = false;
      });
    });
    faModalEl.hidden = false;
  };

  const closeFreeAgentSignModal = () => {
    faModalEl.hidden = true;
    pendingSign = null;
  };

  faModalCancelEl.addEventListener("click", closeFreeAgentSignModal);

  async function confirmFreeAgentSign() {
    if (!pendingSign || !pendingSign.slot || !currentUser) return;
    const { pokemonId, pokemonName, slot } = pendingSign;
    const teamRef = db.collection("teams").doc(currentUser.uid);
    const newDraftedRef = db.collection("draftedPokemon").doc(String(pokemonId));
    let announceText = null;

    try {
      await db.runTransaction(async (tx) => {
        const [teamSnap, newDraftedSnap] = await Promise.all([tx.get(teamRef), tx.get(newDraftedRef)]);
        const team = teamSnap.data();
        if (!team || !team.slots) throw new Error("Team not found.");
        if (newDraftedSnap.exists) throw new Error("That Pokémon was just signed by someone else.");

        if (!seasonState) throw new Error("Free agency opens once the season starts.");
        if (regularSeasonIsOver()) throw new Error("Free agency is closed - the regular season is over.");

        // Derived from matchups (see currentActiveWeek above), not
        // seasonState.currentWeek - that field is stuck at 1 for the
        // whole regular season. Null here means no schedule yet.
        const activeWeek = currentActiveWeek();
        const fa = team.freeAgency || {};
        const signingsSoFar = activeWeek !== null && fa.week === activeWeek ? fa.signings || 0 : 0;
        if (activeWeek !== null && signingsSoFar >= MAX_SIGNINGS_PER_WEEK) {
          throw new Error("You've already used both free agent signings this week.");
        }

        const dropped = team.slots[slot];
        if (dropped) tx.delete(db.collection("draftedPokemon").doc(String(dropped.pokemonId)));

        tx.set(newDraftedRef, {
          pokemonId,
          pokemonName,
          uid: currentUser.uid,
          teamName: team.teamName,
          slot,
          freeAgent: true,
          pickedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
        tx.update(teamRef, {
          [`slots.${slot}`]: { pokemonId, pokemonName, freeAgent: true },
          ...(activeWeek !== null
            ? { "freeAgency.week": activeWeek, "freeAgency.signings": signingsSoFar + 1 }
            : {}),
        });
        announceText = dropped
          ? `${team.teamName} dropped ${dropped.pokemonName} for ${pokemonName}`
          : `${team.teamName} signed ${pokemonName} as a free agent`;
        tx.set(db.collection("chatMessages").doc(), {
          uid: currentUser.uid,
          system: true,
          text: announceText,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      });
      if (announceText) notifyDiscord(announceText);
      clearCheerleaderReferences(pokemonId);
      closeFreeAgentSignModal();
      clearSelection();
    } catch (error) {
      showFaModalMessage(error.message, true);
    }
  }

  faModalConfirmEl.addEventListener("click", confirmFreeAgentSign);

  // heightM/weightKg are stored metric (that's what PokeAPI returns), but
  // displayed in feet/inches and pounds.
  const formatImperial = (heightM, weightKg) => {
    const totalInches = Math.round(heightM * 39.3701);
    const feet = Math.floor(totalInches / 12);
    const inches = totalInches % 12;
    const lbs = (weightKg * 2.20462).toFixed(1);
    return `${feet}'${inches}" · ${lbs} lbs`;
  };

  const detailObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const card = entry.target;
        detailObserver.unobserve(card);
        loadCardDetail(card);
      });
    },
    { rootMargin: "200px" }
  );

  const loadCardDetail = async (card) => {
    const id = Number(card.dataset.id);
    try {
      const detail = await fetchDetail(id);
      const spriteEl = card.querySelector(".poke-sprite");
      if (spriteEl && detail.sprite) {
        spriteEl.src = detail.sprite;
      }
      const typesEl = card.querySelector(".poke-card-types");
      if (typesEl) {
        typesEl.innerHTML = detail.types
          .map((type) => `<span class="type-badge type-badge--${escapeHtml(type)}">${escapeHtml(type)}</span>`)
          .join("");
      }
      const dimensionsEl = card.querySelector(".poke-card-dimensions");
      if (dimensionsEl) {
        dimensionsEl.textContent = formatImperial(detail.heightM, detail.weightKg);
      }
    } catch (error) {
      // Leave the placeholder card as-is on failure; scrolling away/back retries nothing,
      // but a page reload will attempt the fetch again.
    }
  };

  const renderGrid = (entries) => {
    gridEl.innerHTML = entries
      .map(
        (entry) => `
          <article class="card poke-card" data-id="${entry.id}" data-name="${escapeHtml(entry.name)}">
            <span class="poke-card-number">#${String(entry.id).padStart(4, "0")}</span>
            <img class="poke-sprite" alt="${escapeHtml(entry.name)}" loading="lazy" />
            <span class="poke-card-name">${escapeHtml(entry.name)}</span>
            <div class="poke-card-types"></div>
            <span class="poke-card-dimensions"></span>
          </article>
        `
      )
      .join("");
    gridEl.querySelectorAll(".poke-card").forEach((card) => {
      detailObserver.observe(card);
      card.addEventListener("click", () => {
        if (!card.classList.contains("poke-card--pickable")) return;
        selectForSigning(Number(card.dataset.id), card.dataset.name);
      });
    });
    applyDraftedOverlay();
  };

  let fullList = [];
  let searchDebounce = null;
  let activeTypeIds = null; // null = no type filter active

  const applySearch = () => {
    const query = searchEl.value.trim().toLowerCase();
    let filtered = query ? fullList.filter((entry) => entry.name.includes(query)) : fullList;
    if (activeTypeIds) {
      filtered = filtered.filter((entry) => activeTypeIds.has(entry.id));
    }
    const sort = isAdminView() ? sortEl.value : "";
    if (sort && bstById) {
      const [field, order] = sort.split("-");
      const key = field === "weight" ? "weightKg" : field;
      const direction = order === "asc" ? 1 : -1;
      filtered = [...filtered].sort((a, b) => {
        const left = bstById.get(a.id)?.[key];
        const right = bstById.get(b.id)?.[key];
        if (left === undefined && right === undefined) return a.id - b.id;
        if (left === undefined) return 1;
        if (right === undefined) return -1;
        return (left - right) * direction || a.id - b.id;
      });
    }
    statusEl.hidden = true;
    renderGrid(filtered.slice(0, 500));
    if (filtered.length > 500) {
      statusEl.hidden = false;
      statusEl.className = "status";
      statusEl.textContent = `Showing the first 500 of ${filtered.length} matches — refine your search to narrow it down.`;
    }
  };

  searchEl.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(applySearch, 150);
  });

  // Admin Mode on (same localStorage flag pokemon-admin-toggle.js sets).
  const isAdminView = () =>
    Boolean(
      currentUser &&
        config.adminUid &&
        currentUser.uid === config.adminUid &&
        localStorage.getItem(`adminViewMode:${currentUser.uid}`) !== "user"
    );

  const updateSortVisibility = () => {
    if (!sortWrapEl) return;
    const show = isAdminView();
    sortWrapEl.hidden = !show;
    if (!show && sortEl.value) {
      sortEl.value = "";
      if (fullList.length) applySearch();
    }
  };

  if (sortEl) {
    sortEl.addEventListener("change", async () => {
      if (sortEl.value && !bstById) {
        sortEl.disabled = true;
        statusEl.hidden = false;
        statusEl.className = "status";
        statusEl.textContent = "Loading stats…";
        await fetchAllBst(
          fullList.map((entry) => entry.id),
          (done, total) => (statusEl.textContent = `Loading stats… ${done} of ${total}`)
        );
        sortEl.disabled = false;
      }
      applySearch();
    });
  }

  typeFilterEl.addEventListener("change", async () => {
    const typeName = typeFilterEl.value;
    if (!typeName) {
      activeTypeIds = null;
      applySearch();
      return;
    }
    try {
      statusEl.hidden = false;
      statusEl.className = "status";
      statusEl.textContent = `Loading ${typeName} type…`;
      activeTypeIds = await fetchTypeMemberIds(typeName);
      applySearch();
    } catch (error) {
      statusEl.hidden = false;
      statusEl.className = "status error";
      statusEl.textContent = `Unable to load that type. ${error.message}`;
    }
  });

  (async () => {
    try {
      fullList = await fetchList();
      statusEl.hidden = true;
      applySearch();
    } catch (error) {
      statusEl.hidden = false;
      statusEl.className = "status error";
      statusEl.textContent = `Unable to load the Pokédex. ${error.message}`;
    }
  })();
})();
