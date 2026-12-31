// Latest-episode card - same as League Home's, reads window.broadcasts
// (renders immediately, no Firebase dependency, works for signed-out
// visitors), then merges in admin-uploaded episodes from the `broadcasts`
// Firestore collection once available (the fallback upload path on the
// K&J Show page - signed-in only). The Firestore call is deferred a tick
// so it runs after this page's main IIFE below has already called
// firebase.initializeApp(). Past episodes live on their own page
// (pokemon-kj-show.html) now, not here.
(function () {
  const cardEl = document.getElementById("broadcasts-archive-card");
  const latestEl = document.getElementById("broadcasts-latest");
  if (!cardEl || !latestEl) return;

  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const staticBroadcasts = window.broadcasts || [];
  const typeLabels = window.broadcastTypeLabels || {};

  const render = (liveBroadcasts) => {
    const all = staticBroadcasts.concat(liveBroadcasts || []);
    if (!all.length) return;
    const latest = [...all].sort((a, b) => b.date.localeCompare(a.date))[0];
    const title = latest.title || `Week ${latest.week}: ${typeLabels[latest.type] || latest.type}`;
    latestEl.innerHTML = `<div class="broadcast-archive-item">
                <p>${escapeHtml(title)} <span class="matchup-day">${escapeHtml(latest.date)}</span></p>
                <audio controls src="${escapeHtml(latest.file)}" style="width: 100%;"></audio>
              </div>`;
    cardEl.hidden = false;
  };

  render([]);

  const config = window.siteConfig || {};
  if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") return;
  setTimeout(() => {
    if (!firebase.apps.length) return; // main IIFE below didn't initialize for some reason
    firebase
      .firestore()
      .collection("broadcasts")
      .onSnapshot(
        (snapshot) => render(snapshot.docs.map((doc) => doc.data())),
        (error) => window.leagueLoadError?.(error)
      );
  }, 0);
})();

(function () {
  const config = window.siteConfig || {};
  const statusEl = document.getElementById("schedule-status");
  const generateCardEl = document.getElementById("generate-schedule-card");
  const startDateEl = document.getElementById("season-start-date");
  const generateBtnEl = document.getElementById("generate-schedule-btn");
  const generateMessageEl = document.getElementById("generate-schedule-message");
  const standingsCardEl = document.getElementById("standings-card");
  const standingsBodyEl = document.getElementById("standings-body");
  const playoffAdminCardEl = document.getElementById("playoff-admin-card");
  const playoffAdminAreaEl = document.getElementById("playoff-admin-area");
  const bracketCardEl = document.getElementById("bracket-card");
  const bracketAreaEl = document.getElementById("bracket-area");
  const weeksEl = document.getElementById("schedule-weeks");
  const resultModalEl = document.getElementById("result-modal");
  const resultTitleEl = document.getElementById("result-modal-title");
  const resultHomeLabelEl = document.getElementById("result-home-label");
  const resultAwayLabelEl = document.getElementById("result-away-label");
  const resultHomeScoreEl = document.getElementById("result-home-score");
  const resultAwayScoreEl = document.getElementById("result-away-score");
  const resultDriveSummaryEl = document.getElementById("result-drive-summary");
  const resultShortSummaryEl = document.getElementById("result-short-summary");
  const resultInjuryAreaEl = document.getElementById("result-injury-area");
  const boxScoreInputEl = document.getElementById("box-score-input");
  const boxScoreMessageEl = document.getElementById("box-score-message");
  const boxScoreSaveBtnEl = document.getElementById("box-score-save-btn");
  const resultMessageEl = document.getElementById("result-message");
  const resultSubmitBtnEl = document.getElementById("result-submit-btn");
  const resultCancelBtnEl = document.getElementById("result-cancel-btn");
  const resetSeasonCardEl = document.getElementById("reset-season-card");
  const resetSeasonBtnEl = document.getElementById("reset-season-btn");
  const resetSeasonMessageEl = document.getElementById("reset-season-message");
  const exportBoxScoresCardEl = document.getElementById("export-box-scores-card");
  const exportBoxScoresBtnEl = document.getElementById("export-box-scores-btn");
  const exportBoxScoresMessageEl = document.getElementById("export-box-scores-message");
  const evalAdminCardEl = document.getElementById("eval-admin-card");
  const evalAdminRefreshBtnEl = document.getElementById("eval-admin-refresh-btn");
  const evalAdminListEl = document.getElementById("eval-admin-list");
  const evalAdminMessageEl = document.getElementById("eval-admin-message");
  const resetTrainingCardEl = document.getElementById("reset-training-card");
  const trainingCutoffEl = document.getElementById("training-cutoff-date");
  const resetTrainingBtnEl = document.getElementById("reset-training-btn");
  const resetTrainingMessageEl = document.getElementById("reset-training-message");
  const swapMatchupDaysCardEl = document.getElementById("swap-matchup-days-card");
  const swapMatchupWeekEl = document.getElementById("swap-matchup-week");
  const swapMatchupAEl = document.getElementById("swap-matchup-a");
  const swapMatchupBEl = document.getElementById("swap-matchup-b");
  const swapMatchupDaysBtnEl = document.getElementById("swap-matchup-days-btn");
  const swapMatchupDaysMessageEl = document.getElementById("swap-matchup-days-message");
  const moveMatchupCardEl = document.getElementById("move-matchup-card");
  const moveMatchupWeekEl = document.getElementById("move-matchup-week");
  const moveMatchupGameEl = document.getElementById("move-matchup-game");
  const moveMatchupSlotEl = document.getElementById("move-matchup-slot");
  const moveMatchupBtnEl = document.getElementById("move-matchup-btn");
  const moveMatchupMessageEl = document.getElementById("move-matchup-message");
  const swapTeamsCardEl = document.getElementById("swap-teams-card");
  const swapTeamsWeekEl = document.getElementById("swap-teams-week");
  const swapTeamsAEl = document.getElementById("swap-teams-a");
  const swapTeamsBEl = document.getElementById("swap-teams-b");
  const swapTeamsBtnEl = document.getElementById("swap-teams-btn");
  const swapTeamsMessageEl = document.getElementById("swap-teams-message");
  const potwModalEl = document.getElementById("potw-modal");
  const potwModalTitleEl = document.getElementById("potw-modal-title");
  const potwSearchEl = document.getElementById("potw-search");
  const potwSuggestionsEl = document.getElementById("potw-suggestions");
  const potwSelectedEl = document.getElementById("potw-selected");
  const potwWriteupEl = document.getElementById("potw-writeup");
  const potwMessageEl = document.getElementById("potw-message");
  const potwSaveBtnEl = document.getElementById("potw-save-btn");
  const potwRemoveBtnEl = document.getElementById("potw-remove-btn");
  const potwCancelBtnEl = document.getElementById("potw-cancel-btn");

  if (!weeksEl) return;

  const escapeHtml = (value) => {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  const teamAvatarHtml = (team, sizeClass = "") => {
    const name = (team && team.teamName) || "?";
    const cls = `team-avatar${sizeClass ? ` ${sizeClass}` : ""}`;
    if (team && team.photoURL) {
      return `<img class="${cls}" src="${escapeHtml(team.photoURL)}" alt="${escapeHtml(name)}" loading="lazy" />`;
    }
    return `<span class="${cls} team-avatar-placeholder">${escapeHtml(name.charAt(0) || "?")}</span>`;
  };

  // Best-effort only - never block the real action on this.
  const notifyDiscord = (text) => {
    if (!config.discordWebhookUrl) return;
    fetch(config.discordWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text }),
    }).catch(() => {});
  };

  if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") {
    statusEl.className = "status error";
    statusEl.textContent = "Fantasy League is not configured yet.";
    return;
  }

  firebase.initializeApp(config.firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();
  const functionsClient = firebase.functions();
  const regularWeeks = config.regularSeasonWeeks || 13;
  const itemSpriteUrl = (item) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/${item}.png`;
  const trainingTypeByKey = new Map((config.trainingTypes || []).map((t) => [t.key, t]));

  let currentUser = null;
  let teamsByUid = new Map();
  let matchups = [];
  let seasonState = null;
  let trainingLog = [];
  let boxScoresByMatchupId = new Map();
  let evalAdminLoaded = false;

  const isRealAdmin = () =>
    Boolean(currentUser && config.adminUid && config.adminUid !== "YOUR_ADMIN_UID" && currentUser.uid === config.adminUid);
  // Admin Mode toggle (pokemon-admin-toggle.js) - lets a real admin browse
  // as a regular user without losing admin rights server-side; this only
  // ever hides admin-only UI here, Firestore rules still check the real
  // uid regardless of this toggle.
  const isAdmin = () => isRealAdmin() && localStorage.getItem(`adminViewMode:${currentUser.uid}`) !== "user";

  const teamName = (uid) => teamsByUid.get(uid)?.teamName || "Unknown team";

  // --- Box score display helpers (duplicated from pokemon-stats.js by this
  // repo's one-file-per-page convention) ---

  const boxScoreStatFields = config.boxScoreStatFields || {};
  const boxScoreStatLabels = config.boxScoreStatLabels || {};
  const boxScorePositionOrder = config.pokemonPositions || [];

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
    const rows = boxScorePositionOrder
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

  // --- Round-robin schedule generation ---

  const roundRobinRounds = (uids) => {
    const teams = uids.slice();
    if (teams.length % 2 !== 0) teams.push(null); // bye slot for odd team counts
    const n = teams.length;
    const rounds = [];
    const arr = teams.slice();
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const a = arr[i];
        const b = arr[n - 1 - i];
        if (a !== null && b !== null) pairs.push([a, b]);
      }
      rounds.push(pairs);
      const last = arr.pop();
      arr.splice(1, 0, last);
    }
    return rounds;
  };

  // Thursday/Monday are always the single primetime game. Sunday's slate
  // (however many games land on it) fills 1:00 PM first, then 4:00 PM,
  // then 8:00 PM for whatever's left - matches the real NFL kickoff
  // pattern this league mirrors (2 early, 2 late afternoon, 1 primetime).
  const timeForSlot = (day, sunIndex) => {
    if (day !== "sun") return "8:00 PM";
    if (sunIndex < 2) return "1:00 PM";
    if (sunIndex < 4) return "4:00 PM";
    return "8:00 PM";
  };

  const assignDays = (pairs, weekIndex) => {
    if (!pairs.length) return [];
    const offset = weekIndex % pairs.length;
    const ordered = pairs.slice(offset).concat(pairs.slice(0, offset));
    let sunIndex = 0;
    return ordered.map((pair, i) => {
      const day = ordered.length > 1 && i === 0 ? "thu" : ordered.length > 1 && i === 1 ? "mon" : "sun";
      const time = timeForSlot(day, day === "sun" ? sunIndex++ : 0);
      return { pair, day, time };
    });
  };

  // Legacy fallback for matchups generated before the `time` field
  // existed - derives the same slot a fresh generation would have
  // assigned, from day + position among that week's Sunday games (sorted
  // by matchup id, which preserves original generation order). Once a
  // matchup has a real stored `time` (every matchup generated from here
  // on, plus any swapped via swapMatchupDays), that's used directly.
  const matchupTime = (m, weekMatchups) => {
    if (m.time) return m.time;
    if (m.day !== "sun") return "8:00 PM";
    const sunSorted = weekMatchups.filter((x) => x.day === "sun").sort((a, b) => a.id.localeCompare(b.id));
    const idx = sunSorted.findIndex((x) => x.id === m.id);
    return timeForSlot("sun", idx);
  };

  const dateForDay = (startDate, week, day) => {
    const dayOffset = { thu: 0, sun: 3, mon: 4 };
    const result = new Date(startDate);
    result.setDate(result.getDate() + (week - 1) * 7 + dayOffset[day]);
    return result;
  };

  // Converts a wall-clock date/time as read in `timeZone` into the actual
  // instant it refers to, DST-safe, without a timezone library - formats
  // the same guessed instant in both the target zone and in UTC and uses
  // the textual difference between them as the zone's offset (which
  // cancels out whatever the runtime's own default timezone happens to
  // be, since both renderings go through it identically).
  const zonedTimeToUtc = (year, month, day, hour, minute, timeZone) => {
    const guess = new Date(Date.UTC(year, month, day, hour, minute));
    const asZoned = new Date(guess.toLocaleString("en-US", { timeZone }));
    const asUtc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
    return new Date(guess.getTime() + (asUtc.getTime() - asZoned.getTime()));
  };

  const TIME_LABEL_TO_HOUR = { "1:00 PM": 13, "4:00 PM": 16, "8:00 PM": 20 };

  // dateForDay() only carries the correct calendar day (deliberately
  // pinned to noon so the +N-days arithmetic can't drift across a DST
  // boundary) - this bakes in the slot's real kickoff hour, always read
  // as America/New_York regardless of the admin's own browser timezone,
  // which is what every matchup's stored `date` is actually supposed to
  // represent (the kickoff instant, not just "some time that day").
  const kickoffDate = (dayDate, timeLabel) =>
    zonedTimeToUtc(
      dayDate.getFullYear(),
      dayDate.getMonth(),
      dayDate.getDate(),
      TIME_LABEL_TO_HOUR[timeLabel] ?? 20,
      0,
      "America/New_York"
    );

  const showGenerateMessage = (text, isError) => {
    generateMessageEl.hidden = false;
    generateMessageEl.className = `status${isError ? " error" : ""}`;
    generateMessageEl.textContent = text;
  };

  // Any already-played game locks the schedule in - regenerating would
  // silently wipe its recorded result back to blank, and reshuffle every
  // other week's pairings since the round-robin depends on the full team
  // list. Before that point, it's just a preview and safe to re-run as
  // more teams join.
  const hasFinalRegularGame = () => matchups.some((m) => m.round === "regular" && m.status === "final");

  const updateGenerateCardVisibility = () => {
    const locked = hasFinalRegularGame();
    generateCardEl.hidden = !(isAdmin() && !locked);
    resetSeasonCardEl.hidden = !(isAdmin() && locked);
  };

  // Deletes every matchup and the season state doc entirely, so
  // generateSchedule() can run fresh afterward - the only way back once a
  // result has gone final and locked normal regeneration. Does not touch
  // training/trainingLog data; that's a separate system.
  async function resetSeason() {
    if (
      !window.confirm(
        "This permanently deletes every matchup (including recorded results) and the season state. Continue?"
      )
    ) {
      return;
    }
    try {
      const matchupsSnapshot = await db.collection("matchups").get();
      const refs = [db.collection("seasonState").doc("current"), ...matchupsSnapshot.docs.map((doc) => doc.ref)];
      for (let i = 0; i < refs.length; i += 450) {
        const batch = db.batch();
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
        await batch.commit();
      }
      resetSeasonMessageEl.hidden = false;
      resetSeasonMessageEl.className = "status";
      resetSeasonMessageEl.textContent = "Season reset - you can generate a fresh schedule now.";
    } catch (error) {
      resetSeasonMessageEl.hidden = false;
      resetSeasonMessageEl.className = "status error";
      resetSeasonMessageEl.textContent = error.message;
    }
  }

  if (resetSeasonBtnEl) resetSeasonBtnEl.addEventListener("click", resetSeason);

  // Wipes every team's training streak/banked bonus sessions and deletes
  // any trainingLog entries dated before the cutoff - separate from
  // resetSeason() above, since training can need a reset (e.g. clearing
  // out pre-season test activity once the real season goes live) without
  // touching the schedule at all. Logs on/after the cutoff are left alone:
  // trainingSinceLastGame() has no previous matchup to anchor to before a
  // team's first game, so any stale pre-cutoff log would otherwise show up
  // as training for that first matchup.
  async function resetTraining() {
    const cutoff = trainingCutoffEl.value;
    if (!cutoff) {
      resetTrainingMessageEl.hidden = false;
      resetTrainingMessageEl.className = "status error";
      resetTrainingMessageEl.textContent = "Pick a cutoff date first.";
      return;
    }
    if (
      !window.confirm(
        `This clears every team's training streak and banked bonus sessions, and permanently deletes any training log entries before ${cutoff}. Continue?`
      )
    ) {
      return;
    }
    try {
      const [logsSnapshot, teamsSnapshot] = await Promise.all([
        db.collection("trainingLog").get(),
        db.collection("teams").get(),
      ]);
      const staleLogRefs = logsSnapshot.docs.filter((doc) => doc.data().date < cutoff).map((doc) => doc.ref);

      const ops = [
        ...staleLogRefs.map((ref) => ({ ref, type: "delete" })),
        ...teamsSnapshot.docs.map((doc) => ({
          ref: doc.ref,
          type: "update",
          data: { training: firebase.firestore.FieldValue.delete() },
        })),
      ];
      for (let i = 0; i < ops.length; i += 450) {
        const batch = db.batch();
        ops.slice(i, i + 450).forEach((op) => {
          if (op.type === "delete") batch.delete(op.ref);
          else batch.update(op.ref, op.data);
        });
        await batch.commit();
      }

      resetTrainingMessageEl.hidden = false;
      resetTrainingMessageEl.className = "status";
      resetTrainingMessageEl.textContent = `Done - cleared training for ${teamsSnapshot.docs.length} teams and removed ${staleLogRefs.length} log entries before ${cutoff}.`;
    } catch (error) {
      resetTrainingMessageEl.hidden = false;
      resetTrainingMessageEl.className = "status error";
      resetTrainingMessageEl.textContent = error.message;
    }
  }

  if (resetTrainingBtnEl) resetTrainingBtnEl.addEventListener("click", resetTraining);

  // --- Player Evaluations admin panel (reset a manager's quota) ---

  const evalStatusLabel = (status) =>
    ({ pending: "Pending", processing: "Processing", done: "Done", failed: "Failed" }[status] || "Not used this season");

  const renderEvalAdminList = (managers) => {
    if (!evalAdminListEl) return;
    if (!managers.length) {
      evalAdminListEl.innerHTML = `<p class="status">No teams yet.</p>`;
      return;
    }
    evalAdminListEl.innerHTML = managers
      .map((m) => {
        const hiddenBadge = m.hidden ? ` <span class="training-badge training-badge--hidden">HIDDEN</span>` : "";
        const detail = m.pokemonName ? ` — ${escapeHtml(m.pokemonName)} (${escapeHtml(m.slot)})` : "";
        const resetBtn = m.status
          ? `<button type="button" class="btn btn-secondary eval-admin-reset-btn" data-uid="${escapeHtml(m.uid)}" data-team="${escapeHtml(m.teamName)}">Reset</button>`
          : `<span class="status" style="margin:0;">—</span>`;
        return `<div style="display:flex; align-items:center; justify-content:space-between; gap:0.75rem; padding:0.5rem 0; border-bottom:1px solid var(--border); flex-wrap:wrap;">
                  <span>${escapeHtml(m.teamName)}${hiddenBadge}</span>
                  <span class="status" style="margin:0;">${evalStatusLabel(m.status)}${detail}</span>
                  ${resetBtn}
                </div>`;
      })
      .join("");
    evalAdminListEl.querySelectorAll(".eval-admin-reset-btn").forEach((btn) => {
      btn.addEventListener("click", () => resetEvalForManager(btn.dataset.uid, btn.dataset.team));
    });
  };

  async function loadEvalAdminList() {
    if (evalAdminMessageEl) {
      evalAdminMessageEl.hidden = false;
      evalAdminMessageEl.className = "status";
      evalAdminMessageEl.textContent = "Loading…";
    }
    try {
      const result = await functionsClient.httpsCallable("adminListEvaluations")({});
      renderEvalAdminList(result.data.managers);
      if (evalAdminMessageEl) evalAdminMessageEl.hidden = true;
    } catch (error) {
      if (evalAdminMessageEl) {
        evalAdminMessageEl.hidden = false;
        evalAdminMessageEl.className = "status error";
        evalAdminMessageEl.textContent = error.message;
      }
    }
  }

  async function resetEvalForManager(uid, teamName) {
    if (!window.confirm(`Reset ${teamName}'s Player Evaluation? They'll be free to request a new one, even if their last one is already finished.`)) {
      return;
    }
    try {
      await functionsClient.httpsCallable("adminResetEvaluation")({ uid });
      await loadEvalAdminList();
    } catch (error) {
      if (evalAdminMessageEl) {
        evalAdminMessageEl.hidden = false;
        evalAdminMessageEl.className = "status error";
        evalAdminMessageEl.textContent = error.message;
      }
    }
  }

  if (evalAdminRefreshBtnEl) evalAdminRefreshBtnEl.addEventListener("click", loadEvalAdminList);

  // --- Swap two matchups' day/date (admin-only manual fix, e.g. a team
  // getting stuck in the Thursday slot too often from the round-robin
  // generator) - the teams in each matchup are untouched, only which
  // day/date each one is slotted into. ---

  // Matchup A/B are scoped to one week at a time (picked via the week
  // dropdown) - there's never any list of matchups spanning multiple
  // weeks to choose from, so a cross-week swap isn't something the UI can
  // even offer. swapMatchupDays() below still re-checks this before
  // writing, as a backstop.
  const renderSwapMatchupOptions = () => {
    if (!swapMatchupWeekEl || !swapMatchupAEl || !swapMatchupBEl) return;
    if (!matchups.length) {
      swapMatchupWeekEl.innerHTML = "";
      swapMatchupAEl.innerHTML = "";
      swapMatchupBEl.innerHTML = "";
      return;
    }

    const byWeek = new Map();
    matchups.forEach((m) => {
      if (!byWeek.has(m.week)) byWeek.set(m.week, []);
      byWeek.get(m.week).push(m);
    });
    // Only weeks with at least 2 matchups have anything to swap.
    const weeksWithMultiple = [...byWeek.keys()].filter((week) => byWeek.get(week).length > 1).sort((a, b) => a - b);

    const prevWeek = swapMatchupWeekEl.value ? Number(swapMatchupWeekEl.value) : null;
    swapMatchupWeekEl.innerHTML = weeksWithMultiple.map((week) => `<option value="${week}">Week ${week}</option>`).join("");
    const selectedWeek = weeksWithMultiple.includes(prevWeek) ? prevWeek : weeksWithMultiple[0];
    if (selectedWeek !== undefined) swapMatchupWeekEl.value = selectedWeek;

    const weekMatchups = selectedWeek !== undefined ? byWeek.get(selectedWeek) || [] : [];
    const optionsHtml = weekMatchups
      .slice()
      .sort((a, b) => (dayOrder[a.day] ?? 99) - (dayOrder[b.day] ?? 99) || (timeOrder[matchupTime(a, weekMatchups)] ?? 99) - (timeOrder[matchupTime(b, weekMatchups)] ?? 99))
      .map(
        (m) =>
          `<option value="${m.id}">${escapeHtml(dayLabel[m.day] || m.day)} ${escapeHtml(matchupTime(m, weekMatchups))} - ${escapeHtml(teamName(m.homeUid))} vs ${escapeHtml(teamName(m.awayUid))}${m.status === "final" ? " (Final)" : ""}</option>`
      )
      .join("");
    const prevA = swapMatchupAEl.value;
    const prevB = swapMatchupBEl.value;
    swapMatchupAEl.innerHTML = optionsHtml;
    swapMatchupBEl.innerHTML = optionsHtml;
    if (weekMatchups.some((m) => m.id === prevA)) swapMatchupAEl.value = prevA;
    if (weekMatchups.some((m) => m.id === prevB)) swapMatchupBEl.value = prevB;
  };

  if (swapMatchupWeekEl) {
    swapMatchupWeekEl.addEventListener("change", () => {
      // Force A/B to repopulate for the newly-selected week instead of
      // keeping a stale selection from the previous week.
      swapMatchupAEl.value = "";
      swapMatchupBEl.value = "";
      renderSwapMatchupOptions();
    });
  }

  async function swapMatchupDays() {
    const showMessage = (text, isError) => {
      swapMatchupDaysMessageEl.hidden = false;
      swapMatchupDaysMessageEl.className = `status${isError ? " error" : ""}`;
      swapMatchupDaysMessageEl.textContent = text;
    };

    const idA = swapMatchupAEl.value;
    const idB = swapMatchupBEl.value;
    if (!idA || !idB || idA === idB) {
      showMessage("Pick two different matchups to swap.", true);
      return;
    }
    const a = matchups.find((m) => m.id === idA);
    const b = matchups.find((m) => m.id === idB);
    if (!a || !b) {
      showMessage("Couldn't find one of those matchups.", true);
      return;
    }
    if (a.week !== b.week) {
      showMessage("Matchups must be from the same week.", true);
      return;
    }
    if (!seasonState || !seasonState.startDate) {
      showMessage("Season start date isn't set.", true);
      return;
    }

    try {
      const weekMatchups = matchups.filter((m) => m.week === a.week);
      const timeA = matchupTime(a, weekMatchups);
      const timeB = matchupTime(b, weekMatchups);
      const startDate = seasonState.startDate.toDate();
      const newDateA = firebase.firestore.Timestamp.fromDate(kickoffDate(dateForDay(startDate, a.week, b.day), timeB));
      const newDateB = firebase.firestore.Timestamp.fromDate(kickoffDate(dateForDay(startDate, b.week, a.day), timeA));
      const batch = db.batch();
      // Swapping day/date alone isn't enough once two matchups can share a
      // day but differ by kickoff time (e.g. two Sunday games) - carrying
      // time along the same way covers both a same-day time swap and a
      // cross-day swap in one move.
      batch.update(db.collection("matchups").doc(a.id), { day: b.day, date: newDateA, time: timeB });
      batch.update(db.collection("matchups").doc(b.id), { day: a.day, date: newDateB, time: timeA });
      await batch.commit();
      showMessage("Swapped.", false);
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  if (swapMatchupDaysBtnEl) swapMatchupDaysBtnEl.addEventListener("click", swapMatchupDays);

  // --- Move one game to a new day/time slot within its week (admin-only)
  // - unlike the swap above, nothing else in the week moves. ---

  const renderMoveMatchupOptions = () => {
    if (!moveMatchupWeekEl || !moveMatchupGameEl) return;
    if (!matchups.length) {
      moveMatchupWeekEl.innerHTML = "";
      moveMatchupGameEl.innerHTML = "";
      return;
    }
    const weeks = [...new Set(matchups.map((m) => m.week))].sort((a, b) => a - b);
    const prevWeek = moveMatchupWeekEl.value ? Number(moveMatchupWeekEl.value) : null;
    moveMatchupWeekEl.innerHTML = weeks.map((week) => `<option value="${week}">Week ${week}</option>`).join("");
    // Default to the first week that still has an unplayed game.
    const firstOpenWeek = weeks.find((week) => matchups.some((m) => m.week === week && m.status !== "final"));
    const selectedWeek = weeks.includes(prevWeek) ? prevWeek : firstOpenWeek ?? weeks[0];
    moveMatchupWeekEl.value = selectedWeek;

    const weekMatchups = matchups.filter((m) => m.week === selectedWeek);
    const prevGame = moveMatchupGameEl.value;
    moveMatchupGameEl.innerHTML = weekMatchups
      .slice()
      .sort(
        (a, b) =>
          (dayOrder[a.day] ?? 99) - (dayOrder[b.day] ?? 99) ||
          (timeOrder[matchupTime(a, weekMatchups)] ?? 99) - (timeOrder[matchupTime(b, weekMatchups)] ?? 99)
      )
      .map(
        (m) =>
          `<option value="${m.id}">${escapeHtml(dayLabel[m.day] || m.day)} ${escapeHtml(matchupTime(m, weekMatchups))} - ${escapeHtml(teamName(m.homeUid))} vs ${escapeHtml(teamName(m.awayUid))}${m.status === "final" ? " (Final)" : ""}</option>`
      )
      .join("");
    if (weekMatchups.some((m) => m.id === prevGame)) moveMatchupGameEl.value = prevGame;
  };

  if (moveMatchupWeekEl) {
    moveMatchupWeekEl.addEventListener("change", () => {
      moveMatchupGameEl.value = "";
      renderMoveMatchupOptions();
    });
  }

  async function moveMatchup() {
    const showMessage = (text, isError) => {
      moveMatchupMessageEl.hidden = false;
      moveMatchupMessageEl.className = `status${isError ? " error" : ""}`;
      moveMatchupMessageEl.textContent = text;
    };

    const m = matchups.find((x) => x.id === moveMatchupGameEl.value);
    if (!m) {
      showMessage("Pick a game to move.", true);
      return;
    }
    if (!seasonState || !seasonState.startDate) {
      showMessage("Season start date isn't set.", true);
      return;
    }
    const [day, time] = moveMatchupSlotEl.value.split("|");
    const weekMatchups = matchups.filter((x) => x.week === m.week);
    if (m.day === day && matchupTime(m, weekMatchups) === time) {
      showMessage("That game is already in that slot.", true);
      return;
    }
    const label = `${teamName(m.homeUid)} vs ${teamName(m.awayUid)}`;
    if (!window.confirm(`Move ${label} (Week ${m.week}) to ${dayLabel[day]} ${time}?`)) return;

    try {
      const date = firebase.firestore.Timestamp.fromDate(kickoffDate(dateForDay(seasonState.startDate.toDate(), m.week, day), time));
      const batch = db.batch();
      batch.update(db.collection("matchups").doc(m.id), { day, date, time });
      // Older games have no stored time - it's derived from their position
      // among the week's Sunday games, which this move can change. Pin each
      // one's current time first so only the moved game actually moves.
      weekMatchups
        .filter((x) => x.id !== m.id && !x.time)
        .forEach((x) => batch.update(db.collection("matchups").doc(x.id), { time: matchupTime(x, weekMatchups) }));
      await batch.commit();
      showMessage(`Moved ${label} to ${dayLabel[day]} ${time}.`, false);
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  if (moveMatchupBtnEl) moveMatchupBtnEl.addEventListener("click", moveMatchup);

  // --- Swap two teams within one week ---
  // Every matchup in the chosen week that has Team A gets Team B in that
  // same seat (home/away), and the other way around. A team on bye has no
  // matchup, so swapping it in hands the bye to the other team. Other
  // weeks are untouched, so a schedule change can be made without
  // regenerating anything.

  const renderSwapTeamsOptions = () => {
    if (!swapTeamsWeekEl || !swapTeamsAEl || !swapTeamsBEl) return;
    const weeks = [...new Set(matchups.map((m) => m.week))].sort((a, b) => a - b);
    const prevWeek = swapTeamsWeekEl.value ? Number(swapTeamsWeekEl.value) : null;
    swapTeamsWeekEl.innerHTML = weeks.map((week) => `<option value="${week}">Week ${week}</option>`).join("");
    if (weeks.includes(prevWeek)) swapTeamsWeekEl.value = prevWeek;

    const teamOptions = [...teamsByUid.entries()]
      .filter(([, team]) => !team.hidden)
      .sort(([, a], [, b]) => (a.teamName || "").localeCompare(b.teamName || ""))
      .map(([uid, team]) => `<option value="${escapeHtml(uid)}">${escapeHtml(team.teamName || "Unknown team")}</option>`)
      .join("");
    const prevA = swapTeamsAEl.value;
    const prevB = swapTeamsBEl.value;
    swapTeamsAEl.innerHTML = teamOptions;
    swapTeamsBEl.innerHTML = teamOptions;
    if (teamsByUid.has(prevA)) swapTeamsAEl.value = prevA;
    if (teamsByUid.has(prevB)) swapTeamsBEl.value = prevB;
  };

  async function swapTeamsInWeek() {
    const showMessage = (text, isError) => {
      swapTeamsMessageEl.hidden = false;
      swapTeamsMessageEl.className = `status${isError ? " error" : ""}`;
      swapTeamsMessageEl.textContent = text;
    };

    const week = Number(swapTeamsWeekEl.value);
    const uidA = swapTeamsAEl.value;
    const uidB = swapTeamsBEl.value;
    if (!week || !uidA || !uidB || uidA === uidB) {
      showMessage("Pick a week and two different teams.", true);
      return;
    }

    const affected = matchups.filter(
      (m) => m.week === week && [m.homeUid, m.awayUid].some((uid) => uid === uidA || uid === uidB)
    );
    if (!affected.length) {
      showMessage(`Neither team plays in Week ${week}.`, true);
      return;
    }
    if (affected.some((m) => [m.homeUid, m.awayUid].includes(uidA) && [m.homeUid, m.awayUid].includes(uidB))) {
      showMessage(`${teamName(uidA)} and ${teamName(uidB)} play each other in Week ${week}, so there's nothing to swap.`, true);
      return;
    }
    if (affected.some((m) => m.status === "final")) {
      showMessage("One of these games is already final, so it can't be changed.", true);
      return;
    }

    const swapUid = (uid) => (uid === uidA ? uidB : uid === uidB ? uidA : uid);
    const describe = (home, away) => `${teamName(home)} @ ${teamName(away)}`;
    const changes = affected.map((m) => ({
      m,
      homeUid: swapUid(m.homeUid),
      awayUid: swapUid(m.awayUid),
    }));
    const summary = changes
      .map(({ m, homeUid, awayUid }) => `${describe(m.homeUid, m.awayUid)}  ->  ${describe(homeUid, awayUid)}`)
      .join("\n");
    if (!window.confirm(`Week ${week} changes:\n\n${summary}\n\nSave these changes?`)) return;

    try {
      const batch = db.batch();
      changes.forEach(({ m, homeUid, awayUid }) => {
        batch.update(db.collection("matchups").doc(m.id), { homeUid, awayUid });
      });
      await batch.commit();
      showMessage(`Week ${week} updated: ${summary.replace(/\n/g, "; ")}`, false);
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  if (swapTeamsBtnEl) swapTeamsBtnEl.addEventListener("click", swapTeamsInWeek);

  async function generateSchedule() {
    const dateValue = startDateEl.value;
    if (!dateValue) {
      showGenerateMessage("Pick a start date first.", true);
      return;
    }
    const startDate = new Date(`${dateValue}T12:00:00`);
    if (startDate.getDay() !== 4) {
      showGenerateMessage("That date isn't a Thursday — pick the actual Thursday the season starts.", true);
      return;
    }

    if (hasFinalRegularGame()) {
      showGenerateMessage("A result has already been recorded - the schedule can no longer be regenerated.", true);
      return;
    }

    if (
      seasonState &&
      !window.confirm("A schedule already exists. Regenerating replaces every regular-season matchup. Continue?")
    ) {
      return;
    }

    try {
      const teamsSnapshot = await db.collection("teams").orderBy("createdAt").get();
      const uids = teamsSnapshot.docs.filter((doc) => !doc.data().hidden).map((doc) => doc.id);
      if (uids.length < 2) throw new Error("Need at least 2 teams to generate a schedule.");

      // Clear out any previously-generated regular-season matchups first -
      // a different team count can produce a different number of
      // matchups per week, which would otherwise leave stale leftover docs.
      const staleSnapshot = await db.collection("matchups").where("round", "==", "regular").get();
      const deleteBatch = db.batch();
      staleSnapshot.docs.forEach((doc) => deleteBatch.delete(doc.ref));
      if (staleSnapshot.docs.length) await deleteBatch.commit();

      const rrRounds = roundRobinRounds(uids);
      const batch = db.batch();

      for (let week = 1; week <= regularWeeks; week++) {
        const pairs = rrRounds[(week - 1) % rrRounds.length];
        const assigned = assignDays(pairs, week - 1);
        assigned.forEach(({ pair, day, time }, idx) => {
          const matchupId = `w${String(week).padStart(2, "0")}-m${idx + 1}`;
          batch.set(db.collection("matchups").doc(matchupId), {
            week,
            round: "regular",
            day,
            time,
            date: firebase.firestore.Timestamp.fromDate(kickoffDate(dateForDay(startDate, week, day), time)),
            homeUid: pair[0],
            awayUid: pair[1],
            homeScore: null,
            awayScore: null,
            winnerUid: null,
            driveSummary: "",
            shortSummary: "",
            status: "scheduled",
          });
        });
      }

      batch.set(db.collection("seasonState").doc("current"), {
        phase: "regular",
        startDate: firebase.firestore.Timestamp.fromDate(startDate),
        regularWeeks,
        playoffSeeds: null,
        currentWeek: 1,
      });

      await batch.commit();
    } catch (error) {
      showGenerateMessage(error.message, true);
    }
  }

  generateBtnEl.addEventListener("click", generateSchedule);

  // --- Standings ---

  const computeStandings = () => {
    const stats = new Map(
      [...teamsByUid.entries()]
        .filter(([, team]) => !team.hidden)
        .map(([uid, team]) => [
          uid,
          { uid, teamName: team.teamName, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 },
        ])
    );
    matchups
      .filter((m) => m.round === "regular" && m.status === "final")
      .forEach((m) => {
        const home = stats.get(m.homeUid);
        const away = stats.get(m.awayUid);
        if (!home || !away) return;
        home.pointsFor += m.homeScore;
        home.pointsAgainst += m.awayScore;
        away.pointsFor += m.awayScore;
        away.pointsAgainst += m.homeScore;
        if (m.winnerUid === m.homeUid) {
          home.wins++;
          away.losses++;
        } else if (m.winnerUid === m.awayUid) {
          away.wins++;
          home.losses++;
        }
      });
    return [...stats.values()].sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      return (b.pointsFor - b.pointsAgainst) - (a.pointsFor - a.pointsAgainst);
    });
  };

  const renderStandings = () => {
    if (!seasonState) {
      standingsCardEl.hidden = true;
      return;
    }
    standingsCardEl.hidden = false;
    const standings = computeStandings();
    standingsBodyEl.innerHTML = standings
      .map((s, i) => {
        const diff = s.pointsFor - s.pointsAgainst;
        const inPlayoffs = i < 8;
        return `<tr class="${inPlayoffs ? "standings-playoff-row" : ""}">
          <td class="standings-seed-cell">${i + 1}</td>
          <td class="standings-team-cell">${teamAvatarHtml(teamsByUid.get(s.uid), "team-avatar--sm")} ${escapeHtml(s.teamName || "Unnamed Team")}</td>
          <td>${s.wins}</td>
          <td>${s.losses}</td>
          <td>${s.pointsFor}</td>
          <td>${s.pointsAgainst}</td>
          <td>${diff > 0 ? "+" : ""}${diff}</td>
        </tr>`;
      })
      .join("");
  };

  // --- Weekly schedule rendering ---

  // A team's "week" of training isn't a fixed calendar block - a game
  // ends it. Since teams rotate through Thu/Sun/Mon, the gap between a
  // team's own two consecutive games varies (e.g. Thursday one week,
  // Sunday the next), so this looks up that team's actual previous game
  // relative to the matchup being rendered, not a season-week number.
  const previousMatchupFor = (uid, currentMatchup) => {
    if (!currentMatchup.date) return null;
    return (
      matchups
        .filter(
          (m) => (m.homeUid === uid || m.awayUid === uid) && m.date && m.date.toMillis() < currentMatchup.date.toMillis()
        )
        .sort((a, b) => b.date.toMillis() - a.date.toMillis())[0] || null
    );
  };

  // Everything a team trained strictly after their own previous game
  // through (and including) this matchup's date - a team's very first
  // game of the season has no lower bound. Shown as small item sprites
  // under that team's name, one icon per session, in the order trained.
  const trainingSinceLastGame = (uid, currentMatchup) => {
    if (!currentMatchup.date) return [];
    const prev = previousMatchupFor(uid, currentMatchup);
    const startMs = prev && prev.date ? prev.date.toMillis() : null;
    const endMs = currentMatchup.date.toMillis();
    return trainingLog
      .filter((log) => log.uid === uid)
      .filter((log) => {
        // loggedAt (the real click time) is what actually matters here - log.date
        // alone is just a calendar day, and every kickoff slot is after noon, so
        // using a noon fallback keeps pre-kickoff same-day training attributed to
        // that day's game while still letting real post-game timestamps roll over
        // to the next matchup's window.
        const logMs = log.loggedAt ? log.loggedAt.toMillis() : new Date(`${log.date}T12:00:00`).getTime();
        return (startMs === null || logMs > startMs) && logMs <= endMs;
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .flatMap((log) => log.types || []);
  };

  const trainingSpriteRow = (uid, currentMatchup) => {
    const icons = trainingSinceLastGame(uid, currentMatchup)
      .map((key) => trainingTypeByKey.get(key))
      .filter(Boolean)
      .map(
        (type) =>
          `<img class="matchup-training-sprite" src="${itemSpriteUrl(type.item)}" alt="${escapeHtml(type.label)}" title="${escapeHtml(type.label)}" loading="lazy" />`
      )
      .join("");
    return `<span class="matchup-training-row">${icons}</span>`;
  };

  const matchupTeamBlock = (uid, currentMatchup, won) => `
    <span class="matchup-team${won ? " winner" : ""}">
      ${teamAvatarHtml(teamsByUid.get(uid), "team-avatar--sm")}
      <span class="matchup-team-name">${escapeHtml(teamName(uid))}</span>
      ${trainingSpriteRow(uid, currentMatchup)}
    </span>
  `;

  const matchupLabel = (m) => {
    const homeWon = m.status === "final" && m.winnerUid === m.homeUid;
    const awayWon = m.status === "final" && m.winnerUid === m.awayUid;
    return `${matchupTeamBlock(m.homeUid, m, homeWon)} @ ${matchupTeamBlock(m.awayUid, m, awayWon)}`;
  };

  const roundLabel = (round) =>
    ({ regular: "Regular Season", quarterfinal: "Quarterfinal", semifinal: "Semifinal", pokebowl: "PokéBowl" }[round] || round);

  // Thursday Night Football, then the Sunday slate, then Monday Night
  // Football last - the order NFL weeks actually play in, not the order
  // matchup docs happened to be created in.
  const dayOrder = { thu: 0, sun: 1, mon: 2 };
  const dayLabel = { thu: "Thursday", sun: "Sunday", mon: "Monday" };
  const timeOrder = { "1:00 PM": 0, "4:00 PM": 1, "8:00 PM": 2 };

  const formatMatchupDate = (date) => {
    if (!date) return "";
    return date.toDate().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  // --- Admin export: both teams' rosters + training for one matchup, in a
  // single CSV, for feeding into an external results tool. ---

  const countByType = (typeKeys) => {
    const counts = new Map();
    typeKeys.forEach((key) => counts.set(key, (counts.get(key) || 0) + 1));
    return counts;
  };

  const csvField = (value) => {
    const str = String(value ?? "");
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csvRow = (values) => values.map(csvField).join(",") + "\r\n";

  const trainingTypeList = config.trainingTypes || [];

  // A stored streak only updates when a team trains, so it counts as 0 once
  // the team's last session is older than yesterday. A team that hasn't
  // trained yet today still has until the end of the day to keep it.
  const activeStreak = (training) => {
    const t = training || {};
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const pad = (n) => String(n).padStart(2, "0");
    const yesterdayKey = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
    return t.lastTrainedDate && t.lastTrainedDate >= yesterdayKey ? t.currentStreak || 0 : 0;
  };

  const teamCsvSection = (uid, label, currentMatchup) => {
    const team = teamsByUid.get(uid) || {};
    const training = team.training || {};
    const seasonCounts = countByType(trainingLog.filter((log) => log.uid === uid).flatMap((log) => log.types || []));
    const sinceLastCounts = countByType(trainingSinceLastGame(uid, currentMatchup));

    let csv = "";
    csv += csvRow([`${label} Team`, team.teamName || "Unnamed Team"]);
    csv += csvRow(["Training Streak (days)", activeStreak(training)]);
    csv += csvRow(["Bonus Sessions Banked", training.bonusSessionsAvailable || 0]);
    csv += "\r\n";

    csv += csvRow(["Training Since Last Game", "Count"]);
    trainingTypeList.forEach((type) => (csv += csvRow([type.label, sinceLastCounts.get(type.key) || 0])));
    csv += "\r\n";

    csv += csvRow(["Training Totals (Season)", "Count"]);
    trainingTypeList.forEach((type) => (csv += csvRow([type.label, seasonCounts.get(type.key) || 0])));
    csv += "\r\n";

    csv += csvRow(["Roster Position", "Pokemon ID", "Pokemon Name"]);
    (config.pokemonPositions || []).forEach((position) => {
      const pick = (team.slots || {})[position];
      csv += csvRow([position, pick ? pick.pokemonId : "", pick ? pick.pokemonName : ""]);
    });
    return csv;
  };

  const exportMatchupCsv = async (matchup) => {
    // The page only keeps recent training loaded, but the export has season
    // totals - so get the full log first, and never export a partial one.
    try {
      const snapshot = await db.collection("trainingLog").get({ source: "server" });
      trainingLog = snapshot.docs.map((doc) => doc.data());
    } catch (error) {
      window.alert(`Export failed: ${error.message}`);
      return;
    }
    let csv = "";
    const exportWeekMatchups = matchups.filter((m) => m.week === matchup.week);
    csv += csvRow(["Matchup", `Week ${matchup.week} - ${dayLabel[matchup.day] || matchup.day}, ${formatMatchupDate(matchup.date)} - ${matchupTime(matchup, exportWeekMatchups)}`]);
    csv += csvRow(["Home Team", teamName(matchup.homeUid)]);
    csv += csvRow(["Away Team", teamName(matchup.awayUid)]);
    csv += "\r\n";
    csv += teamCsvSection(matchup.homeUid, "Home", matchup);
    csv += "\r\n";
    csv += teamCsvSection(matchup.awayUid, "Away", matchup);

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const safeName = `week${matchup.week}-${teamName(matchup.homeUid)}-vs-${teamName(matchup.awayUid)}`
      .replace(/[^a-z0-9]+/gi, "-")
      .toLowerCase();
    link.download = `${safeName}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // --- Admin kickoff snapshot controls (Snapshot now / Re-snapshot /
  // Download snapshot) - the snapshot itself is generated and stored by
  // Cloud Functions (functions/src/snapshotGenerator.js, kept in lockstep
  // with exportMatchupCsv above), these just trigger/read it. ---

  const runSnapshotNow = async (matchupId, btn) => {
    btn.disabled = true;
    try {
      await functionsClient.httpsCallable("snapshotNow")({ matchupId });
    } catch (error) {
      window.alert(`Snapshot failed: ${error.message}`);
    } finally {
      btn.disabled = false;
    }
  };

  const runResnapshot = async (matchupId, btn) => {
    if (
      !window.confirm(
        "Replace the existing snapshot with a fresh one? The old snapshot stays in its history, but anything reading the snapshot from now on - including the results connector - sees the new one."
      )
    ) {
      return;
    }
    btn.disabled = true;
    try {
      await functionsClient.httpsCallable("resnapshot")({ matchupId });
    } catch (error) {
      window.alert(`Re-snapshot failed: ${error.message}`);
    } finally {
      btn.disabled = false;
    }
  };

  const downloadSnapshot = async (matchupId) => {
    try {
      const doc = await db.collection("matchupSnapshots").doc(matchupId).get();
      if (!doc.exists) {
        window.alert("No snapshot found for this matchup.");
        return;
      }
      const blob = new Blob([doc.data().snapshotText || ""], { type: "text/plain;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `snapshot-${matchupId}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      window.alert(`Download failed: ${error.message}`);
    }
  };

  // --- Admin "Export All Box Scores": every matchup, every week, in one
  // JSON file - same {home, away} shape you'd paste into a single game's
  // box score box, so this round-trips cleanly (back into this site, or
  // into anything else that reads that same format). Games with no box
  // score yet still get a row (boxScore: null), so it's also a quick way
  // to see what's missing. ---

  const exportAllBoxScoresJson = () => {
    const matchupMillis = (m) => (m.date && m.date.toMillis ? m.date.toMillis() : 0);
    const data = [...matchups]
      .sort((a, b) => a.week - b.week || matchupMillis(a) - matchupMillis(b) || a.id.localeCompare(b.id))
      .map((m) => {
        const box = boxScoresByMatchupId.get(m.id);
        return {
          week: m.week,
          round: m.round,
          matchupId: m.id,
          status: m.status,
          awayTeam: teamName(m.awayUid),
          homeTeam: teamName(m.homeUid),
          awayUid: m.awayUid,
          homeUid: m.homeUid,
          awayScore: m.awayScore ?? null,
          homeScore: m.homeScore ?? null,
          boxScore: box ? { home: box.home || [], away: box.away || [] } : null,
        };
      });

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const today = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    link.href = url;
    link.download = `pokeball-box-scores-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  if (exportBoxScoresBtnEl) {
    exportBoxScoresBtnEl.addEventListener("click", () => {
      exportAllBoxScoresJson();
      exportBoxScoresMessageEl.hidden = false;
      exportBoxScoresMessageEl.className = "status";
      exportBoxScoresMessageEl.textContent = "Exported.";
    });
  }

  // --- Player of the Week ---
  // One pick per week, stored on seasonState/current as
  // playerOfTheWeek.{week} (admin-write, everyone-read, same as the rest of
  // the season state). The pick points at a box score entry (matchup +
  // home/away side + slot), and its stat line is read from that box score
  // live, so editing the box score later updates the stat line too.

  const pokemonSpriteUrl = (pokemonId) =>
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemonId}.png`;

  // "Mr. Mime" / "mr-mime" / "MR MIME" all become "mr-mime" (PokeAPI style).
  const normalizePokemonName = (name) =>
    String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

  const playerOfTheWeekFor = (week) => (seasonState && seasonState.playerOfTheWeek && seasonState.playerOfTheWeek[week]) || null;

  // Every Pokemon that appears in a saved box score for this week's games.
  const potwCandidates = (week) => {
    const seen = new Set();
    const candidates = [];
    matchups
      .filter((m) => m.week === week)
      .forEach((m) => {
        const box = boxScoresByMatchupId.get(m.id);
        if (!box) return;
        ["home", "away"].forEach((side) => {
          const uid = side === "home" ? m.homeUid : m.awayUid;
          (box[side] || []).forEach((entry) => {
            if (!entry || !entry.pokemonName) return;
            const key = `${m.id}|${side}|${entry.slot}|${normalizePokemonName(entry.pokemonName)}`;
            if (seen.has(key)) return;
            seen.add(key);
            candidates.push({ matchupId: m.id, side, uid, slot: entry.slot, pokemonName: entry.pokemonName });
          });
        });
      });
    return candidates.sort((a, b) => a.pokemonName.localeCompare(b.pokemonName));
  };

  const potwBoxEntry = (potw) => {
    const box = potw && boxScoresByMatchupId.get(potw.matchupId);
    const entries = ((box && box[potw.side]) || []).filter(Boolean);
    const key = normalizePokemonName(potw.pokemonName);
    return (
      entries.find((e) => e.slot === potw.slot && normalizePokemonName(e.pokemonName) === key) ||
      entries.find((e) => normalizePokemonName(e.pokemonName) === key) ||
      null
    );
  };

  const potwStatLine = (potw) => {
    const entry = potwBoxEntry(potw);
    return entry ? formatBoxScoreStatLine(entry.slot, entry.stats) : "Box score not available";
  };

  const potwSpriteHtml = (potw, cls) =>
    potw.pokemonId
      ? `<img class="${cls}" src="${pokemonSpriteUrl(potw.pokemonId)}" alt="${escapeHtml(potw.pokemonName)}" loading="lazy" />`
      : `<span class="${cls} potw-sprite-placeholder">?</span>`;

  // Shown inside the week's header row, so it's visible while collapsed.
  const potwCollapsedHtml = (potw) => `
    <span class="potw-collapsed">
      ${potwSpriteHtml(potw, "potw-sprite")}
      <span class="potw-text">
        <span class="potw-label">Player of the Week</span>
        <span class="potw-name">${escapeHtml(potw.pokemonName)}</span>
        <span class="potw-stats">${escapeHtml(potw.slot || "")}${potw.slot ? " · " : ""}${escapeHtml(potwStatLine(potw))}</span>
      </span>
    </span>`;

  // Shown at the top of the expanded week, with the write-up.
  const potwExpandedHtml = (potw) => `
    <div class="card potw-card">
      ${potwSpriteHtml(potw, "potw-sprite potw-sprite--lg")}
      <div class="potw-text">
        <span class="potw-label">Player of the Week</span>
        <span class="potw-name">${escapeHtml(potw.pokemonName)}</span>
        <span class="potw-stats">${escapeHtml(potw.slot || "")}${potw.slot ? " · " : ""}${escapeHtml(teamName(potw.uid))} · ${escapeHtml(potwStatLine(potw))}</span>
        ${potw.writeUp ? `<p class="potw-writeup">${escapeHtml(potw.writeUp).replace(/\n/g, "<br>")}</p>` : ""}
      </div>
    </div>`;

  // Sprite lookup: rosters first (they carry the PokeAPI id), then the full
  // PokeAPI list, shared with the other pages' localStorage cache.
  let pokemonListPromise = null;
  const fetchPokemonList = () => {
    if (pokemonListPromise) return pokemonListPromise;
    pokemonListPromise = (async () => {
      const cacheKey = "pokedex:list:v1";
      const ttl = config.pokemonListCacheTtlMs || 30 * 24 * 60 * 60 * 1000;
      try {
        const parsed = JSON.parse(localStorage.getItem(cacheKey) || "null");
        if (parsed && Date.now() - parsed.fetchedAt <= ttl) return parsed.data;
      } catch (error) {
        // Fall through to the network.
      }
      const apiBase = config.pokeApiBaseUrl || "https://pokeapi.co/api/v2";
      const response = await fetch(`${apiBase}/pokemon?limit=1025`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Unable to load Pokédex list (${response.status})`);
      const payload = await response.json();
      const list = payload.results
        .map((entry) => {
          const match = entry.url.match(/\/pokemon\/(\d+)\/?$/);
          return match ? { id: Number(match[1]), name: entry.name } : null;
        })
        .filter(Boolean);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ fetchedAt: Date.now(), data: list }));
      } catch (error) {
        // Non-fatal.
      }
      return list;
    })();
    pokemonListPromise.catch(() => (pokemonListPromise = null));
    return pokemonListPromise;
  };

  const resolvePokemonId = async (pokemonName) => {
    const key = normalizePokemonName(pokemonName);
    for (const team of teamsByUid.values()) {
      const pick = Object.values(team.slots || {}).find((p) => p && normalizePokemonName(p.pokemonName) === key);
      if (pick && pick.pokemonId) return Number(pick.pokemonId);
    }
    try {
      const list = await fetchPokemonList();
      const match = list.find((p) => p.name === key) || list.find((p) => p.name.startsWith(`${key}-`));
      return match ? match.id : null;
    } catch (error) {
      return null;
    }
  };

  let potwWeek = null;
  let potwSelection = null;

  const showPotwMessage = (text, isError) => {
    potwMessageEl.hidden = false;
    potwMessageEl.className = `status${isError ? " error" : ""}`;
    potwMessageEl.textContent = text;
  };

  const candidateLabel = (c) => `${c.pokemonName} (${c.slot}, ${teamName(c.uid)})`;

  const setPotwSelection = (candidate) => {
    potwSelection = candidate;
    potwSaveBtnEl.disabled = !candidate;
    potwSelectedEl.hidden = !candidate;
    potwSelectedEl.className = "status";
    potwSelectedEl.textContent = candidate ? `Selected: ${candidateLabel(candidate)}` : "";
  };

  const renderPotwSuggestions = () => {
    const candidates = potwCandidates(potwWeek);
    const term = normalizePokemonName(potwSearchEl.value);
    if (!candidates.length) {
      potwSuggestionsEl.innerHTML = `<p class="status error">No box scores are saved for Week ${potwWeek} yet. Add box scores first.</p>`;
      return;
    }
    // Typing changes the pick - it's only valid again once one is chosen,
    // or the text exactly matches exactly one Pokemon from this week.
    const exact = candidates.filter((c) => normalizePokemonName(c.pokemonName) === term);
    if (!potwSelection || normalizePokemonName(potwSelection.pokemonName) !== term) {
      setPotwSelection(exact.length === 1 ? exact[0] : null);
    }
    if (!term) {
      potwSuggestionsEl.innerHTML = "";
      return;
    }
    const matches = candidates.filter((c) => normalizePokemonName(c.pokemonName).includes(term)).slice(0, 12);
    if (!matches.length) {
      potwSuggestionsEl.innerHTML = `<p class="status error">No Pokémon named "${escapeHtml(potwSearchEl.value)}" played in Week ${potwWeek}.</p>`;
      return;
    }
    potwSuggestionsEl.innerHTML = matches
      .map(
        (c, i) =>
          `<button type="button" class="potw-suggestion" data-index="${i}">${escapeHtml(candidateLabel(c))}</button>`
      )
      .join("");
    potwSuggestionsEl.querySelectorAll(".potw-suggestion").forEach((btn) => {
      btn.addEventListener("click", () => {
        const candidate = matches[Number(btn.dataset.index)];
        potwSearchEl.value = candidate.pokemonName;
        setPotwSelection(candidate);
        potwSuggestionsEl.innerHTML = "";
      });
    });
  };

  const openPotwModal = (week) => {
    potwWeek = week;
    const existing = playerOfTheWeekFor(week);
    potwModalTitleEl.textContent = `Week ${week}`;
    potwMessageEl.hidden = true;
    potwSearchEl.value = existing ? existing.pokemonName : "";
    potwWriteupEl.value = existing ? existing.writeUp || "" : "";
    potwRemoveBtnEl.hidden = !existing;
    const current = existing
      ? potwCandidates(week).find(
          (c) => c.matchupId === existing.matchupId && c.side === existing.side && c.slot === existing.slot
        ) || null
      : null;
    setPotwSelection(current);
    potwSuggestionsEl.innerHTML = "";
    if (!potwCandidates(week).length) renderPotwSuggestions();
    potwModalEl.hidden = false;
    potwSearchEl.focus();
  };

  const closePotwModal = () => {
    potwModalEl.hidden = true;
    potwWeek = null;
    setPotwSelection(null);
  };

  async function savePlayerOfTheWeek() {
    if (!potwSelection || potwWeek === null) {
      showPotwMessage("Pick a Pokémon from the list first.", true);
      return;
    }
    const writeUp = potwWriteupEl.value.trim();
    if (!writeUp) {
      showPotwMessage("Add a write-up.", true);
      return;
    }
    const week = potwWeek;
    const selection = potwSelection;
    potwSaveBtnEl.disabled = true;
    potwSaveBtnEl.textContent = "Saving…";
    // Never let the sprite lookup hold the save up - after a few seconds,
    // save without a sprite rather than leave the dialog hanging.
    const pokemonId = await Promise.race([
      resolvePokemonId(selection.pokemonName),
      new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
    const write = db
      .collection("seasonState")
      .doc("current")
      .set(
        {
          playerOfTheWeek: {
            [week]: {
              pokemonName: selection.pokemonName,
              pokemonId: pokemonId || null,
              slot: selection.slot,
              uid: selection.uid,
              matchupId: selection.matchupId,
              side: selection.side,
              writeUp,
              updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            },
          },
        },
        { merge: true }
      );
    // Firestore shows the change on the page straight away; its promise
    // only resolves once the server confirms, which can lag. Close now
    // rather than waiting on that, and only speak up if it fails.
    potwSaveBtnEl.textContent = "Save";
    closePotwModal();
    write.catch((error) => {
      window.alert(`Couldn't save the Week ${week} Player of the Week: ${error.message}`);
    });
  }

  async function removePlayerOfTheWeek() {
    if (potwWeek === null) return;
    if (!window.confirm(`Remove the Week ${potwWeek} Player of the Week?`)) return;
    const week = potwWeek;
    const write = db
      .collection("seasonState")
      .doc("current")
      .update({ [`playerOfTheWeek.${week}`]: firebase.firestore.FieldValue.delete() });
    closePotwModal();
    write.catch((error) => {
      window.alert(`Couldn't remove the Week ${week} Player of the Week: ${error.message}`);
    });
  }

  if (potwModalEl) {
    let potwSearchTimeout = null;
    potwSearchEl.addEventListener("input", () => {
      clearTimeout(potwSearchTimeout);
      potwSearchTimeout = setTimeout(renderPotwSuggestions, 120);
    });
    // Enter in the search box would otherwise submit the form and reload.
    document.getElementById("potw-form").addEventListener("submit", (event) => event.preventDefault());
    potwSaveBtnEl.addEventListener("click", savePlayerOfTheWeek);
    potwRemoveBtnEl.addEventListener("click", removePlayerOfTheWeek);
    potwCancelBtnEl.addEventListener("click", closePotwModal);
    document.getElementById("potw-close-btn").addEventListener("click", closePotwModal);
    // Clicking the dimmed backdrop (outside the panel) or pressing Escape
    // closes it too.
    potwModalEl.addEventListener("click", (event) => {
      if (event.target === potwModalEl) closePotwModal();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !potwModalEl.hidden) closePotwModal();
    });
  }

  // Which weeks the viewer has opened or closed, so a live update (a new
  // result, a Player of the Week save) doesn't snap every week back to
  // the default. Weeks the viewer hasn't touched follow the default.
  const weekOpenOverrides = new Map();

  // Same problem, one level down: a live update from ANY manager's action
  // (declaring a different game, saving a box score, anything that
  // touches matchups/boxScores) re-runs renderWeeks() for everyone, which
  // would otherwise snap an open Drive Summary/Box Score back closed
  // while someone's mid-read. Keyed by "<matchupId>:drive"/"<matchupId>:box".
  const matchupSectionOpenOverrides = new Map();

  // The week that should start expanded - the earliest regular-season
  // week with a game not yet final, or (once the whole regular season is
  // done) whichever week is highest, so an in-progress playoff round
  // starts open instead of everything collapsing once week 13 finishes.
  const currentWeekForDisplay = () => {
    const unplayed = matchups.filter((m) => m.round === "regular" && m.status !== "final");
    if (unplayed.length) return Math.min(...unplayed.map((m) => m.week));
    const allWeeks = matchups.map((m) => m.week);
    return allWeeks.length ? Math.max(...allWeeks) : null;
  };

  const renderWeeks = () => {
    if (!matchups.length) {
      weeksEl.innerHTML = "";
      return;
    }
    const byWeek = new Map();
    matchups.forEach((m) => {
      if (!byWeek.has(m.week)) byWeek.set(m.week, []);
      byWeek.get(m.week).push(m);
    });
    const weeks = [...byWeek.keys()].sort((a, b) => a - b);
    const currentWeek = currentWeekForDisplay();

    weeksEl.innerHTML = weeks
      .map((week) => {
        const rawWeekMatchups = byWeek.get(week);
        const weekMatchups = rawWeekMatchups
          .slice()
          .sort(
            (a, b) =>
              (dayOrder[a.day] ?? 99) - (dayOrder[b.day] ?? 99) ||
              (timeOrder[matchupTime(a, rawWeekMatchups)] ?? 99) - (timeOrder[matchupTime(b, rawWeekMatchups)] ?? 99) ||
              a.id.localeCompare(b.id)
          );
        const heading =
          weekMatchups[0].round === "regular"
            ? `Week ${week}`
            : `${roundLabel(weekMatchups[0].round)} (Week ${week})`;
        const cards = weekMatchups
          .map((m) => {
            const scoreText = m.status === "final" ? `${m.homeScore} – ${m.awayScore}` : "";
            const declareBtn =
              isAdmin() && m.status === "scheduled"
                ? `<button type="button" class="btn btn-secondary result-open-btn" data-id="${m.id}">Declare Result</button>`
                : m.status === "final" && isAdmin()
                ? `<button type="button" class="btn btn-secondary result-open-btn" data-id="${m.id}">Edit Result</button>`
                : "";
            const exportBtn = isAdmin()
              ? `<button type="button" class="btn btn-secondary export-matchup-btn" data-id="${m.id}">Export</button>`
              : "";
            // Mirrors the Export button's admin-only gating - the snapshot
            // itself is immutable once taken, these three controls are
            // just "make one exist" / "replace it" / "see what's in it".
            const snapshotBadge = isAdmin()
              ? m.hasSnapshot
                ? `<span class="matchup-snapshot-badge${m.snapshotLate ? " matchup-snapshot-badge--late" : ""}">${
                    m.snapshotSource === "manual" ? "Manual" : "Auto"
                  } snapshot${m.snapshotAt ? ` @ ${m.snapshotAt.toDate().toLocaleString()}` : ""}${m.snapshotLate ? " (late)" : ""}</span>`
                : `<span class="matchup-snapshot-badge matchup-snapshot-badge--none">No snapshot yet</span>`
              : "";
            const snapshotBtns = isAdmin()
              ? m.hasSnapshot
                ? `<button type="button" class="btn btn-secondary snapshot-resnapshot-btn" data-id="${m.id}">Re-snapshot</button>
                   <button type="button" class="btn btn-secondary snapshot-download-btn" data-id="${m.id}">Download snapshot</button>`
                : `<button type="button" class="btn btn-secondary snapshot-now-btn" data-id="${m.id}">Snapshot now</button>`
              : "";
            // Grouped onto their own full-width row (like matchup-summary
            // below) instead of sitting as loose items in the card's own
            // space-between row, which spaced them unevenly against the
            // day/teams/score/declare/export items.
            const snapshotRow = isAdmin() ? `<div class="matchup-snapshot-row">${snapshotBadge}${snapshotBtns}</div>` : "";
            const summaryLine = m.status === "final" && m.shortSummary
              ? `<p class="matchup-summary">${escapeHtml(m.shortSummary)}</p>`
              : "";

            const driveOpen = matchupSectionOpenOverrides.get(`${m.id}:drive`) || false;
            const driveSummaryHtml = m.status === "final" && m.driveSummary
              ? `
                <details class="roster-set matchup-expand" data-id="${m.id}" data-kind="drive"${driveOpen ? " open" : ""}>
                  <summary class="roster-set-title">Drive Summary</summary>
                  <div class="roster-set-group"><p>${escapeHtml(m.driveSummary).replace(/\n/g, "<br>")}</p></div>
                </details>
              `
              : "";

            const box = m.status === "final" ? boxScoresByMatchupId.get(m.id) : null;
            const boxOpen = matchupSectionOpenOverrides.get(`${m.id}:box`) || false;
            const boxScoreHtml = box
              ? `
                <details class="roster-set matchup-expand" data-id="${m.id}" data-kind="box"${boxOpen ? " open" : ""}>
                  <summary class="roster-set-title">Box Score</summary>
                  <div class="roster-set-group">
                    <div class="box-score-sides">${boxScoreSideTableHtml(teamsByUid.get(m.homeUid), box.home)}${boxScoreSideTableHtml(teamsByUid.get(m.awayUid), box.away)}</div>
                  </div>
                </details>
              `
              : "";

            return `<div class="card matchup-card">
                      <span class="matchup-day">${dayLabel[m.day] || m.day}, ${formatMatchupDate(m.date)} — ${escapeHtml(matchupTime(m, weekMatchups))}</span>
                      <span class="matchup-teams">${matchupLabel(m)}</span>
                      <span class="matchup-score">${scoreText}</span>
                      ${declareBtn}
                      ${exportBtn}
                      ${snapshotRow}
                      ${summaryLine}
                      ${driveSummaryHtml}
                      ${boxScoreHtml}
                    </div>`;
          })
          .join("");
        const gameCount = weekMatchups.length;
        const potw = playerOfTheWeekFor(week);
        const potwBtn = isAdmin()
          ? `<button type="button" class="btn btn-secondary potw-open-btn" data-week="${week}">${potw ? "Edit" : "Upload"} Player of the Week</button>`
          : "";
        const isOpen = weekOpenOverrides.has(week) ? weekOpenOverrides.get(week) : week === currentWeek;
        return `
          <details class="roster-set week-collapse" data-week="${week}"${isOpen ? " open" : ""}>
            <summary class="roster-set-title">${escapeHtml(heading)}<span class="roster-set-count">${gameCount} game${gameCount === 1 ? "" : "s"}</span>${potwBtn}${potw ? potwCollapsedHtml(potw) : ""}</summary>
            <div class="roster-set-group">${potw ? potwExpandedHtml(potw) : ""}${cards}</div>
          </details>
        `;
      })
      .join("");

    weeksEl.querySelectorAll(".week-collapse").forEach((detailsEl) => {
      detailsEl.addEventListener("toggle", () => {
        weekOpenOverrides.set(Number(detailsEl.dataset.week), detailsEl.open);
        syncTrainingLog();
      });
    });
    weeksEl.querySelectorAll(".matchup-expand").forEach((detailsEl) => {
      detailsEl.addEventListener("toggle", () => {
        matchupSectionOpenOverrides.set(`${detailsEl.dataset.id}:${detailsEl.dataset.kind}`, detailsEl.open);
      });
    });
    weeksEl.querySelectorAll(".potw-open-btn").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        // The button lives inside the week's <summary> - don't let the
        // click also expand/collapse the week.
        event.preventDefault();
        event.stopPropagation();
        openPotwModal(Number(btn.dataset.week));
      });
    });
    weeksEl.querySelectorAll(".result-open-btn").forEach((btn) => {
      btn.addEventListener("click", () => openResultModal(btn.dataset.id));
    });
    weeksEl.querySelectorAll(".export-matchup-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const matchup = matchups.find((m) => m.id === btn.dataset.id);
        if (matchup) exportMatchupCsv(matchup);
      });
    });
    weeksEl.querySelectorAll(".snapshot-now-btn").forEach((btn) => {
      btn.addEventListener("click", () => runSnapshotNow(btn.dataset.id, btn));
    });
    weeksEl.querySelectorAll(".snapshot-resnapshot-btn").forEach((btn) => {
      btn.addEventListener("click", () => runResnapshot(btn.dataset.id, btn));
    });
    weeksEl.querySelectorAll(".snapshot-download-btn").forEach((btn) => {
      btn.addEventListener("click", () => downloadSnapshot(btn.dataset.id));
    });
  };

  // --- Declare result modal ---

  let pendingMatchupId = null;

  const showResultMessage = (text, isError) => {
    resultMessageEl.hidden = false;
    resultMessageEl.className = `status${isError ? " error" : ""}`;
    resultMessageEl.textContent = text;
  };

  const rosterInjuryChecklist = (uid, label) => {
    const team = teamsByUid.get(uid);
    const slots = (team && team.slots) || {};
    const entries = Object.entries(slots).filter(([, pick]) => pick);
    if (!entries.length) return `<p>${escapeHtml(label)}: no filled roster slots.</p>`;
    return `<p style="margin-top:0.75rem;"><strong>${escapeHtml(label)}</strong></p>
      <div class="injury-checklist">
        ${entries
          .map(
            ([slot, pick]) =>
              `<label><input type="checkbox" data-uid="${uid}" data-slot="${escapeHtml(slot)}" /> ${escapeHtml(pick.pokemonName)} (${escapeHtml(slot)})</label>`
          )
          .join("")}
      </div>`;
  };

  const openResultModal = (matchupId) => {
    const matchup = matchups.find((m) => m.id === matchupId);
    if (!matchup) return;
    pendingMatchupId = matchupId;
    // Standard sports "@" order (away @ home) - the opposite order from
    // the Schedule page's own matchup cards, which deliberately stay
    // homeUid-first (see matchupLabel). This title is what admins and
    // whatever generates box score JSON actually read to decide which
    // lineup goes in "home" vs "away", so it's the one place where
    // reading "@" the normal way needs to give the right answer.
    resultTitleEl.textContent = `${teamName(matchup.awayUid)} @ ${teamName(matchup.homeUid)}`;
    resultHomeLabelEl.textContent = `${teamName(matchup.homeUid)} score`;
    resultAwayLabelEl.textContent = `${teamName(matchup.awayUid)} score`;
    resultHomeScoreEl.value = matchup.homeScore ?? "";
    resultAwayScoreEl.value = matchup.awayScore ?? "";
    resultDriveSummaryEl.value = matchup.driveSummary || "";
    resultShortSummaryEl.value = matchup.shortSummary || "";
    resultMessageEl.hidden = true;
    resultInjuryAreaEl.innerHTML =
      rosterInjuryChecklist(matchup.homeUid, teamName(matchup.homeUid)) +
      rosterInjuryChecklist(matchup.awayUid, teamName(matchup.awayUid));
    resultModalEl.hidden = false;

    boxScoreMessageEl.hidden = true;
    boxScoreInputEl.value = "Loading existing box score (if any)…";
    boxScoreInputEl.disabled = true;
    db.collection("boxScores")
      .doc(matchupId)
      .get()
      .then((doc) => {
        if (pendingMatchupId !== matchupId) return; // modal moved on to a different game
        boxScoreInputEl.disabled = false;
        boxScoreInputEl.value = doc.exists ? JSON.stringify({ home: doc.data().home, away: doc.data().away }, null, 2) : "";
      })
      .catch(() => {
        if (pendingMatchupId !== matchupId) return;
        boxScoreInputEl.disabled = false;
        boxScoreInputEl.value = "";
      });
  };

  const closeResultModal = () => {
    resultModalEl.hidden = true;
    pendingMatchupId = null;
  };

  resultCancelBtnEl.addEventListener("click", closeResultModal);

  async function submitResult() {
    if (!pendingMatchupId) return;
    const matchup = matchups.find((m) => m.id === pendingMatchupId);
    if (!matchup) return;

    const homeScore = Number(resultHomeScoreEl.value);
    const awayScore = Number(resultAwayScoreEl.value);
    if (Number.isNaN(homeScore) || Number.isNaN(awayScore)) {
      showResultMessage("Enter both scores.", true);
      return;
    }
    // Playoff games go to overtime until someone wins - a tie would leave
    // the next round with no team to advance.
    if (matchup.round !== "regular" && homeScore === awayScore) {
      showResultMessage("Playoff games can't end in a tie - enter the final score after overtime.", true);
      return;
    }

    // Strict validation (functions/shared/boxScoreValidator.js) - same
    // check the results connector runs. Only when a box score actually
    // exists yet: declaring a result without one is still allowed, same
    // as always, since there's nothing to validate against.
    const boxDoc = await db.collection("boxScores").doc(pendingMatchupId).get();
    const box = boxDoc.exists ? boxDoc.data() : null;
    let warningsAcknowledged = false;
    if (box && window.BoxScoreValidator) {
      const snapshotDoc = await db.collection("matchupSnapshots").doc(pendingMatchupId).get();
      const roster = snapshotDoc.exists ? snapshotDoc.data().roster : undefined;
      const { errors, warnings } = window.BoxScoreValidator.validateBoxScore({
        boxScore: { home: box.home, away: box.away },
        homeScore,
        awayScore,
        round: matchup.round,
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
        warningsAcknowledged = true;
      }
    }

    const injured = [...resultInjuryAreaEl.querySelectorAll("input[type=checkbox]:checked")].map((input) => ({
      uid: input.dataset.uid,
      slot: input.dataset.slot,
    }));

    // functions/shared/resultCore.js - same write-plan computation the
    // results connector will use, so winner/bonus-session logic exists
    // in exactly one place. See the plan doc for why this is a shared
    // module instead of being duplicated in a Cloud Function.
    const plan = window.ResultCore.computeResultWritePlan({
      matchup: {
        week: matchup.week,
        round: matchup.round,
        homeUid: matchup.homeUid,
        awayUid: matchup.awayUid,
        homeScore: matchup.homeScore,
        awayScore: matchup.awayScore,
        winnerUid: matchup.winnerUid,
        status: matchup.status,
        bonusClearedFromWinner: matchup.bonusClearedFromWinner,
        resultVersion: matchup.resultVersion,
      },
      homeScore,
      awayScore,
      driveSummary: resultDriveSummaryEl.value.trim(),
      shortSummary: resultShortSummaryEl.value.trim(),
      injuredSlots: injured,
      teamBonusSessions: {
        [matchup.homeUid]: teamsByUid.get(matchup.homeUid)?.training?.bonusSessionsAvailable || 0,
        [matchup.awayUid]: teamsByUid.get(matchup.awayUid)?.training?.bonusSessionsAvailable || 0,
      },
      homeTeamName: teamName(matchup.homeUid),
      awayTeamName: teamName(matchup.awayUid),
    });

    try {
      const batch = db.batch();
      batch.update(db.collection("matchups").doc(pendingMatchupId), plan.matchupUpdate);
      Object.entries(plan.teamUpdates).forEach(([uid, fields]) => {
        batch.update(db.collection("teams").doc(uid), fields);
      });
      batch.set(db.collection("matchupResults").doc(pendingMatchupId).collection("versions").doc(String(plan.resultVersion)), {
        matchupId: pendingMatchupId,
        version: plan.resultVersion,
        homeScore,
        awayScore,
        driveSummary: plan.matchupUpdate.driveSummary,
        shortSummary: plan.matchupUpdate.shortSummary,
        boxScore: box ? { home: box.home, away: box.away } : null,
        postedAt: firebase.firestore.FieldValue.serverTimestamp(),
        postedVia: "admin_form",
        warningsAcknowledged,
      });
      if (plan.announceText) {
        batch.set(db.collection("chatMessages").doc(), {
          uid: auth.currentUser.uid,
          system: true,
          text: plan.announceText,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
      if (plan.announceText) notifyDiscord(plan.announceText);
      closeResultModal();
    } catch (error) {
      showResultMessage(error.message, true);
    }
  }

  resultSubmitBtnEl.addEventListener("click", submitResult);

  const showBoxScoreMessage = (text, isError) => {
    boxScoreMessageEl.hidden = false;
    boxScoreMessageEl.className = `status${isError ? " error" : ""}`;
    boxScoreMessageEl.textContent = text;
  };

  // Validates loosely on purpose - this is admin-pasted JSON from an LLM,
  // not user input needing strict defense. Just enough checking to catch a
  // malformed paste before it reaches Firestore: both sides present as
  // arrays, every entry has a slot that's a real non-bench position and a
  // pokemonName, and stats (if present) is a plain object.
  const validateBoxScoreSide = (side, label) => {
    if (!Array.isArray(side)) throw new Error(`"${label}" must be an array.`);
    const validSlots = config.pokemonPositions || [];
    const benchSlots = new Set((config.positionGroups && config.positionGroups.bench) || []);
    side.forEach((entry, i) => {
      if (!entry || typeof entry !== "object") throw new Error(`${label}[${i}] isn't an object.`);
      if (!entry.slot || !validSlots.includes(entry.slot)) throw new Error(`${label}[${i}] has an invalid "slot": ${entry.slot}`);
      if (benchSlots.has(entry.slot)) throw new Error(`${label}[${i}] is a bench slot (${entry.slot}) - only starters get box score stats.`);
      if (!entry.pokemonName) throw new Error(`${label}[${i}] is missing "pokemonName".`);
      if (entry.stats && typeof entry.stats !== "object") throw new Error(`${label}[${i}].stats must be an object.`);
    });
  };

  async function saveBoxScore() {
    if (!pendingMatchupId) return;
    const raw = boxScoreInputEl.value.trim();
    if (!raw) {
      showBoxScoreMessage("Paste the box score JSON first.", true);
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      showBoxScoreMessage(`Invalid JSON: ${error.message}`, true);
      return;
    }
    try {
      validateBoxScoreSide(parsed.home, "home");
      validateBoxScoreSide(parsed.away, "away");
    } catch (error) {
      showBoxScoreMessage(error.message, true);
      return;
    }
    try {
      await db.collection("boxScores").doc(pendingMatchupId).set({
        home: parsed.home,
        away: parsed.away,
        enteredAt: firebase.firestore.FieldValue.serverTimestamp(),
        enteredBy: auth.currentUser.uid,
      });
      showBoxScoreMessage("Box score saved.", false);
    } catch (error) {
      showBoxScoreMessage(error.message, true);
    }
  }

  if (boxScoreSaveBtnEl) boxScoreSaveBtnEl.addEventListener("click", saveBoxScore);

  // --- Playoffs ---

  const allFinal = (round) => {
    const roundMatchups = matchups.filter((m) => m.round === round);
    return roundMatchups.length > 0 && roundMatchups.every((m) => m.status === "final");
  };

  const winnersOf = (round) =>
    matchups
      .filter((m) => m.round === round)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((m) => m.winnerUid);

  async function generateQuarterfinals() {
    const teamsSnapshot = await db.collection("teams").orderBy("createdAt").get();
    const uidsWithData = teamsSnapshot.docs.filter((doc) => !doc.data().hidden).map((doc) => doc.id);
    if (uidsWithData.length < 8) {
      playoffAdminAreaEl.innerHTML = `<p class="status error">Need at least 8 teams to generate an 8-team playoff bracket.</p>`;
      return;
    }
    const standings = computeStandings();
    const seeds = standings.slice(0, 8).map((s) => s.uid);
    const pairs = [
      [seeds[0], seeds[7]],
      [seeds[1], seeds[6]],
      [seeds[2], seeds[5]],
      [seeds[3], seeds[4]],
    ];
    const startDate = seasonState.startDate.toDate();
    const assigned = assignDays(pairs, 0);
    const batch = db.batch();
    assigned.forEach(({ pair, day, time }, idx) => {
      batch.set(db.collection("matchups").doc(`w14-m${idx + 1}`), {
        week: 14,
        round: "quarterfinal",
        day,
        time,
        date: firebase.firestore.Timestamp.fromDate(kickoffDate(dateForDay(startDate, 14, day), time)),
        homeUid: pair[0],
        awayUid: pair[1],
        homeScore: null,
        awayScore: null,
        winnerUid: null,
        driveSummary: "",
        shortSummary: "",
        status: "scheduled",
      });
    });
    batch.set(db.collection("seasonState").doc("current"), { phase: "playoffs", playoffSeeds: seeds, currentWeek: 14 }, { merge: true });
    await batch.commit();
  }

  async function generateSemifinals() {
    // Quarterfinal winners in matchup order: 1v8, 2v7, 3v6, 4v5. A standard
    // bracket keeps the top two seeds apart until the PokéBowl.
    const winners = winnersOf("quarterfinal");
    const pairs = [[winners[0], winners[3]], [winners[1], winners[2]]];
    const startDate = seasonState.startDate.toDate();
    const assigned = assignDays(pairs, 0);
    const batch = db.batch();
    assigned.forEach(({ pair, day, time }, idx) => {
      batch.set(db.collection("matchups").doc(`w15-m${idx + 1}`), {
        week: 15,
        round: "semifinal",
        day,
        time,
        date: firebase.firestore.Timestamp.fromDate(kickoffDate(dateForDay(startDate, 15, day), time)),
        homeUid: pair[0],
        awayUid: pair[1],
        homeScore: null,
        awayScore: null,
        winnerUid: null,
        driveSummary: "",
        shortSummary: "",
        status: "scheduled",
      });
    });
    batch.set(db.collection("seasonState").doc("current"), { currentWeek: 15 }, { merge: true });
    await batch.commit();
  }

  async function generatePokeBowl() {
    const winners = winnersOf("semifinal");
    const startDate = seasonState.startDate.toDate();
    await db.collection("matchups").doc("w16-m1").set({
      week: 16,
      round: "pokebowl",
      day: "sun",
      time: "8:00 PM",
      date: firebase.firestore.Timestamp.fromDate(kickoffDate(dateForDay(startDate, 16, "sun"), "8:00 PM")),
      homeUid: winners[0],
      awayUid: winners[1],
      homeScore: null,
      awayScore: null,
      winnerUid: null,
      driveSummary: "",
      shortSummary: "",
      status: "scheduled",
    });
    await db.collection("seasonState").doc("current").set({ currentWeek: 16 }, { merge: true });
  }

  const renderPlayoffAdmin = () => {
    if (!isAdmin() || !seasonState) {
      playoffAdminCardEl.hidden = true;
      return;
    }
    let html = "";
    if (seasonState.phase === "regular" && allFinal("regular")) {
      html = `<button type="button" class="btn" id="gen-qf-btn">Generate Quarterfinals (top 8 seeds)</button>`;
    } else if (seasonState.phase === "playoffs" && matchups.some((m) => m.round === "quarterfinal") && allFinal("quarterfinal") && !matchups.some((m) => m.round === "semifinal")) {
      html = `<button type="button" class="btn" id="gen-sf-btn">Generate Semifinals</button>`;
    } else if (seasonState.phase === "playoffs" && matchups.some((m) => m.round === "semifinal") && allFinal("semifinal") && !matchups.some((m) => m.round === "pokebowl")) {
      html = `<button type="button" class="btn" id="gen-pb-btn">Generate PokéBowl</button>`;
    } else if (matchups.some((m) => m.round === "pokebowl") && allFinal("pokebowl")) {
      html = `<p>🏆 The season is complete! Champion: ${escapeHtml(teamName(matchups.find((m) => m.round === "pokebowl").winnerUid))}</p>`;
    } else {
      html = `<p class="status">Nothing to advance yet.</p>`;
    }
    playoffAdminCardEl.hidden = false;
    playoffAdminAreaEl.innerHTML = html;
    const qfBtn = document.getElementById("gen-qf-btn");
    if (qfBtn) qfBtn.addEventListener("click", generateQuarterfinals);
    const sfBtn = document.getElementById("gen-sf-btn");
    if (sfBtn) sfBtn.addEventListener("click", generateSemifinals);
    const pbBtn = document.getElementById("gen-pb-btn");
    if (pbBtn) pbBtn.addEventListener("click", generatePokeBowl);
  };

  const renderBracket = () => {
    const playoffMatchups = matchups.filter((m) => m.round !== "regular");
    if (!playoffMatchups.length) {
      bracketCardEl.hidden = true;
      return;
    }
    bracketCardEl.hidden = false;
    const rounds = ["quarterfinal", "semifinal", "pokebowl"];
    bracketAreaEl.innerHTML = rounds
      .map((round) => {
        const roundMatchups = playoffMatchups.filter((m) => m.round === round).sort((a, b) => a.id.localeCompare(b.id));
        if (!roundMatchups.length) return "";
        return `<div class="bracket-round">
          <h3 class="matchup-week-heading">${roundLabel(round)}</h3>
          ${roundMatchups
            .map(
              (m) => `<div class="card matchup-card">
                <span class="matchup-teams">${matchupLabel(m)}</span>
                <span class="matchup-score">${m.status === "final" ? `${m.homeScore} – ${m.awayScore}` : "TBD"}</span>
                ${isAdmin() ? `<button type="button" class="btn btn-secondary export-matchup-btn" data-id="${m.id}">Export</button>` : ""}
              </div>`
            )
            .join("")}
        </div>`;
      })
      .join("");

    bracketAreaEl.querySelectorAll(".export-matchup-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const matchup = matchups.find((m) => m.id === btn.dataset.id);
        if (matchup) exportMatchupCsv(matchup);
      });
    });
  };

  // --- Live listeners ---

  let unsubscribeTeams = null;
  let unsubscribeMatchups = null;
  let unsubscribeSeason = null;
  let unsubscribeTrainingLog = null;
  let unsubscribeBoxScores = null;

  const renderAll = () => {
    renderStandings();
    renderWeeks();
    renderPlayoffAdmin();
    renderBracket();
    if (isAdmin()) {
      renderSwapMatchupOptions();
      renderMoveMatchupOptions();
      renderSwapTeamsOptions();
    }
  };

  // Earliest training date that can count toward this game: the team's
  // previous game, minus two days so time zones can't clip anything.
  // "" (sorts before every date) means no previous game, so load it all.
  const trainingStartKey = (uid, matchup) => {
    const prev = previousMatchupFor(uid, matchup);
    if (!prev || !prev.date) return "";
    const d = prev.date.toDate();
    d.setDate(d.getDate() - 2);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  // Only loads training back to what the open weeks (and the bracket) show,
  // not the whole season. Opening an older week widens it.
  let trainingLogFrom = null;
  const syncTrainingLog = () => {
    if (!currentUser || !matchups.length) return;
    const currentWeek = currentWeekForDisplay();
    const isShown = (m) =>
      m.round !== "regular" || (weekOpenOverrides.has(m.week) ? weekOpenOverrides.get(m.week) : m.week === currentWeek);
    const from = matchups
      .filter((m) => m.date && isShown(m))
      .flatMap((m) => [m.homeUid, m.awayUid].filter(Boolean).map((uid) => trainingStartKey(uid, m)))
      .sort()[0];
    if (from === undefined || (trainingLogFrom !== null && from >= trainingLogFrom)) return;
    trainingLogFrom = from;
    if (unsubscribeTrainingLog) unsubscribeTrainingLog();
    unsubscribeTrainingLog = db
      .collection("trainingLog")
      .where("date", ">=", from)
      .onSnapshot(
        (snapshot) => {
          trainingLog = snapshot.docs.map((doc) => doc.data());
          renderAll();
        },
        (error) => window.leagueLoadError?.(error)
      );
  };

  const subscribe = () => {
    [unsubscribeTeams, unsubscribeMatchups, unsubscribeSeason, unsubscribeTrainingLog, unsubscribeBoxScores].forEach(
      (unsubscribe) => unsubscribe && unsubscribe()
    );
    unsubscribeTeams = unsubscribeMatchups = unsubscribeSeason = unsubscribeTrainingLog = unsubscribeBoxScores = null;
    trainingLogFrom = null;

    if (!currentUser) {
      statusEl.hidden = false;
      statusEl.className = "status";
      statusEl.innerHTML = `Sign in on the <a href="pokemon-league.html">League Home</a> page to view the schedule.`;
      generateCardEl.hidden = true;
      resetSeasonCardEl.hidden = true;
      exportBoxScoresCardEl.hidden = true;
      if (evalAdminCardEl) evalAdminCardEl.hidden = true;
      resetTrainingCardEl.hidden = true;
      swapMatchupDaysCardEl.hidden = true;
      if (moveMatchupCardEl) moveMatchupCardEl.hidden = true;
      if (swapTeamsCardEl) swapTeamsCardEl.hidden = true;
      standingsCardEl.hidden = true;
      playoffAdminCardEl.hidden = true;
      bracketCardEl.hidden = true;
      weeksEl.innerHTML = "";
      return;
    }

    statusEl.hidden = true;
    exportBoxScoresCardEl.hidden = !isAdmin();
    if (evalAdminCardEl) {
      evalAdminCardEl.hidden = !isAdmin();
      if (isAdmin() && !evalAdminLoaded) {
        evalAdminLoaded = true;
        loadEvalAdminList();
      }
    }
    resetTrainingCardEl.hidden = !isAdmin();
    swapMatchupDaysCardEl.hidden = !isAdmin();
    if (moveMatchupCardEl) moveMatchupCardEl.hidden = !isAdmin();
    if (swapTeamsCardEl) swapTeamsCardEl.hidden = !isAdmin();
    if (isAdmin() && trainingCutoffEl && !trainingCutoffEl.value) {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      trainingCutoffEl.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }

    unsubscribeTeams = db.collection("teams").onSnapshot(
      (snapshot) => {
        teamsByUid = new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
        renderAll();
      },
      (error) => window.leagueLoadError?.(error)
    );

    unsubscribeMatchups = db.collection("matchups").onSnapshot(
      (snapshot) => {
        matchups = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        syncTrainingLog();
        updateGenerateCardVisibility();
        renderAll();
      },
      (error) => window.leagueLoadError?.(error)
    );

    unsubscribeBoxScores = db.collection("boxScores").onSnapshot(
      (snapshot) => {
        boxScoresByMatchupId = new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
        renderAll();
      },
      (error) => window.leagueLoadError?.(error)
    );

    unsubscribeSeason = db
      .collection("seasonState")
      .doc("current")
      .onSnapshot(
        (doc) => {
          seasonState = doc.exists ? doc.data() : null;
          updateGenerateCardVisibility();
          if (generateBtnEl) generateBtnEl.textContent = seasonState ? "Regenerate Schedule" : "Generate Schedule";
          renderAll();
        },
        (error) => window.leagueLoadError?.(error)
      );
  };

  auth.onAuthStateChanged((user) => {
    currentUser = user;
    subscribe();
  });
})();
