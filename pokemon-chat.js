// Shared across all 5 pokemon-*.html pages, unlike this repo's usual
// one-file-per-page convention - the chat widget is identical everywhere,
// so duplicating it 5 times would just be copy-paste with no per-page
// variation to justify it.
(function () {
  const config = window.siteConfig || {};
  const toggleBtn = document.getElementById("chat-toggle-btn");
  const sidebarEl = document.getElementById("chat-sidebar");
  const closeBtn = document.getElementById("chat-close-btn");
  const clearSystemBtn = document.getElementById("chat-clear-system-btn");
  const tradeBadgeEl = document.getElementById("trade-notification-badge");
  const tradeBadgeCountEl = document.getElementById("trade-notification-count");
  const messagesEl = document.getElementById("chat-messages");
  const formEl = document.getElementById("chat-form");
  const inputEl = document.getElementById("chat-input");
  const sendBtn = document.getElementById("chat-send-btn");
  const statusEl = document.getElementById("chat-status");

  if (!sidebarEl) return;

  const escapeHtml = (value) => {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") {
    statusEl.hidden = false;
    statusEl.className = "status error";
    statusEl.textContent = "Chat isn't configured yet.";
    return;
  }

  // Every pokemon-*.html page's own script already calls initializeApp -
  // reuse that default app instead of calling it again, which would throw.
  if (!firebase.apps.length) firebase.initializeApp(config.firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();

  toggleBtn.addEventListener("click", () => {
    sidebarEl.classList.add("open");
    markChatRead();
  });
  closeBtn.addEventListener("click", () => sidebarEl.classList.remove("open"));

  // On desktop the sidebar is always on-screen via plain CSS - it never
  // gets the mobile-only "open" class toggled onto it - so the toggle
  // button (hidden on desktop anyway) would otherwise never get marked
  // read there. Treating desktop width as "always visible" keeps
  // chatLastReadAt accurate across devices for the same account.
  const isDesktopChatLayout = () => window.matchMedia("(min-width: 901px)").matches;
  const isChatVisible = () => isDesktopChatLayout() || sidebarEl.classList.contains("open");

  // Unread tracking for the mobile chat bubble: chatLastReadAt lives on
  // the user's own team doc (no new collection/rules needed - the owner
  // can already write arbitrary fields there). latestMessageAtMs comes
  // from the live chatMessages listener below. The bubble glows only when
  // there's a message newer than what's stored as read AND the chat isn't
  // currently visible.
  let myTeamRef = null;
  let lastReadAtMs = 0;
  let latestMessageAtMs = 0;

  const updateUnreadGlow = () => {
    const hasUnread = Boolean(auth.currentUser) && latestMessageAtMs > lastReadAtMs && !isChatVisible();
    toggleBtn.classList.toggle("chat-toggle-btn--unread", hasUnread);
  };

  const markChatRead = () => {
    toggleBtn.classList.remove("chat-toggle-btn--unread");
    if (!myTeamRef || latestMessageAtMs <= lastReadAtMs) return;
    lastReadAtMs = latestMessageAtMs;
    myTeamRef.update({ chatLastReadAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {});
  };

  const isRealAdmin = () =>
    Boolean(auth.currentUser && config.adminUid && config.adminUid !== "YOUR_ADMIN_UID" && auth.currentUser.uid === config.adminUid);
  // Admin Mode toggle (pokemon-admin-toggle.js) - lets a real admin browse
  // as a regular user without losing admin rights server-side; this only
  // ever hides admin-only UI here, Firestore rules still check the real
  // uid regardless of this toggle.
  const isAdmin = () => isRealAdmin() && localStorage.getItem(`adminViewMode:${auth.currentUser.uid}`) !== "user";

  const scrollToBottom = () => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return "";
    return timestamp.toDate().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  };

  // Current manager names, keyed by uid, from teams/{uid}.managerName.
  // Messages store the sender's name as it was when they were sent; this
  // lets a rename show on every message, old ones included. The name's
  // source of truth is users/{uid}.displayName, but users docs hold emails
  // and are owner/admin-only, so each manager's own page copies their name
  // onto their (public) team doc - see syncMyManagerName below.
  let managerNames = {};
  // Current team names, keyed by uid, shown in parentheses after the
  // sender's name - live from teams/{uid}.teamName, so a renamed team
  // updates on every message.
  let teamNames = {};
  let lastMessages = [];

  const announcementSprites = `
    <div class="announcement-sprites">
      <img src="assets/announcement-oak.png" alt="Professor Oak" width="80" height="80" />
      <img src="assets/announcement-klinklang.gif" alt="Klinklang" width="70" height="58" />
    </div>`;

  const renderMessages = (messages) => {
    lastMessages = messages;
    if (clearSystemBtn) clearSystemBtn.hidden = !isAdmin();
    if (!messages.length) {
      messagesEl.innerHTML = `<p class="status">No messages yet - say hello.</p>`;
      return;
    }
    messagesEl.innerHTML = messages
      .map((m) => {
        if (m.system) {
          return `
            <div class="chat-message chat-message--system">
              ${m.announcement ? announcementSprites : ""}
              <p class="chat-message-text">${escapeHtml(m.text)}</p>
              <span class="chat-message-time">${formatTime(m.createdAt)}</span>
              ${isAdmin() ? `<button type="button" class="chat-delete-btn" data-id="${m.id}" title="Delete message">✕</button>` : ""}
            </div>
          `;
        }
        return `
          <div class="chat-message">
            <div class="chat-message-meta">
              <span class="chat-message-name">${escapeHtml(managerNames[m.uid] || m.displayName || "Unknown")}${
                teamNames[m.uid] ? ` <span class="chat-message-team">(${escapeHtml(teamNames[m.uid])})</span>` : ""
              }</span>
              <span class="chat-message-time">${formatTime(m.createdAt)}</span>
              ${isAdmin() ? `<button type="button" class="chat-delete-btn" data-id="${m.id}" title="Delete message">✕</button>` : ""}
            </div>
            <p class="chat-message-text">${escapeHtml(m.text)}</p>
          </div>
        `;
      })
      .join("");
    messagesEl.querySelectorAll(".chat-delete-btn").forEach((btn) => {
      btn.addEventListener("click", () => deleteMessage(btn.dataset.id));
    });
    scrollToBottom();
  };

  async function deleteMessage(id) {
    if (!window.confirm("Delete this message?")) return;
    try {
      await db.collection("chatMessages").doc(id).delete();
    } catch (error) {
      window.alert(`Unable to delete: ${error.message}`);
    }
  }

  // Admin-only. System messages (pick/autodraft/skip/free-agent
  // announcements) pile up fast during testing - this clears all of them
  // in one go instead of deleting each with the per-message "✕".
  async function clearSystemMessages() {
    if (!window.confirm("Delete every system message from the chat? This can't be undone.")) return;
    try {
      const snapshot = await db.collection("chatMessages").where("system", "==", true).get();
      for (let i = 0; i < snapshot.docs.length; i += 450) {
        const batch = db.batch();
        snapshot.docs.slice(i, i + 450).forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
      }
    } catch (error) {
      window.alert(`Unable to clear system messages: ${error.message}`);
    }
  }

  if (clearSystemBtn) clearSystemBtn.addEventListener("click", clearSystemMessages);

  let unsubscribe = null;
  let unsubscribeNames = null;

  // Copy my users/{uid}.displayName onto my team doc (as managerName) and
  // my login profile, so a name changed in the database shows up in chat
  // the next time I load any page. Best-effort: a brand-new sign-up's team
  // doc may not exist yet, in which case the next page load catches it.
  const syncMyManagerName = async (user) => {
    try {
      const userSnap = await db.collection("users").doc(user.uid).get();
      const name = userSnap.exists && String(userSnap.data().displayName || "").trim();
      if (!name) return;
      const teamRef = db.collection("teams").doc(user.uid);
      const teamSnap = await teamRef.get();
      if (teamSnap.exists && teamSnap.data().managerName !== name) {
        await teamRef.update({ managerName: name });
      }
      if (user.displayName !== name) await user.updateProfile({ displayName: name });
    } catch (error) {
      // Non-fatal - chat falls back to the name stored on each message.
    }
  };

  const subscribe = () => {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
    if (unsubscribeNames) {
      unsubscribeNames();
      unsubscribeNames = null;
    }
    managerNames = {};
    teamNames = {};

    if (!auth.currentUser) {
      inputEl.disabled = true;
      sendBtn.disabled = true;
      inputEl.placeholder = "Sign in to chat…";
      messagesEl.innerHTML = `<p class="status">Sign in on <a href="pokemon-league.html">League Home</a> to view and join the chat.</p>`;
      if (clearSystemBtn) clearSystemBtn.hidden = true;
      myTeamRef = null;
      lastReadAtMs = 0;
      latestMessageAtMs = 0;
      toggleBtn.classList.remove("chat-toggle-btn--unread");
      return;
    }

    inputEl.disabled = false;
    sendBtn.disabled = false;
    inputEl.placeholder = "Message the league…";

    myTeamRef = db.collection("teams").doc(auth.currentUser.uid);
    myTeamRef
      .get()
      .then((snap) => {
        const data = snap.data();
        lastReadAtMs = (data && data.chatLastReadAt && data.chatLastReadAt.toMillis()) || 0;
        updateUnreadGlow();
      })
      .catch(() => {});

    syncMyManagerName(auth.currentUser);

    unsubscribeNames = db.collection("teams").onSnapshot(
      (snapshot) => {
        const names = {};
        const teams = {};
        snapshot.docs.forEach((doc) => {
          const data = doc.data();
          if (data.managerName) names[doc.id] = data.managerName;
          if (data.teamName) teams[doc.id] = data.teamName;
        });
        managerNames = names;
        teamNames = teams;
        if (lastMessages.length) renderMessages(lastMessages);
      },
      (error) => window.leagueLoadError?.(error)
    );

    unsubscribe = db
      .collection("chatMessages")
      .orderBy("createdAt", "desc")
      .limit(200)
      .onSnapshot(
        (snapshot) => {
          if (window.leagueNotLoaded?.(snapshot)) return;
          const messages = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })).reverse();
          const latest = messages[messages.length - 1];
          if (latest && latest.createdAt) latestMessageAtMs = latest.createdAt.toMillis();
          renderMessages(messages);
          if (isChatVisible()) {
            markChatRead();
          } else {
            updateUnreadGlow();
          }
        },
        (error) => {
          messagesEl.innerHTML = `<p class="status error">Unable to load chat: ${escapeHtml(error.message)}</p>`;
        }
      );
  };

  // Pending-trade notification badge - every page, next to the Fantasy
  // Pokeball header badge (the chat toggle itself is hidden on desktop, so
  // tying this to it specifically wouldn't actually be visible everywhere).
  let unsubscribeTradeBadge = null;

  const subscribeTradeBadge = () => {
    if (unsubscribeTradeBadge) {
      unsubscribeTradeBadge();
      unsubscribeTradeBadge = null;
    }
    if (!tradeBadgeEl) return;
    if (!auth.currentUser) {
      tradeBadgeEl.hidden = true;
      return;
    }
    // Single equality filter, filtered client-side for toUid - avoids
    // needing a composite index for the two-field combination.
    unsubscribeTradeBadge = db
      .collection("trades")
      .where("status", "==", "pending")
      .onSnapshot(
        (snapshot) => {
          const count = snapshot.docs.filter((doc) => doc.data().toUid === auth.currentUser.uid).length;
          tradeBadgeEl.hidden = count === 0;
          if (tradeBadgeCountEl) tradeBadgeCountEl.textContent = count;
        },
        () => {
          tradeBadgeEl.hidden = true;
        }
      );
  };

  // Exhibition Challenges notification - the jump-nav "Challenges" link
  // glows (plus a badge like the trade one) while there's something new
  // for this manager: an incoming challenge, their own challenge getting
  // accepted, or a result posted for a game they're in. "New" means newer
  // than teams/{uid}.challengesLastSeenAt, which the Challenges page
  // stamps whenever it's opened - so it stays lit until they click it.
  let unsubscribeChallengeGlow = [];

  const subscribeChallengeGlow = () => {
    unsubscribeChallengeGlow.forEach((u) => u());
    unsubscribeChallengeGlow = [];
    const linkEls = [...document.querySelectorAll('.jump-nav a[href="pokemon-challenges.html"]')];
    let badgeEl = document.getElementById("challenge-notification-badge");
    const setGlow = (count) => {
      linkEls.forEach((el) => el.classList.toggle("challenge-nav--glow", count > 0));
      if (badgeEl) {
        badgeEl.hidden = count === 0;
        badgeEl.textContent = `⚔️ ${count} challenge update${count === 1 ? "" : "s"}`;
      }
    };
    if (!auth.currentUser || document.body.dataset.page === "pokemon-challenges") {
      setGlow(0);
      return;
    }
    if (!badgeEl) {
      const anchor = document.getElementById("trade-notification-badge") || document.querySelector(".jump-nav");
      if (anchor) {
        badgeEl = document.createElement("a");
        badgeEl.id = "challenge-notification-badge";
        badgeEl.className = "trade-notification-badge";
        badgeEl.href = "pokemon-challenges.html";
        badgeEl.hidden = true;
        anchor.insertAdjacentElement("afterend", badgeEl);
      }
    }

    const uid = auth.currentUser.uid;
    const toMs = (ts) => (ts && ts.toMillis ? ts.toMillis() : 0);
    let lastSeenMs = 0;
    let sent = [];
    let received = [];
    const recompute = () => {
      const now = Date.now();
      const events = [];
      received.forEach((c) => {
        if (c.status === "pending" && toMs(c.expiresAt) > now) events.push(toMs(c.createdAt));
      });
      sent.forEach((c) => {
        if (c.status === "accepted") events.push(toMs(c.acceptedAt));
      });
      [...sent, ...received].forEach((c) => {
        if (c.status === "final") events.push(toMs(c.finalizedAt));
      });
      setGlow(events.filter((ms) => ms > lastSeenMs).length);
    };

    unsubscribeChallengeGlow.push(
      db
        .collection("teams")
        .doc(uid)
        .onSnapshot(
          (doc) => {
            lastSeenMs = toMs(doc.exists && doc.data().challengesLastSeenAt);
            recompute();
          },
          (error) => window.leagueLoadError?.(error)
        ),
      db
        .collection("challenges")
        .where("fromUid", "==", uid)
        .onSnapshot(
          (snapshot) => {
            sent = snapshot.docs.map((doc) => doc.data());
            recompute();
          },
          (error) => window.leagueLoadError?.(error)
        ),
      db
        .collection("challenges")
        .where("toUid", "==", uid)
        .onSnapshot(
          (snapshot) => {
            received = snapshot.docs.map((doc) => doc.data());
            recompute();
          },
          (error) => window.leagueLoadError?.(error)
        )
    );
  };

  // One-time "what's new" announcement, shown the first time a manager
  // opens any Pokéball page while signed in. Seen-state lives on their own
  // users/{uid} doc (seenAnnouncements.{id}), so it's once per manager
  // across every device, not once per browser. It's marked seen as soon as
  // it's shown, so it never comes back. For a future announcement, change
  // the id and the text (popup below, chat version here).
  //
  // The chat version is posted once, by the admin's browser, the first time
  // the admin opens a page after the announcement goes live. The fixed doc
  // id means it can't be posted twice.
  const ANNOUNCEMENT_ID = "resultsEngineRefresh";
  const ANNOUNCEMENT_CHAT_TEXT =
    "⚙️ League maintenance: the results engine has been refreshed! Over time, AI results tend to reference their own past results instead of treating each matchup completely fresh. If some of your players had the same or generic statlines in back-to-back games, especially in challenges, that's why. Matchups with a clear winner won't change much, but closer games now have more fresh variance based on the matchup itself. Keep an eye on this week's and next week's results - they may be a bit more robust!";

  const postAnnouncementToChat = () =>
    db.collection("chatMessages").doc(`announcement-${ANNOUNCEMENT_ID}`).set({
      uid: auth.currentUser.uid,
      system: true,
      announcement: true,
      text: ANNOUNCEMENT_CHAT_TEXT,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });

  let announcementCheckedFor = null;

  const showAnnouncement = (uid) => {
    if (announcementCheckedFor === uid) return;
    announcementCheckedFor = uid;
    const userRef = db.collection("users").doc(uid);
    Promise.all([userRef.get(), db.collection("teams").doc(uid).get()])
      .then(([userDoc, teamDoc]) => {
        if (!teamDoc.exists && !isRealAdmin()) return; // managers only
        const seen = (userDoc.exists && userDoc.data().seenAnnouncements) || {};
        if (seen[ANNOUNCEMENT_ID]) return;
        // The admin is only marked seen once the chat post goes through, so a
        // failed post retries on their next page load.
        (isRealAdmin() ? postAnnouncementToChat() : Promise.resolve())
          .then(() => userRef.set({ seenAnnouncements: { [ANNOUNCEMENT_ID]: firebase.firestore.FieldValue.serverTimestamp() } }, { merge: true }))
          .catch((error) => console.error("Announcement:", error));

        const modal = document.createElement("div");
        modal.className = "slot-picker-modal";
        modal.innerHTML = `
          <div class="card slot-picker-panel announcement-panel" role="dialog" aria-modal="true" aria-labelledby="announcement-title">
            <button type="button" class="poke-detail-close-btn" data-close aria-label="Close">✕</button>
            ${announcementSprites}
            <p class="announcement-kicker">League Maintenance</p>
            <h2 id="announcement-title">⚙️ The Results Engine Got a Refresh</h2>
            <p>Hello there, Coach! Klinklang and I have been under the hood of the results engine, and its protocol has been refreshed and updated.</p>
            <p><strong>Why?</strong> Over time, AI results tend to reference their own past results instead of treating each matchup completely fresh. If you noticed some of your players with the same or generic statlines in consecutive games, especially in challenges, that's why.</p>
            <p><strong>What to expect:</strong></p>
            <ul class="announcement-list">
              <li>Matchups with a <strong>clear winner</strong> won't see a major change.</li>
              <li><strong>Closer games</strong> now have more fresh variance, based on the matchup itself.</li>
            </ul>
            <p>Keep an eye on this week's and next week's results, as they may be a bit more robust!</p>
            <div class="challenge-modal-actions">
              <button type="button" class="btn" data-close>Got It</button>
            </div>
          </div>`;
        const close = () => modal.remove();
        modal.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", close));
        modal.addEventListener("click", (event) => {
          if (event.target === modal) close();
        });
        document.addEventListener("keydown", function onKey(event) {
          if (event.key !== "Escape") return;
          close();
          document.removeEventListener("keydown", onKey);
        });
        document.body.appendChild(modal);
      })
      .catch(() => {});
  };

  auth.onAuthStateChanged((user) => {
    subscribe();
    subscribeTradeBadge();
    subscribeChallengeGlow();
    if (user) showAnnouncement(user.uid);
    else announcementCheckedFor = null;
  });

  formEl.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = inputEl.value.trim();
    if (!text || !auth.currentUser) return;
    inputEl.value = "";
    try {
      await db.collection("chatMessages").add({
        uid: auth.currentUser.uid,
        displayName: auth.currentUser.displayName || auth.currentUser.email,
        text,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
    } catch (error) {
      statusEl.hidden = false;
      statusEl.className = "status error";
      statusEl.textContent = error.message;
    }
  });
})();
