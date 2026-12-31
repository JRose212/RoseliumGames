// Legendary Coach Draft - Draft Room only. The 8 Legendary coaches (and
// their buffs) are finalized and hand-picked, not voted on - that's what
// the retired pokemon-coach-vote.js used to do. Here, each manager
// privately ranks all 8 in preference order; once playoff seeds exist, the
// admin runs the draft (reverse-seed order - 8-seed picks first, 1-seed
// picks last, each team getting the highest remaining coach on their own
// list). Firestore collections: coachDraftRankings/{uid} (private, owner
// read/write), legendaryCoachDraft/current (public read, admin-function
// write only).
(function () {
  const config = window.siteConfig || {};
  if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") return;
  if (document.body.dataset.page !== "pokemon-draft") return;

  if (!firebase.apps.length) firebase.initializeApp(config.firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();
  const functionsClient = firebase.functions();

  // Pokedex-number order - keep in sync with firestore.rules'
  // validCoachRanking() and functions/src/legendaryCoachDraft.js's
  // DEFAULT_ORDER.
  const COACHES = [
    { id: 150, name: "Mewtwo", buffTitle: "Pressure", buffText: "Few can think straight when Mewtwo turns its gaze on them. Opponents feel the weight of its mind on every snap, and composure starts to slip." },
    { id: 151, name: "Mew", buffTitle: "Metronome", buffText: "Nobody, not even Mew, knows what comes next when that little finger starts to wag. Somehow, though, it always seems to work out in its favor." },
    { id: 249, name: "Lugia", buffTitle: "Guardian of the Deep", buffText: "Lugia rules the deep waters and keeps the storm at bay. Under its watch, the big waves break before they ever reach shore." },
    { id: 384, name: "Rayquaza", buffTitle: "Air Lock", buffText: "From high above the clouds, Rayquaza silences the skies and settles the old feuds between the elements. Whatever conditions the opponent brings, the field stays neutral under its watch." },
    { id: 386, name: "Deoxys", buffTitle: "Forme Change", buffText: "Born from a meteor and built to adapt, Deoxys reshapes itself for each battle ahead. Its mind is as sharp as its power, and it never fights the same way twice." },
    { id: 487, name: "Giratina", buffTitle: "Shadow Force", buffText: "From the Distortion World, Giratina teaches that what we see isn't always what's real. Defenses that trust their eyes may end up chasing shadows." },
    { id: 491, name: "Darkrai", buffTitle: "Nightmare", buffText: "Darkrai's presence leaves opponents restless, and its nightmares grow with every quarter. As time passes, the other team is fighting its own exhaustion as much as it's fighting you." },
    { id: 493, name: "Arceus", buffTitle: "The Original One", buffText: "Before there was a field, a ball or a game, there was Arceus. Every Pokémon on your roster came from its hands, and with the Original One on your sideline, they play like it." },
  ];
  const DEFAULT_ORDER = COACHES.map((c) => c.id);
  const coachById = new Map(COACHES.map((c) => [c.id, c]));

  const artUrl = (id) =>
    `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;

  const escapeHtml = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const anchorEl = document.getElementById("rankings-card");
  if (!anchorEl) return;
  anchorEl.insertAdjacentHTML(
    "beforebegin",
    `
    <section class="card coach-draft-section" id="coach-draft-section">
      <h2>⚡ Legendary Coach Draft</h2>
      <p class="coach-draft-intro">
        The playoffs are bringing in Legendary coaches, each with their own buff. These
        <strong>${COACHES.length}</strong> are finalized - rank them in the order you'd want them, best first.
        Once the final regular-season game wraps and playoff seeds are set, the draft runs in reverse-seed
        order: the <strong>8 seed picks first</strong>, all the way up to the <strong>1 seed picking last</strong> -
        each team gets the highest coach still available on their own list.
      </p>
      <div class="coach-draft-grid" id="coach-draft-grid"></div>
      <div class="coach-draft-seeding" id="coach-draft-seeding"></div>
      <div id="coach-draft-ranking"></div>
      <div id="coach-draft-admin"></div>
    </section>
    `
  );

  const gridEl = document.getElementById("coach-draft-grid");
  const seedingEl = document.getElementById("coach-draft-seeding");
  const rankingEl = document.getElementById("coach-draft-ranking");
  const adminEl = document.getElementById("coach-draft-admin");

  gridEl.innerHTML = COACHES.map(
    (c) => `
      <article class="card coach-draft-card">
        <img class="coach-draft-art" src="${artUrl(c.id)}" alt="${escapeHtml(c.name)}" loading="lazy" />
        <h3>${escapeHtml(c.name)}</h3>
        <p class="coach-draft-buff-title">${escapeHtml(c.buffTitle)}</p>
        <p class="coach-draft-buff-text">${escapeHtml(c.buffText)}</p>
      </article>
    `
  ).join("");

  // --- State ---

  let currentUser = null;
  let teamsByUid = new Map();
  let seasonState = null;
  let myRanking = null; // array of 8 ids, in preference order
  let draftResult = null;
  let unsubscribers = [];

  const isAdmin = () =>
    Boolean(
      currentUser &&
        config.adminUid &&
        currentUser.uid === config.adminUid &&
        localStorage.getItem(`adminViewMode:${currentUser.uid}`) !== "user"
    );
  const hasTeam = () => Boolean(currentUser && teamsByUid.has(currentUser.uid));
  const seedsReady = () => Array.isArray(seasonState && seasonState.playoffSeeds) && seasonState.playoffSeeds.length === 8;

  // --- Seeding ---

  const renderSeeding = () => {
    if (!seedsReady()) {
      seedingEl.innerHTML = `<p class="status">Playoff seeding (and the picking order) will appear here once the regular season ends.</p>`;
      return;
    }
    const seeds = seasonState.playoffSeeds;
    seedingEl.innerHTML = `
      <h3>Playoff seeding &amp; pick order</h3>
      <p class="status">Pick order runs 8 seed → 1 seed - lowest seed drafts first.</p>
      <ol class="coach-draft-seed-list">
        ${seeds
          .map((uid, i) => `<li>Seed ${i + 1}: ${escapeHtml((teamsByUid.get(uid) && teamsByUid.get(uid).teamName) || "Unknown team")}</li>`)
          .join("")}
      </ol>
    `;
  };

  // --- My ranking (reorder-only, fixed set of 8) ---

  const normalizeRanking = (ids) => {
    const valid = (ids || []).filter((id) => coachById.has(id));
    const missing = DEFAULT_ORDER.filter((id) => !valid.includes(id));
    return [...valid, ...missing];
  };

  const saveMyRanking = async () => {
    if (!currentUser) return;
    try {
      await db.collection("coachDraftRankings").doc(currentUser.uid).set({
        uid: currentUser.uid,
        rankedIds: myRanking,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
    } catch (error) {
      const statusEl = document.getElementById("coach-draft-ranking-status");
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.className = "status error";
        statusEl.textContent = error.message;
      }
    }
  };

  const renderRanking = () => {
    if (draftResult) {
      rankingEl.innerHTML = `
        <h3>Final results</h3>
        <ol class="coach-draft-seed-list">
          ${draftResult.picks
            .map((p) => `<li>Seed ${p.seed} - <strong>${escapeHtml(p.teamName)}</strong>: ${escapeHtml(p.coachName)}</li>`)
            .join("")}
        </ol>
      `;
      return;
    }
    if (!currentUser) {
      rankingEl.innerHTML = `<p class="status">Sign in on <a href="pokemon-league.html">League Home</a> to rank your coaches.</p>`;
      return;
    }
    if (!hasTeam()) {
      rankingEl.innerHTML = `<p class="status">Only managers with a team can rank coaches, but you can still see the list above.</p>`;
      return;
    }
    rankingEl.innerHTML = `
      <h3>My ranking</h3>
      <p class="status">Best first. Reorder with the arrows - saved automatically.</p>
      <ol class="coach-draft-rank-list" id="coach-draft-rank-list"></ol>
      <p class="status" id="coach-draft-ranking-status" hidden></p>
    `;
    const listEl = document.getElementById("coach-draft-rank-list");
    const draw = () => {
      listEl.innerHTML = myRanking
        .map(
          (id, index) => `
            <li class="ranking-item" data-id="${id}">
              <span class="ranking-item-rank">${index + 1}</span>
              <span class="ranking-item-name">${escapeHtml(coachById.get(id).name)}</span>
              <div class="ranking-item-actions">
                <button type="button" data-action="up" data-id="${id}" ${index === 0 ? "disabled" : ""}>▲</button>
                <button type="button" data-action="down" data-id="${id}" ${index === myRanking.length - 1 ? "disabled" : ""}>▼</button>
              </div>
            </li>
          `
        )
        .join("");
      listEl.querySelectorAll("button").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = Number(btn.dataset.id);
          const index = myRanking.indexOf(id);
          if (btn.dataset.action === "up" && index > 0) {
            [myRanking[index - 1], myRanking[index]] = [myRanking[index], myRanking[index - 1]];
          } else if (btn.dataset.action === "down" && index < myRanking.length - 1) {
            [myRanking[index + 1], myRanking[index]] = [myRanking[index], myRanking[index + 1]];
          } else {
            return;
          }
          draw();
          saveMyRanking();
        });
      });
    };
    draw();
  };

  // --- Admin: run the draft ---

  const renderAdmin = () => {
    if (!isAdmin()) {
      adminEl.innerHTML = "";
      return;
    }
    if (draftResult) {
      adminEl.innerHTML = `
        <button type="button" class="btn btn-secondary" id="coach-draft-run-btn">Re-run draft</button>
        <p class="status" id="coach-draft-run-status" hidden></p>
      `;
    } else if (!seedsReady()) {
      adminEl.innerHTML = `<p class="status">Draft button unlocks once playoff seeds are set (generate quarterfinals first).</p>`;
    } else {
      adminEl.innerHTML = `
        <button type="button" class="btn" id="coach-draft-run-btn">Draft Legendary Coaches</button>
        <p class="status" id="coach-draft-run-status" hidden></p>
      `;
    }
    const btn = document.getElementById("coach-draft-run-btn");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      if (draftResult && !window.confirm("The draft has already run. Re-run and overwrite the results?")) return;
      const statusEl = document.getElementById("coach-draft-run-status");
      btn.disabled = true;
      statusEl.hidden = false;
      statusEl.className = "status";
      statusEl.textContent = "Running…";
      try {
        await functionsClient.httpsCallable("draftLegendaryCoaches")({ overwrite: Boolean(draftResult) });
        statusEl.textContent = "Done - results below.";
      } catch (error) {
        statusEl.className = "status error";
        statusEl.textContent = error.message;
        btn.disabled = false;
      }
    });
  };

  const renderAll = () => {
    renderSeeding();
    renderRanking();
    renderAdmin();
  };

  // --- Data ---

  auth.onAuthStateChanged((user) => {
    unsubscribers.forEach((u) => u());
    unsubscribers = [];
    currentUser = user;
    myRanking = null;
    renderAll();

    unsubscribers.push(
      db.collection("teams").onSnapshot(
        (snapshot) => {
          teamsByUid = new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
          renderAll();
        },
        (error) => window.leagueLoadError?.(error)
      ),
      db.collection("seasonState").doc("current").onSnapshot(
        (doc) => {
          seasonState = doc.exists ? doc.data() : null;
          renderAll();
        },
        (error) => window.leagueLoadError?.(error)
      ),
      db.collection("legendaryCoachDraft").doc("current").onSnapshot(
        (doc) => {
          draftResult = doc.exists ? doc.data() : null;
          renderAll();
        },
        (error) => window.leagueLoadError?.(error)
      )
    );

    if (user) {
      unsubscribers.push(
        db.collection("coachDraftRankings").doc(user.uid).onSnapshot(
          (doc) => {
            myRanking = normalizeRanking(doc.exists ? doc.data().rankedIds : null);
            renderRanking();
          },
          (error) => window.leagueLoadError?.(error)
        )
      );
    }
  });
})();
