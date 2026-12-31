// Exhibition Challenges. One manager challenges a team they've already
// played (or won't play this regular season), locking in a lineup built
// from their own current roster. The other manager sets their own lineup,
// without seeing the challenger's, and accepts - or declines. The admin
// then exports both lineups, runs the game elsewhere, and enters the
// result here.
//
// Exhibitions are fully separate from the season: they live in their own
// collections (challenges / challengeLineups / challengeResults), so
// standings, the Stats page and the season box score export never see
// them, and nothing here touches training or injuries.
//
// Who sees what (enforced by firestore.rules, not just this UI):
// - challenges: everyone signed in - who challenged whom, status, and the
//   final score once there is one.
// - challengeLineups: only the lineup's own manager and the admin. Never
//   the opponent, not even after the game.
// - challengeResults (drive summary, short summary, box score): only the
//   two managers involved and the admin.
(function () {
  const config = window.siteConfig || {};
  const statusEl = document.getElementById("challenge-status");
  const newCardEl = document.getElementById("challenge-new-card");
  const newHintEl = document.getElementById("challenge-new-hint");
  const opponentsEl = document.getElementById("challenge-opponents");
  const incomingCardEl = document.getElementById("challenge-incoming-card");
  const incomingListEl = document.getElementById("challenge-incoming-list");
  const openCardEl = document.getElementById("challenge-open-card");
  const openListEl = document.getElementById("challenge-open-list");
  const historyCardEl = document.getElementById("challenge-history-card");
  const historyListEl = document.getElementById("challenge-history-list");
  const lineupModalEl = document.getElementById("lineup-modal");
  const lineupTitleEl = document.getElementById("lineup-modal-title");
  const lineupIntroEl = document.getElementById("lineup-modal-intro");
  const lineupGridEl = document.getElementById("lineup-grid");
  const lineupMessageEl = document.getElementById("lineup-message");
  const lineupSubmitBtnEl = document.getElementById("lineup-submit-btn");
  const lineupDeclineBtnEl = document.getElementById("lineup-decline-btn");
  const lineupCancelBtnEl = document.getElementById("lineup-cancel-btn");
  const lineupPresetSelectEl = document.getElementById("lineup-preset-select");
  const resultModalEl = document.getElementById("challenge-result-modal");
  const resultTitleEl = document.getElementById("challenge-result-title");
  const resultHomeLabelEl = document.getElementById("challenge-result-home-label");
  const resultAwayLabelEl = document.getElementById("challenge-result-away-label");
  const resultHomeEl = document.getElementById("challenge-result-home");
  const resultAwayEl = document.getElementById("challenge-result-away");
  const resultOtEl = document.getElementById("challenge-result-ot");
  const resultDriveEl = document.getElementById("challenge-result-drive");
  const resultShortEl = document.getElementById("challenge-result-short");
  const resultBoxEl = document.getElementById("challenge-result-box");
  const resultMessageEl = document.getElementById("challenge-result-message");
  const resultSaveBtnEl = document.getElementById("challenge-result-save-btn");
  const resultCancelBtnEl = document.getElementById("challenge-result-cancel-btn");

  if (!statusEl) return;

  // Keep in sync with firestore.rules (challenges create: expiresAt).
  const EXPIRY_MS = 3 * 24 * 60 * 60 * 1000;
  // How many outgoing challenges a team can have pending at once.
  const MAX_PENDING_OUTGOING = 2;

  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");

  if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") {
    statusEl.className = "status error";
    statusEl.textContent = "Fantasy League is not configured yet.";
    return;
  }

  if (!firebase.apps.length) firebase.initializeApp(config.firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();
  const positions = config.pokemonPositions || [];

  let currentUser = null;
  let teamsByUid = new Map();
  let matchups = [];
  let challenges = [];
  // Your saved lineups from the Coordinator page (savedLineups/{uid},
  // private to you) - offered as a starting point in the lineup modal.
  let savedLineups = [];
  let resultsById = new Map(); // challengeId -> { key, data } (participants/admin only)
  // A live update from the teams/matchups/challenges listeners re-runs
  // renderHistory() for everyone, which would otherwise snap an open
  // Drive Summary/Box Score back closed while someone's mid-read. Keyed
  // on "<challengeId>:drive"/"<challengeId>:box".
  const resultSectionOpenOverrides = new Map();

  const isRealAdmin = () =>
    Boolean(currentUser && config.adminUid && config.adminUid !== "YOUR_ADMIN_UID" && currentUser.uid === config.adminUid);
  // Admin Mode toggle - hides admin UI only; rules still check the real uid.
  const isAdmin = () => isRealAdmin() && localStorage.getItem(`adminViewMode:${currentUser.uid}`) !== "user";

  const toMs = (ts) => (ts && ts.toMillis ? ts.toMillis() : 0);
  const teamName = (uid) => teamsByUid.get(uid)?.teamName || "Unknown team";
  const myUid = () => (currentUser ? currentUser.uid : null);
  const involves = (c, uid) => c.fromUid === uid || c.toUid === uid;
  const isExpired = (c) => c.status === "pending" && toMs(c.expiresAt) > 0 && toMs(c.expiresAt) <= Date.now();
  const isLivePending = (c) => c.status === "pending" && !isExpired(c);

  const teamAvatarHtml = (team, sizeClass = "") => {
    const name = (team && team.teamName) || "?";
    const cls = `team-avatar${sizeClass ? ` ${sizeClass}` : ""}`;
    if (team && team.photoURL) {
      return `<img class="${cls}" src="${escapeHtml(team.photoURL)}" alt="${escapeHtml(name)}" loading="lazy" />`;
    }
    return `<span class="${cls} team-avatar-placeholder">${escapeHtml(name.charAt(0) || "?")}</span>`;
  };

  const timeLeftLabel = (c) => {
    const ms = toMs(c.expiresAt) - Date.now();
    if (ms <= 0) return "expired";
    const hours = Math.floor(ms / 3600000);
    if (hours >= 24) return `expires in ${Math.floor(hours / 24)}d ${hours % 24}h`;
    if (hours >= 1) return `expires in ${hours}h`;
    return `expires in ${Math.max(1, Math.floor(ms / 60000))}m`;
  };

  const formatDate = (ts) => {
    const ms = toMs(ts);
    return ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  };

  // Challenger is always away, the team accepting is always home.
  const awayUid = (c) => c.fromUid;
  const homeUid = (c) => c.toUid;
  const lineupId = (challengeId, uid) => `${challengeId}_${uid}`;

  // --- Eligibility ---
  // A team can be challenged once every regular-season game between the
  // two of you is final - including when there are none at all (you don't
  // play each other this season, or it's the off-season and the schedule
  // has been cleared). Playoff games don't matter either way.
  const canChallenge = (opponentUid) => {
    const me = myUid();
    const between = matchups.filter(
      (m) =>
        m.round === "regular" &&
        ((m.homeUid === me && m.awayUid === opponentUid) || (m.homeUid === opponentUid && m.awayUid === me))
    );
    return between.every((m) => m.status === "final");
  };

  // Up to MAX_PENDING_OUTGOING outgoing pending challenges per team, each to
  // a different opponent - at the limit, one has to be accepted, declined,
  // cancelled (or expire) before you can send another.
  const myPendingOutgoing = () => challenges.filter((c) => isLivePending(c) && c.fromUid === myUid());

  // --- Rendering ---

  const challengeLabel = (c, { winnerUid = null } = {}) => {
    const side = (uid) => {
      const team = teamsByUid.get(uid);
      const cls = winnerUid === uid ? "matchup-team-name winner" : "matchup-team-name";
      return `<span class="matchup-team">${teamAvatarHtml(team, "team-avatar--sm")}<span class="${cls}">${escapeHtml(teamName(uid))}</span></span>`;
    };
    return `${side(awayUid(c))}<span class="challenge-at">@</span>${side(homeUid(c))}`;
  };

  const renderOpponents = () => {
    const me = myUid();
    const myTeam = teamsByUid.get(me);
    if (!myTeam) {
      newCardEl.hidden = false;
      newHintEl.hidden = false;
      newHintEl.textContent = "You need a team in the league to send challenges.";
      opponentsEl.innerHTML = "";
      return;
    }
    const others = [...teamsByUid.entries()]
      .filter(([uid]) => uid !== me)
      .sort((a, b) => (a[1].teamName || "").localeCompare(b[1].teamName || ""));
    const eligible = others.filter(([uid]) => canChallenge(uid));
    const pending = myPendingOutgoing();
    newCardEl.hidden = false;
    const atLimit = pending.length >= MAX_PENDING_OUTGOING;
    newHintEl.hidden = eligible.length > 0 && !atLimit;
    newHintEl.textContent = atLimit
      ? `Your challenges to ${pending.map((c) => teamName(c.toUid)).join(" and ")} are still pending. One has to be accepted, declined or cancelled before you can send another.`
      : "No teams to challenge right now - you still have a regular-season game left against everyone else.";
    opponentsEl.innerHTML = eligible
      .map(([uid, team]) => {
        const action = pending.some((c) => c.toUid === uid)
          ? `<span class="challenge-chip">Challenge pending</span>`
          : atLimit
          ? ""
          : `<button type="button" class="btn challenge-send-btn" data-uid="${escapeHtml(uid)}">Challenge</button>`;
        return `<div class="challenge-opponent">
                  ${teamAvatarHtml(team, "team-avatar--sm")}
                  <span class="challenge-opponent-name">${escapeHtml(team.teamName || "Unnamed Team")}</span>
                  ${action}
                </div>`;
      })
      .join("");
    opponentsEl.querySelectorAll(".challenge-send-btn").forEach((btn) =>
      btn.addEventListener("click", () => openLineupModal({ mode: "send", opponentUid: btn.dataset.uid }))
    );
  };

  const renderIncoming = () => {
    const me = myUid();
    const incoming = challenges
      .filter((c) => c.toUid === me && isLivePending(c))
      .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
    incomingCardEl.hidden = incoming.length === 0;
    incomingListEl.innerHTML = incoming
      .map(
        (c) => `<div class="card matchup-card">
                  <span class="matchup-teams">${challengeLabel(c)}</span>
                  <span class="matchup-day">${escapeHtml(teamName(c.fromUid))} challenged you · ${timeLeftLabel(c)}</span>
                  <button type="button" class="btn challenge-respond-btn" data-id="${c.id}">Respond</button>
                </div>`
      )
      .join("");
    incomingListEl.querySelectorAll(".challenge-respond-btn").forEach((btn) =>
      btn.addEventListener("click", () => {
        const c = challenges.find((x) => x.id === btn.dataset.id);
        if (c) openLineupModal({ mode: "accept", challenge: c });
      })
    );
  };

  const renderOpen = () => {
    const me = myUid();
    const open = challenges
      .filter((c) => isLivePending(c) || c.status === "accepted")
      .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
    openCardEl.hidden = open.length === 0;
    openListEl.innerHTML = open
      .map((c) => {
        const statusText =
          c.status === "accepted"
            ? "Accepted · waiting on result"
            : `Pending · ${timeLeftLabel(c)}`;
        const buttons = [];
        if (involves(c, me)) {
          buttons.push(`<button type="button" class="btn btn-secondary challenge-mylineup-btn" data-id="${c.id}">My Lineup</button>`);
        }
        if (c.status === "pending" && c.fromUid === me) {
          buttons.push(`<button type="button" class="btn btn-secondary challenge-cancel-btn" data-id="${c.id}">Cancel</button>`);
        }
        if (c.status === "accepted" && isAdmin()) {
          buttons.push(`<button type="button" class="btn btn-secondary challenge-export-btn" data-id="${c.id}">Export</button>`);
          buttons.push(`<button type="button" class="btn challenge-result-btn" data-id="${c.id}">Enter Result</button>`);
        }
        return `<div class="card matchup-card">
                  <span class="matchup-teams">${challengeLabel(c)}</span>
                  <span class="challenge-chip${c.status === "accepted" ? " challenge-chip--accepted" : ""}">${statusText}</span>
                  ${buttons.join("")}
                  <div class="challenge-mylineup" id="challenge-mylineup-${c.id}" hidden></div>
                </div>`;
      })
      .join("");
    bindOpenButtons();
  };

  const bindOpenButtons = () => {
    openListEl.querySelectorAll(".challenge-cancel-btn").forEach((btn) =>
      btn.addEventListener("click", () => cancelChallenge(btn.dataset.id))
    );
    openListEl.querySelectorAll(".challenge-export-btn").forEach((btn) =>
      btn.addEventListener("click", () => exportChallengeCsv(btn.dataset.id))
    );
    openListEl.querySelectorAll(".challenge-result-btn").forEach((btn) =>
      btn.addEventListener("click", () => openResultModal(btn.dataset.id))
    );
    openListEl.querySelectorAll(".challenge-mylineup-btn").forEach((btn) =>
      btn.addEventListener("click", () => toggleMyLineup(btn.dataset.id))
    );
  };

  const boxScoreStatFields = config.boxScoreStatFields || {};
  const boxScoreStatLabels = config.boxScoreStatLabels || {};

  const formatBoxScoreStatLine = (slot, stats) => {
    const fields = boxScoreStatFields[slot] || [];
    const parts = fields
      .map((key) => {
        const value = Number((stats || {})[key]) || 0;
        if (!value) return null;
        return `${value} ${boxScoreStatLabels[key] || key}`;
      })
      .filter(Boolean);
    return parts.length ? parts.join(", ") : "—";
  };

  const boxScoreSideTableHtml = (team, side) => {
    const bySlot = new Map((side || []).map((entry) => [entry.slot, entry]));
    const rows = positions
      .filter((slot) => bySlot.has(slot))
      .map((slot) => {
        const entry = bySlot.get(slot);
        return `<tr>
                  <td>${escapeHtml(slot)}</td>
                  <td>${escapeHtml(entry.pokemonName)}</td>
                  <td>${escapeHtml(formatBoxScoreStatLine(slot, entry.stats))}</td>
                </tr>`;
      })
      .join("");
    return `
      <div class="box-score-side">
        <h4>${teamAvatarHtml(team, "team-avatar--sm")} ${escapeHtml((team && team.teamName) || "Unknown team")}</h4>
        <div class="table-wrap">
          <table class="standings-table">
            <thead><tr><th>Pos</th><th>Pokémon</th><th>Stats</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  };

  // Details are only readable by the two managers and the admin, so they're
  // fetched per game rather than through a collection-wide listener. Keyed
  // on finalizedAt/updatedAt so an edited result gets refetched.
  const resultKey = (c) => `${toMs(c.finalizedAt)}:${toMs(c.resultUpdatedAt)}`;

  const loadResultDetails = (c) => {
    const key = resultKey(c);
    const cached = resultsById.get(c.id);
    if (cached && cached.key === key) return;
    resultsById.set(c.id, { key, data: null, loading: true });
    db.collection("challengeResults")
      .doc(c.id)
      .get()
      .then((doc) => {
        resultsById.set(c.id, { key, data: doc.exists ? doc.data() : {}, loading: false });
        renderHistory();
      })
      .catch(() => {
        resultsById.set(c.id, { key, data: {}, loading: false });
        renderHistory();
      });
  };

  const renderHistory = () => {
    const me = myUid();
    const finals = challenges
      .filter((c) => c.status === "final")
      .sort((a, b) => toMs(b.finalizedAt) - toMs(a.finalizedAt));
    historyCardEl.hidden = finals.length === 0;
    historyListEl.innerHTML = finals
      .map((c) => {
        const canSeeDetails = involves(c, me) || isRealAdmin();
        if (canSeeDetails) loadResultDetails(c);
        const details = canSeeDetails ? resultsById.get(c.id) : null;
        const data = details && details.data;
        const summaryLine = data && data.shortSummary ? `<p class="matchup-summary">${escapeHtml(data.shortSummary)}</p>` : "";
        const driveOpen = resultSectionOpenOverrides.get(`${c.id}:drive`) || false;
        const driveHtml =
          data && data.driveSummary
            ? `<details class="roster-set matchup-expand" data-id="${c.id}" data-kind="drive"${driveOpen ? " open" : ""}>
                 <summary class="roster-set-title">Drive Summary</summary>
                 <div class="roster-set-group"><p>${escapeHtml(data.driveSummary).replace(/\n/g, "<br>")}</p></div>
               </details>`
            : "";
        const boxOpen = resultSectionOpenOverrides.get(`${c.id}:box`) || false;
        const boxHtml =
          data && (Array.isArray(data.home) || Array.isArray(data.away))
            ? `<details class="roster-set matchup-expand" data-id="${c.id}" data-kind="box"${boxOpen ? " open" : ""}>
                 <summary class="roster-set-title">Box Score</summary>
                 <div class="roster-set-group">
                   <div class="box-score-sides">${boxScoreSideTableHtml(teamsByUid.get(homeUid(c)), data.home)}${boxScoreSideTableHtml(teamsByUid.get(awayUid(c)), data.away)}</div>
                 </div>
               </details>`
            : "";
        const editBtn = isAdmin()
          ? `<button type="button" class="btn btn-secondary challenge-result-btn" data-id="${c.id}">Edit Result</button>`
          : "";
        return `<div class="card matchup-card">
                  <span class="matchup-day">${escapeHtml(formatDate(c.finalizedAt))}</span>
                  <span class="matchup-teams">${challengeLabel(c, { winnerUid: c.winnerUid })}</span>
                  <span class="matchup-score">${c.awayScore} – ${c.homeScore}${c.overtime ? " (OT)" : ""}</span>
                  ${editBtn}
                  ${summaryLine}
                  ${driveHtml}
                  ${boxHtml}
                </div>`;
      })
      .join("");
    historyListEl.querySelectorAll(".challenge-result-btn").forEach((btn) =>
      btn.addEventListener("click", () => openResultModal(btn.dataset.id))
    );
    historyListEl.querySelectorAll(".matchup-expand").forEach((detailsEl) => {
      detailsEl.addEventListener("toggle", () => {
        resultSectionOpenOverrides.set(`${detailsEl.dataset.id}:${detailsEl.dataset.kind}`, detailsEl.open);
      });
    });
  };

  // Other listeners can trigger a render first - stay on "Loading…"
  // until the real data has arrived.
  let teamsLoaded = false;
  const renderAll = () => {
    if (!currentUser || !teamsLoaded) return;
    statusEl.hidden = true;
    renderOpponents();
    renderIncoming();
    renderOpen();
    renderHistory();
  };

  // --- Lineup builder (send + accept) ---
  // Every Pokémon on your current roster, placed into any slot you like -
  // bench Pokémon can start, starters can sit. Prefilled from your real
  // roster. Each Pokémon goes in exactly one slot; whatever you submit is
  // locked in for this exhibition no matter what happens to your roster
  // afterwards.

  let lineupContext = null;

  const rosterPokemon = (team) => {
    const seen = new Set();
    return Object.values((team && team.slots) || {})
      .filter((p) => p && p.pokemonId && !seen.has(p.pokemonId) && seen.add(p.pokemonId))
      .sort((a, b) => String(a.pokemonName).localeCompare(String(b.pokemonName)));
  };

  const showLineupMessage = (text, isError) => {
    lineupMessageEl.hidden = !text;
    lineupMessageEl.className = isError ? "status error" : "status";
    lineupMessageEl.textContent = text || "";
  };

  const openLineupModal = (ctx) => {
    const myTeam = teamsByUid.get(myUid());
    const roster = rosterPokemon(myTeam);
    if (!roster.length) {
      window.alert("Your roster is empty - draft or sign some Pokémon first.");
      return;
    }
    lineupContext = { ...ctx, roster };
    const opponentUid = ctx.mode === "send" ? ctx.opponentUid : ctx.challenge.fromUid;
    lineupTitleEl.textContent =
      ctx.mode === "send" ? `Challenge ${teamName(opponentUid)}` : `${teamName(opponentUid)} challenged you`;
    lineupIntroEl.textContent =
      ctx.mode === "send"
        ? "Set your lineup for this exhibition. You'll be the away team. Any Pokémon on your roster can play any slot, bench included. Once you send it, this lineup is locked in."
        : "Set your lineup to accept. You'll be the home team. You won't see their lineup, and they won't see yours. Once you accept, this lineup is locked in.";
    lineupSubmitBtnEl.textContent = ctx.mode === "send" ? "Send Challenge" : "Accept Challenge";
    lineupSubmitBtnEl.disabled = false;
    lineupDeclineBtnEl.hidden = ctx.mode !== "accept";
    lineupDeclineBtnEl.disabled = false;
    showLineupMessage("", false);

    const current = (myTeam && myTeam.slots) || {};
    const optionsHtml = (selectedId) =>
      `<option value="">— empty —</option>` +
      roster
        .map(
          (p) =>
            `<option value="${p.pokemonId}"${Number(selectedId) === Number(p.pokemonId) ? " selected" : ""}>${escapeHtml(p.pokemonName)}</option>`
        )
        .join("");
    lineupGridEl.innerHTML = positions
      .map((pos) => {
        const pick = current[pos];
        return `<label class="challenge-lineup-row">
                  <span class="challenge-lineup-pos">${escapeHtml(pos)}</span>
                  <select data-pos="${escapeHtml(pos)}">${optionsHtml(pick && pick.pokemonId)}</select>
                </label>`;
      })
      .join("");
    lineupGridEl.querySelectorAll("select").forEach((sel) => sel.addEventListener("change", markDuplicates));
    markDuplicates();
    renderPresetOptions();
    lineupModalEl.hidden = false;
  };

  const readLineup = () => {
    const picks = [...lineupGridEl.querySelectorAll("select")].map((sel) => ({ pos: sel.dataset.pos, id: sel.value }));
    return picks;
  };

  const markDuplicates = () => {
    const picks = readLineup();
    const counts = new Map();
    picks.forEach((p) => p.id && counts.set(p.id, (counts.get(p.id) || 0) + 1));
    lineupGridEl.querySelectorAll("select").forEach((sel) => {
      sel.classList.toggle("challenge-lineup-dup", Boolean(sel.value) && counts.get(sel.value) > 1);
    });
  };

  // --- Saved lineup presets ---
  // Same placement the Coordinator's Load uses: each saved Pokémon still on
  // your roster goes back to its saved slot, ones you've since lost leave
  // that slot open, and ones you've picked up since fill open slots (bench
  // first) - so a preset always comes out as a complete, valid lineup.
  const presetPlacement = (lineup, currentSlots) => {
    const rosterIds = new Set();
    positions.forEach((pos) => {
      const pick = currentSlots[pos];
      if (pick && pick.pokemonId) rosterIds.add(Number(pick.pokemonId));
    });
    const placement = {};
    const placed = new Set();
    let missing = 0;
    positions.forEach((pos) => {
      const saved = lineup.slots && lineup.slots[pos];
      if (!saved || !saved.pokemonId) return;
      const id = Number(saved.pokemonId);
      if (!rosterIds.has(id)) {
        missing += 1;
      } else if (!placed.has(id)) {
        placement[pos] = id;
        placed.add(id);
      }
    });
    const leftovers = [...rosterIds].filter((id) => !placed.has(id));
    const open = positions.filter((pos) => !placement[pos]);
    const openOrdered = [...open.filter((pos) => pos.startsWith("BENCH")), ...open.filter((pos) => !pos.startsWith("BENCH"))];
    leftovers.forEach((id, i) => {
      if (openOrdered[i]) placement[openOrdered[i]] = id;
    });
    return { placement, missing, added: leftovers.length };
  };

  const renderPresetOptions = () => {
    if (!lineupPresetSelectEl) return;
    if (!savedLineups.length) {
      lineupPresetSelectEl.innerHTML = `<option value="">No saved lineups yet - make one on the Coordinator page</option>`;
      lineupPresetSelectEl.disabled = true;
      return;
    }
    lineupPresetSelectEl.disabled = false;
    lineupPresetSelectEl.innerHTML =
      `<option value="">Your current roster</option>` +
      savedLineups.map((l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.name)}</option>`).join("");
    lineupPresetSelectEl.value = "";
  };

  const applyPreset = () => {
    if (!lineupContext) return;
    const myTeam = teamsByUid.get(myUid());
    const currentSlots = (myTeam && myTeam.slots) || {};
    const lineup = savedLineups.find((l) => l.id === lineupPresetSelectEl.value);
    // "Your current roster" puts every select back to your real slots.
    const { placement, missing, added } = lineup
      ? presetPlacement(lineup, currentSlots)
      : { placement: Object.fromEntries(positions.map((pos) => [pos, currentSlots[pos] && currentSlots[pos].pokemonId])), missing: 0, added: 0 };
    lineupGridEl.querySelectorAll("select").forEach((sel) => {
      const id = placement[sel.dataset.pos];
      sel.value = id ? String(id) : "";
    });
    markDuplicates();
    const notes = [];
    if (missing) notes.push(`${missing} Pokémon no longer on your roster left open`);
    if (added) notes.push(`${added} newer Pokémon placed in open slots`);
    showLineupMessage(lineup && notes.length ? `Loaded "${lineup.name}": ${notes.join("; ")}.` : "", false);
  };

  if (lineupPresetSelectEl) lineupPresetSelectEl.addEventListener("change", applyPreset);

  const validatedSlots = () => {
    const { roster } = lineupContext;
    const byId = new Map(roster.map((p) => [String(p.pokemonId), p]));
    const picks = readLineup().filter((p) => p.id);
    const used = new Set();
    for (const p of picks) {
      if (used.has(p.id)) throw new Error(`${byId.get(p.id)?.pokemonName || "A Pokémon"} is in more than one slot.`);
      used.add(p.id);
    }
    const missing = roster.filter((p) => !used.has(String(p.pokemonId)));
    if (missing.length) {
      throw new Error(`Every Pokémon on your roster needs a slot. Still unplaced: ${missing.map((p) => p.pokemonName).join(", ")}.`);
    }
    const slots = {};
    picks.forEach((p) => {
      const mon = byId.get(p.id);
      slots[p.pos] = { pokemonId: Number(mon.pokemonId), pokemonName: mon.pokemonName };
    });
    return slots;
  };

  const closeLineupModal = () => {
    lineupModalEl.hidden = true;
    lineupContext = null;
  };

  async function submitLineup() {
    if (!lineupContext) return;
    let slots;
    try {
      slots = validatedSlots();
    } catch (error) {
      showLineupMessage(error.message, true);
      return;
    }
    const me = myUid();
    const ts = firebase.firestore.FieldValue.serverTimestamp();
    lineupSubmitBtnEl.disabled = true;
    lineupDeclineBtnEl.disabled = true;
    try {
      const batch = db.batch();
      if (lineupContext.mode === "send") {
        const opponentUid = lineupContext.opponentUid;
        if (!canChallenge(opponentUid)) throw new Error("You can't challenge that team right now.");
        const pending = myPendingOutgoing();
        if (pending.some((c) => c.toUid === opponentUid)) throw new Error("You already have a pending challenge to that team.");
        if (pending.length >= MAX_PENDING_OUTGOING) {
          throw new Error(`You already have ${MAX_PENDING_OUTGOING} pending challenges out. One has to be accepted, declined or cancelled first.`);
        }
        const ref = db.collection("challenges").doc();
        batch.set(ref, {
          fromUid: me,
          toUid: opponentUid,
          status: "pending",
          createdAt: ts,
          expiresAt: firebase.firestore.Timestamp.fromMillis(Date.now() + EXPIRY_MS),
        });
        batch.set(db.collection("challengeLineups").doc(lineupId(ref.id, me)), {
          challengeId: ref.id,
          uid: me,
          slots,
          submittedAt: ts,
        });
      } else {
        const c = lineupContext.challenge;
        const live = challenges.find((x) => x.id === c.id);
        if (!live || !isLivePending(live)) throw new Error("This challenge is no longer open.");
        batch.update(db.collection("challenges").doc(c.id), { status: "accepted", acceptedAt: ts });
        batch.set(db.collection("challengeLineups").doc(lineupId(c.id, me)), {
          challengeId: c.id,
          uid: me,
          slots,
          submittedAt: ts,
        });
      }
      await batch.commit();
      closeLineupModal();
    } catch (error) {
      showLineupMessage(error.message, true);
      lineupSubmitBtnEl.disabled = false;
      lineupDeclineBtnEl.disabled = false;
    }
  }

  async function declineChallenge() {
    if (!lineupContext || lineupContext.mode !== "accept") return;
    if (!window.confirm(`Decline ${teamName(lineupContext.challenge.fromUid)}'s challenge?`)) return;
    try {
      await db.collection("challenges").doc(lineupContext.challenge.id).update({
        status: "declined",
        respondedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      closeLineupModal();
    } catch (error) {
      showLineupMessage(error.message, true);
    }
  }

  async function cancelChallenge(id) {
    const c = challenges.find((x) => x.id === id);
    if (!c || !window.confirm(`Cancel your challenge to ${teamName(c.toUid)}?`)) return;
    try {
      await db.collection("challenges").doc(id).update({
        status: "cancelled",
        respondedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
    } catch (error) {
      window.alert(error.message);
    }
  }

  // Your own locked-in lineup only - the rules never let you read theirs.
  async function toggleMyLineup(id) {
    const el = document.getElementById(`challenge-mylineup-${id}`);
    if (!el) return;
    if (!el.hidden) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.innerHTML = `<p class="status">Loading…</p>`;
    try {
      const doc = await db.collection("challengeLineups").doc(lineupId(id, myUid())).get();
      const slots = (doc.exists && doc.data().slots) || {};
      const rows = positions
        .filter((pos) => slots[pos])
        .map((pos) => `<tr><td>${escapeHtml(pos)}</td><td>${escapeHtml(slots[pos].pokemonName)}</td></tr>`)
        .join("");
      el.innerHTML = rows
        ? `<div class="table-wrap"><table class="standings-table"><thead><tr><th>Pos</th><th>Pokémon</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<p class="status">You haven't submitted a lineup for this one yet.</p>`;
    } catch (error) {
      el.innerHTML = `<p class="status error">${escapeHtml(error.message)}</p>`;
    }
  }

  // --- Admin: export both lineups ---

  const csvField = (value) => {
    const str = String(value ?? "");
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csvRow = (values) => values.map(csvField).join(",") + "\r\n";

  async function exportChallengeCsv(id) {
    const c = challenges.find((x) => x.id === id);
    if (!c) return;
    try {
      const [homeDoc, awayDoc] = await Promise.all([
        db.collection("challengeLineups").doc(lineupId(id, homeUid(c))).get(),
        db.collection("challengeLineups").doc(lineupId(id, awayUid(c))).get(),
      ]);
      const section = (uid, label, doc) => {
        const slots = (doc.exists && doc.data().slots) || {};
        let csv = csvRow([`${label} Team`, teamName(uid)]);
        csv += "\r\n";
        csv += csvRow(["Roster Position", "Pokemon ID", "Pokemon Name"]);
        positions.forEach((pos) => {
          const pick = slots[pos];
          csv += csvRow([pos, pick ? pick.pokemonId : "", pick ? pick.pokemonName : ""]);
        });
        return csv;
      };
      let csv = "";
      csv += csvRow(["Matchup", `Exhibition - ${teamName(awayUid(c))} @ ${teamName(homeUid(c))}`]);
      csv += csvRow(["Home Team", teamName(homeUid(c))]);
      csv += csvRow(["Away Team", teamName(awayUid(c))]);
      csv += csvRow(["Notes", "Exhibition: no training bonuses, no injuries, no ties (overtime until there's a winner)"]);
      csv += "\r\n";
      csv += section(homeUid(c), "Home", homeDoc);
      csv += "\r\n";
      csv += section(awayUid(c), "Away", awayDoc);

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `exhibition-${teamName(awayUid(c))}-at-${teamName(homeUid(c))}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      window.alert(`Export failed: ${error.message}`);
    }
  }

  // --- Admin: enter / edit result ---

  let resultChallengeId = null;

  const showResultMessage = (text, isError) => {
    resultMessageEl.hidden = !text;
    resultMessageEl.className = isError ? "status error" : "status";
    resultMessageEl.textContent = text || "";
  };

  // Same loose checks as the Schedule page's box score paste.
  const validateBoxScoreSide = (side, label) => {
    if (!Array.isArray(side)) throw new Error(`"${label}" must be an array.`);
    const benchSlots = new Set((config.positionGroups && config.positionGroups.bench) || []);
    side.forEach((entry, i) => {
      if (!entry || typeof entry !== "object") throw new Error(`${label}[${i}] isn't an object.`);
      if (!entry.slot || !positions.includes(entry.slot)) throw new Error(`${label}[${i}] has an invalid "slot": ${entry.slot}`);
      if (benchSlots.has(entry.slot)) throw new Error(`${label}[${i}] is a bench slot (${entry.slot}) - only starters get box score stats.`);
      if (!entry.pokemonName) throw new Error(`${label}[${i}] is missing "pokemonName".`);
      if (entry.stats && typeof entry.stats !== "object") throw new Error(`${label}[${i}].stats must be an object.`);
    });
  };

  async function openResultModal(id) {
    const c = challenges.find((x) => x.id === id);
    if (!c) return;
    resultChallengeId = id;
    resultTitleEl.textContent = `${teamName(awayUid(c))} @ ${teamName(homeUid(c))}`;
    resultHomeLabelEl.textContent = `${teamName(homeUid(c))} score (home)`;
    resultAwayLabelEl.textContent = `${teamName(awayUid(c))} score (away)`;
    resultHomeEl.value = c.homeScore ?? "";
    resultAwayEl.value = c.awayScore ?? "";
    resultOtEl.checked = Boolean(c.overtime);
    resultDriveEl.value = "";
    resultShortEl.value = "";
    resultBoxEl.value = "";
    resultSaveBtnEl.disabled = false;
    showResultMessage(c.status === "final" ? "Loading saved details…" : "", false);
    resultModalEl.hidden = false;
    if (c.status === "final") {
      try {
        const doc = await db.collection("challengeResults").doc(id).get();
        if (resultChallengeId !== id) return;
        const data = doc.exists ? doc.data() : {};
        resultDriveEl.value = data.driveSummary || "";
        resultShortEl.value = data.shortSummary || "";
        resultBoxEl.value =
          Array.isArray(data.home) || Array.isArray(data.away)
            ? JSON.stringify({ home: data.home || [], away: data.away || [] }, null, 2)
            : "";
        showResultMessage("", false);
      } catch (error) {
        showResultMessage(error.message, true);
      }
    }
  }

  const closeResultModal = () => {
    resultModalEl.hidden = true;
    resultChallengeId = null;
  };

  async function saveResult() {
    const c = challenges.find((x) => x.id === resultChallengeId);
    if (!c) return;
    const homeScore = Number(resultHomeEl.value);
    const awayScore = Number(resultAwayEl.value);
    if (resultHomeEl.value === "" || resultAwayEl.value === "" || !Number.isInteger(homeScore) || !Number.isInteger(awayScore) || homeScore < 0 || awayScore < 0) {
      showResultMessage("Enter both scores as whole numbers.", true);
      return;
    }
    if (homeScore === awayScore) {
      showResultMessage("Exhibitions can't end in a tie - play overtime until there's a winner.", true);
      return;
    }
    let box = null;
    const rawBox = resultBoxEl.value.trim();
    if (rawBox) {
      try {
        box = JSON.parse(rawBox);
        validateBoxScoreSide(box.home, "home");
        validateBoxScoreSide(box.away, "away");
      } catch (error) {
        showResultMessage(error instanceof SyntaxError ? `Invalid JSON: ${error.message}` : error.message, true);
        return;
      }
      // Strict validation (functions/shared/boxScoreValidator.js) - same
      // check the Schedule page's Submit Result runs, and what the
      // results connector will run too. An exhibition's "snapshot" is
      // just its two locked-in lineups (challengeLineups) - there's no
      // separate frozen-data step the way the regular season needs one,
      // since a lineup is already immutable from the moment it's
      // submitted.
      if (window.BoxScoreValidator) {
        const [homeLineupDoc, awayLineupDoc] = await Promise.all([
          db.collection("challengeLineups").doc(lineupId(c.id, homeUid(c))).get(),
          db.collection("challengeLineups").doc(lineupId(c.id, awayUid(c))).get(),
        ]);
        const rosterByPosition = (doc) => {
          const slots = (doc.exists && doc.data().slots) || {};
          const map = {};
          positions.forEach((pos) => {
            if (slots[pos]) map[pos] = slots[pos].pokemonName;
          });
          return map;
        };
        const roster = { home: rosterByPosition(homeLineupDoc), away: rosterByPosition(awayLineupDoc) };
        const { errors, warnings } = window.BoxScoreValidator.validateBoxScore({
          boxScore: { home: box.home, away: box.away },
          homeScore,
          awayScore,
          round: "exhibition",
          roster,
        });
        if (errors.length) {
          showResultMessage(`Box score has ${errors.length} problem(s) - fix these before declaring:\n${errors.map((e) => `- ${e.message}`).join("\n")}`, true);
          return;
        }
        if (warnings.length) {
          const proceed = window.confirm(
            `Box score has ${warnings.length} warning(s) (unusual, but not necessarily wrong):\n${warnings.map((w) => `- ${w.message}`).join("\n")}\n\nDeclare anyway?`
          );
          if (!proceed) return;
        }
      }
    }
    const ts = firebase.firestore.FieldValue.serverTimestamp();
    const winnerUid = homeScore > awayScore ? homeUid(c) : awayUid(c);
    const update = { status: "final", homeScore, awayScore, overtime: resultOtEl.checked, winnerUid };
    // First save stamps finalizedAt (which is what lights up the two
    // managers' Challenges link); later edits only bump resultUpdatedAt.
    if (c.status === "final") update.resultUpdatedAt = ts;
    else update.finalizedAt = ts;
    resultSaveBtnEl.disabled = true;
    try {
      const batch = db.batch();
      batch.update(db.collection("challenges").doc(c.id), update);
      batch.set(db.collection("challengeResults").doc(c.id), {
        driveSummary: resultDriveEl.value.trim(),
        shortSummary: resultShortEl.value.trim(),
        home: box ? box.home : null,
        away: box ? box.away : null,
        enteredAt: ts,
        enteredBy: currentUser.uid,
      });
      await batch.commit();
      resultsById.delete(c.id);
      closeResultModal();
    } catch (error) {
      showResultMessage(error.message, true);
      resultSaveBtnEl.disabled = false;
    }
  }

  lineupSubmitBtnEl.addEventListener("click", submitLineup);
  lineupDeclineBtnEl.addEventListener("click", declineChallenge);
  lineupCancelBtnEl.addEventListener("click", closeLineupModal);
  resultSaveBtnEl.addEventListener("click", saveResult);
  resultCancelBtnEl.addEventListener("click", closeResultModal);

  // --- "Seen" marker for the glowing Challenges link (pokemon-chat.js) ---
  // Opening this page counts as seeing everything on it, so stamp the
  // manager's team doc whenever something new for them shows up here.

  let lastSeenWrittenMs = 0;

  const markSeen = () => {
    const me = myUid();
    const myTeam = teamsByUid.get(me);
    if (!me || !myTeam || document.hidden) return;
    const latest = challenges.reduce((max, c) => {
      if (!involves(c, me)) return max;
      return Math.max(max, toMs(c.createdAt), toMs(c.acceptedAt), toMs(c.finalizedAt));
    }, 0);
    const stored = Math.max(toMs(myTeam.challengesLastSeenAt), lastSeenWrittenMs);
    if (latest <= stored) return;
    lastSeenWrittenMs = Date.now();
    db.collection("teams")
      .doc(me)
      .update({ challengesLastSeenAt: firebase.firestore.FieldValue.serverTimestamp() })
      .catch(() => {});
  };

  document.addEventListener("visibilitychange", markSeen);

  // --- Live listeners ---

  let unsubscribers = [];

  auth.onAuthStateChanged((user) => {
    currentUser = user;
    unsubscribers.forEach((u) => u());
    unsubscribers = [];
    resultsById = new Map();
    lastSeenWrittenMs = 0;
    savedLineups = [];

    if (!user) {
      statusEl.hidden = false;
      statusEl.className = "status";
      statusEl.innerHTML = `Sign in on the <a href="pokemon-league.html">League Home</a> page to use exhibition challenges.`;
      [newCardEl, incomingCardEl, openCardEl, historyCardEl].forEach((el) => (el.hidden = true));
      return;
    }

    unsubscribers.push(
      db.collection("teams").onSnapshot(
        (snapshot) => {
          if (window.leagueNotLoaded?.(snapshot)) return;
          teamsLoaded = true;
          teamsByUid = new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
          renderAll();
          markSeen();
        },
        (error) => {
          statusEl.hidden = false;
          statusEl.className = "status error";
          statusEl.textContent = error.message;
        }
      )
    );
    unsubscribers.push(
      db.collection("matchups").onSnapshot(
        (snapshot) => {
          matchups = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
          renderAll();
        },
        (error) => window.leagueLoadError?.(error)
      )
    );
    unsubscribers.push(
      db.collection("challenges").onSnapshot(
        (snapshot) => {
          challenges = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
          renderAll();
          markSeen();
        },
        (error) => {
          statusEl.hidden = false;
          statusEl.className = "status error";
          statusEl.textContent = `Unable to load challenges: ${error.message}`;
        }
      )
    );
    unsubscribers.push(
      db.collection("savedLineups").doc(user.uid).onSnapshot(
        (doc) => {
          const lineups = (doc.exists && doc.data().lineups) || {};
          savedLineups = Object.entries(lineups)
            .filter(([, l]) => l && l.name)
            .map(([id, l]) => ({ id, ...l }))
            .sort((a, b) => a.name.localeCompare(b.name));
          // Only refresh the picker while the modal is closed - mid-build
          // it would snap the choice back to "Your current roster".
          if (lineupModalEl.hidden) renderPresetOptions();
        },
        (error) => window.leagueLoadError?.(error)
      )
    );
  });

  // Countdown labels and expiry drop-offs happen on the clock, not on a
  // database change, so refresh once a minute.
  setInterval(() => {
    if (currentUser && lineupModalEl.hidden && resultModalEl.hidden) renderAll();
  }, 60000);
})();
