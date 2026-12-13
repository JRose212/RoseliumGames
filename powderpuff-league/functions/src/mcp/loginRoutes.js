const express = require("express");
const admin = require("firebase-admin");
const { adminUid } = require("../constants");
const { randomToken } = require("./firestoreOAuthProvider");

const db = () => admin.firestore();

// Same public Firebase client config already embedded in
// powderpuff-league/config.js - not sensitive, just the project
// identifiers needed to initialize the client SDK. Kept in sync by hand.
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBeD7I0-EfGotHu2IQv3jdEBJGGrfDAf5Y",
  authDomain: "powderpuff-league.firebaseapp.com",
  projectId: "powderpuff-league",
  storageBucket: "powderpuff-league.firebasestorage.app",
  messagingSenderId: "964051727934",
  appId: "1:964051727934:web:3da934e5ea58e9a9fec36f",
};

const loginPageHtml = (pendingId) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Connect Claude - Powderpuff League</title>
<style>
  body { font-family: system-ui, sans-serif; background: #2a1a24; color: #f8eef3; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
  .card { background: #3a2230; border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 2rem; max-width: 360px; width: 100%; }
  h1 { font-size: 1.1rem; margin: 0 0 0.5rem; }
  p { color: #cfa3bb; font-size: 0.85rem; }
  input { width: 100%; padding: 0.6rem; margin: 0.4rem 0; border-radius: 4px; border: 1px solid rgba(255,255,255,0.2); background: #2a1a24; color: #f8eef3; box-sizing: border-box; }
  button { width: 100%; padding: 0.6rem; margin-top: 0.5rem; border-radius: 4px; border: none; background: #f49ac1; color: #2a1a24; font-weight: 700; cursor: pointer; }
  .error { color: #f0a0bc; font-size: 0.85rem; min-height: 1.2em; }
</style>
</head>
<body>
  <div class="card">
    <h1>Connect Claude to the Powderpuff League</h1>
    <p>Sign in with the admin account to let this connector read and post results. Only the league admin's account can complete this.</p>
    <form id="login-form">
      <input type="email" id="email" placeholder="Email" required />
      <input type="password" id="password" placeholder="Password" required />
      <button type="submit">Sign in &amp; connect</button>
      <p class="error" id="error"></p>
    </form>
  </div>
  <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
  <script>
    firebase.initializeApp(${JSON.stringify(FIREBASE_CONFIG)});
    const form = document.getElementById("login-form");
    const errorEl = document.getElementById("error");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorEl.textContent = "";
      try {
        const cred = await firebase.auth().signInWithEmailAndPassword(
          document.getElementById("email").value,
          document.getElementById("password").value
        );
        const idToken = await cred.user.getIdToken();
        const res = await fetch("/login/complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pending: ${JSON.stringify(pendingId)}, idToken }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Unable to complete sign-in.");
        window.location.href = data.redirect;
      } catch (error) {
        errorEl.textContent = error.message;
      }
    });
  </script>
</body>
</html>`;

const PENDING_TTL_MS = 10 * 60 * 1000;

const registerLoginRoutes = (app) => {
  app.get("/login", (req, res) => {
    const pendingId = req.query.pending;
    if (!pendingId) {
      res.status(400).send("Missing pending authorization.");
      return;
    }
    res.status(200).type("html").send(loginPageHtml(pendingId));
  });

  app.post("/login/complete", express.json(), async (req, res) => {
    const { pending, idToken } = req.body || {};
    if (!pending || !idToken) {
      res.status(400).json({ error: "Missing pending id or idToken." });
      return;
    }
    try {
      const decoded = await admin.auth().verifyIdToken(idToken);
      if (decoded.uid !== adminUid) {
        res.status(403).json({ error: "Only the league admin can connect this." });
        return;
      }
      const pendingRef = db().collection("mcpPendingAuth").doc(pending);
      const pendingSnap = await pendingRef.get();
      if (!pendingSnap.exists) {
        res.status(400).json({ error: "This sign-in link expired - go back to claude.ai and try adding the connector again." });
        return;
      }
      const data = pendingSnap.data();
      if (Date.now() - data.createdAt.toMillis() > PENDING_TTL_MS) {
        await pendingRef.delete();
        res.status(400).json({ error: "This sign-in link expired - go back to claude.ai and try adding the connector again." });
        return;
      }

      const code = randomToken();
      await db().collection("mcpAuthCodes").doc(code).set({
        clientId: data.clientId,
        codeChallenge: data.codeChallenge,
        resource: data.resource,
        createdAt: admin.firestore.Timestamp.now(),
      });
      await pendingRef.delete();

      const redirectUrl = new URL(data.redirectUri);
      redirectUrl.searchParams.set("code", code);
      if (data.state) redirectUrl.searchParams.set("state", data.state);
      res.status(200).json({ redirect: redirectUrl.toString() });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
};

module.exports = { registerLoginRoutes };
