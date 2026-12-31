// Connection watcher - shared by every league page (Pokeball, Big Woof,
// Powderpuff), same as holiday-theme.js. Firebase confirms the saved login
// over the network on every page load, and league data only arrives after
// that, so a stalled phone connection used to leave pages looking signed
// out or blank with no explanation. This shows a "tap to retry" bar when
// that takes too long, and restarts the connection when the phone wakes up
// or comes back online.
(function () {
  const SLOW_AFTER_MS = 8000;
  const SAVED_NOTE_AFTER_MS = 3000;
  const HIDDEN_RESET_MS = 30000;

  let auth = null;
  let db = null;
  let authResolved = false;
  let signedIn = false;
  let connected = false;
  let everConnected = false;
  let failed = false;
  let slowTimer = null;
  let isSlow = false;
  let savedTimer = null;
  let savedNoteDue = false;
  let barEl = null;

  const isWaiting = () => !authResolved || (signedIn && !connected);

  const render = () => {
    const text = failed
      ? "Some league info didn't load. Tap to retry."
      : savedNoteDue && isWaiting() && window.leagueShowingSaved?.()
        ? "Showing saved data. Tap to refresh."
        : isSlow && isWaiting()
          ? "Connection is slow. Tap to retry."
          : "";
    if (!text) {
      if (barEl) barEl.hidden = true;
      return;
    }
    if (!barEl) {
      barEl = document.createElement("button");
      barEl.type = "button";
      barEl.className = "connection-bar";
      barEl.setAttribute("aria-live", "polite");
      barEl.addEventListener("click", retry);
      document.body.appendChild(barEl);
    }
    barEl.textContent = text;
    barEl.hidden = false;
  };

  // (Re)starts the countdown to showing the bar, or clears it once loaded.
  const update = (restart) => {
    if (!isWaiting() || restart) {
      clearTimeout(slowTimer);
      slowTimer = null;
      isSlow = false;
      clearTimeout(savedTimer);
      savedTimer = null;
      savedNoteDue = false;
    }
    // league-cache.js may be filling the page from the last visit.
    if (isWaiting() && !savedTimer && !savedNoteDue) {
      savedTimer = setTimeout(() => {
        savedTimer = null;
        savedNoteDue = true;
        render();
      }, SAVED_NOTE_AFTER_MS);
    }
    if (isWaiting() && !slowTimer && !isSlow) {
      slowTimer = setTimeout(() => {
        slowTimer = null;
        isSlow = true;
        render();
      }, SLOW_AFTER_MS);
    }
    render();
  };

  // Drops and reopens Firestore's connection. Listeners stay attached and
  // unsent writes stay queued, so nothing on the page is lost.
  let resetting = false;
  const resetConnection = async () => {
    if (!db || resetting) return;
    resetting = true;
    try {
      await db.disableNetwork();
    } catch (error) {
      console.warn("Couldn't pause the league connection", error);
    }
    try {
      await db.enableNetwork();
    } catch (error) {
      console.warn("Couldn't restart the league connection", error);
    }
    resetting = false;
  };

  // A page that already loaded once may hold a half-filled form, so only
  // reconnect it. One that never loaded has nothing to lose from a reload.
  function retry() {
    if (failed || !everConnected) {
      location.reload();
      return;
    }
    update(true);
    resetConnection();
  }

  const onWake = () => {
    if (!auth) return;
    if (!authResolved) {
      // A stalled login check can't be restarted, only reloaded.
      if (isSlow) location.reload();
      return;
    }
    if (!signedIn) return;
    update(true);
    resetConnection();
  };

  // Error callback for the pages' onSnapshot listeners. Permission errors
  // are only logged: some are expected (signed-out visitors), and retrying
  // wouldn't fix the rest.
  window.leagueLoadError = (error) => {
    console.warn("League data failed to load", error);
    if (!signedIn || (error && error.code === "permission-denied")) return;
    failed = true;
    render();
  };

  // True for the empty placeholder Firestore hands out while it can't reach
  // the server - that means "unknown", not "there's nothing there".
  window.leagueNotLoaded = (snapshot) =>
    snapshot.metadata.fromCache && ("empty" in snapshot ? snapshot.empty : !snapshot.exists);

  const styleEl = document.createElement("style");
  styleEl.textContent = `
    .connection-bar {
      position: fixed; left: 1rem; right: 6rem; bottom: 1.5rem; z-index: 54;
      max-width: 26rem; min-height: 56px; padding: 0.75rem 1rem;
      border: 2px solid #f2c14e; border-radius: 6px;
      background: #241a10; color: #fff; font: inherit; font-size: 0.95rem;
      text-align: left; cursor: pointer; box-shadow: 0 8px 20px rgba(0, 0, 0, 0.4);
    }
    .connection-bar[hidden] { display: none; }
  `;
  document.head.appendChild(styleEl);

  // Deferred page scripts (which call initializeApp) have all run by now.
  document.addEventListener("DOMContentLoaded", () => {
    const config = window.siteConfig || {};
    if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") return;
    if (!window.firebase || !firebase.auth || !firebase.firestore) {
      failed = true; // the Firebase scripts themselves didn't download
      render();
      return;
    }
    if (!firebase.apps.length) firebase.initializeApp(config.firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    update();

    let unsubscribeProbe = null;
    auth.onAuthStateChanged((user) => {
      if (unsubscribeProbe) unsubscribeProbe();
      unsubscribeProbe = null;
      authResolved = true;
      signedIn = Boolean(user);
      connected = false;
      failed = false;
      update(true);
      if (!user) return;
      // One small document whose only job is to report whether data is
      // really coming from the server; all listeners share one connection.
      unsubscribeProbe = db
        .collection("seasonState")
        .doc("current")
        .onSnapshot(
          { includeMetadataChanges: true },
          (doc) => {
            connected = !doc.metadata.fromCache;
            if (connected) everConnected = true;
            update();
          },
          (error) => {
            connected = true; // the server answered, so it isn't a slow connection
            update();
            window.leagueLoadError(error);
          }
        );
    });

    let hiddenAt = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else if (hiddenAt && Date.now() - hiddenAt >= HIDDEN_RESET_MS) {
        onWake();
      }
    });
    window.addEventListener("online", onWake);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) onWake();
    });
  });
})();
