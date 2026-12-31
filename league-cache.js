// Saved league data - shared by the main read-mostly league pages (League
// Home, My Team, Rosters, Schedule, Stats). Keeps the last data each
// listener received in this browser, and shows it right away on the next
// visit while the live data loads.
//
// Deliberately not Firestore's own enablePersistence(): that also stores
// unsent writes and replays them later, so a roster change tapped on a dead
// connection could land days afterwards. This copy is view-only, and
// league changes are refused until the live data has replaced it.
//
// Not used on the Draft Room (must be live), or on Coordinator, Pokedex and
// Challenges, which treat the first data they get as current.
// Must load after the Firebase SDK and before the page's own script.
(function () {
  if (!window.firebase || !firebase.firestore || !firebase.auth || !window.indexedDB) return;

  const DB_NAME = "roselium-league-cache";
  const STORE = "snapshots";
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
  const COLLECTIONS = new Set([
    "teams", "matchups", "seasonState", "boxScores", "trainingLog", "draftState", "leagueSettings", "chatMessages",
  ]);

  const { Query, DocumentReference, CollectionReference, WriteBatch, Firestore, Timestamp } = firebase.firestore;

  // --- Storage. Every failure just means "nothing saved" - the live data
  // never waits on any of this. ---

  let dbPromise = null;
  const openDb = () => {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE).createIndex("at", "at");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const store = request.result.transaction(STORE, "readwrite").objectStore(STORE);
          store.index("at").openKeyCursor(IDBKeyRange.upperBound(Date.now() - MAX_AGE_MS)).onsuccess = (event) => {
            const cursor = event.target.result;
            if (!cursor) return;
            store.delete(cursor.primaryKey);
            cursor.continue();
          };
          resolve(request.result);
        };
      });
    }
    return dbPromise;
  };
  const withStore = async (mode, run) => {
    try {
      const store = (await openDb()).transaction(STORE, mode).objectStore(STORE);
      return await new Promise((resolve, reject) => {
        const request = run(store);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } catch (error) {
      return undefined;
    }
  };

  // Timestamps lose their methods in storage, so they're tagged and rebuilt.
  const encode = (value) => {
    if (value instanceof Timestamp) return { __timestamp: [value.seconds, value.nanoseconds] };
    if (Array.isArray(value)) return value.map(encode);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, encode(inner)]));
    }
    return value;
  };
  const decode = (value) => {
    if (Array.isArray(value)) return value.map(decode);
    if (value && typeof value === "object") {
      if (value.__timestamp) return new Timestamp(value.__timestamp[0], value.__timestamp[1]);
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, decode(inner)]));
    }
    return value;
  };

  const metadata = { fromCache: true, hasPendingWrites: false };
  const savedDoc = ([id, data]) => ({ id, exists: true, data: () => decode(data), metadata });
  const savedSnapshot = (saved) => {
    if (saved.doc) return savedDoc(saved.doc);
    const docs = saved.docs.map(savedDoc);
    return { docs, size: docs.length, empty: false, forEach: (fn) => docs.forEach((doc) => fn(doc)), metadata };
  };

  // --- Remember what each query is, since the SDK doesn't expose it ---

  const queryKey = (query) => query.__leagueKey || (query instanceof CollectionReference ? query.path : null);
  ["where", "orderBy", "limit"].forEach((method) => {
    const original = Query.prototype[method];
    Query.prototype[method] = function (...args) {
      const result = original.apply(this, args);
      const key = queryKey(this);
      if (key) result.__leagueKey = `${key}|${method}:${JSON.stringify(args)}`;
      return result;
    };
  });

  const cacheKey = (target) => {
    const user = firebase.auth().currentUser;
    const path = target instanceof DocumentReference ? target.path : queryKey(target);
    if (!user || !path || !COLLECTIONS.has(path.split(/[/|]/)[0])) return null;
    return `${firebase.app().options.projectId}/${user.uid}/${path}`;
  };

  // --- Listeners: saved copy first, then live ---

  const showing = new Set(); // listeners whose saved copy is still on screen
  window.leagueShowingSaved = () => showing.size > 0;

  [Query, DocumentReference].forEach((type) => {
    const liveOnSnapshot = type.prototype.onSnapshot;
    type.prototype.onSnapshot = function (...args) {
      const [onNext, onError, ...rest] = args;
      const key = typeof onNext === "function" ? cacheKey(this) : null;
      if (!key) return liveOnSnapshot.apply(this, args);

      const listener = { isChat: key.includes("/chatMessages") };
      let gotLive = false;
      let stopped = false;

      const unsubscribe = liveOnSnapshot.call(
        this,
        (snapshot) => {
          const fromServer = !snapshot.metadata.fromCache;
          // Offline placeholders mustn't wipe out the saved copy.
          if (!fromServer && showing.has(listener)) return;
          if (fromServer) {
            gotLive = true;
            showing.delete(listener);
          }
          onNext(snapshot);
          if (!fromServer || snapshot.metadata.hasPendingWrites) return;
          const isDoc = !("docs" in snapshot);
          if (isDoc ? !snapshot.exists : snapshot.empty) {
            withStore("readwrite", (store) => store.delete(key));
          } else {
            const saved = isDoc
              ? { doc: [snapshot.id, encode(snapshot.data())] }
              : { docs: snapshot.docs.map((doc) => [doc.id, encode(doc.data())]) };
            withStore("readwrite", (store) => store.put({ at: Date.now(), ...saved }, key));
          }
        },
        (error) => {
          gotLive = true;
          showing.delete(listener);
          if (onError) onError(error);
        },
        ...rest
      );

      withStore("readonly", (store) => store.get(key)).then((saved) => {
        if (!saved || gotLive || stopped || Date.now() - saved.at > MAX_AGE_MS) return;
        showing.add(listener);
        onNext(savedSnapshot(saved));
      });

      return () => {
        stopped = true;
        showing.delete(listener);
        unsubscribe();
      };
    };
  });

  // --- No league changes based on a saved copy. Chat, and the harmless
  // bookkeeping fields pages update by themselves, still go through. ---

  const BACKGROUND_FIELDS = new Set(["chatLastReadAt", "managerName"]);
  const mustWait = (path, data) => {
    if (![...showing].some((listener) => !listener.isChat)) return false;
    if (path && /^(chatMessages|users)(\/|$)/.test(path)) return false;
    return !(data && typeof data === "object" && Object.keys(data).every((field) => BACKGROUND_FIELDS.has(field)));
  };
  const guard = (proto, method, details) => {
    const original = proto[method];
    proto[method] = function (...args) {
      const [path, data] = details ? details(this, args) : [];
      if (mustWait(path, data)) {
        return Promise.reject(new Error("Still loading the latest league data. Try again in a moment."));
      }
      return original.apply(this, args);
    };
  };
  ["set", "update", "delete"].forEach((method) =>
    guard(DocumentReference.prototype, method, (ref, args) => [ref.path, args[0]])
  );
  guard(CollectionReference.prototype, "add", (ref) => [ref.path]);
  guard(WriteBatch.prototype, "commit");
  guard(Firestore.prototype, "runTransaction");

  // --- Signing out clears the saved copy, so it isn't left on a shared
  // device. ---

  document.addEventListener("DOMContentLoaded", () => {
    if (!firebase.apps.length) return;
    firebase.auth().onAuthStateChanged((user) => {
      if (user) return;
      const prefix = `${firebase.app().options.projectId}/`;
      withStore("readwrite", (store) => store.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`)));
    });
  });
})();
