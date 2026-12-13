const crypto = require("crypto");
const admin = require("firebase-admin");
const { FirestoreClientsStore } = require("./firestoreClientsStore");

const db = () => admin.firestore();
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

// 1 hour access tokens, long-lived refresh tokens (single real user, low
// risk) - short-lived access + refresh is still the spec-recommended
// shape, just without the complexity a multi-tenant server would need.
const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

// OAuthServerProvider backed by Firestore. authorize() doesn't complete
// the flow itself - it stores the pending request and redirects to our
// own /login page (Firebase Auth, same as the rest of the site), which
// completes it after checking the signed-in uid against the admin uid.
// See functions/src/mcp/loginRoutes.js for that half.
class FirestoreOAuthProvider {
  constructor(baseUrl) {
    this.clientsStore = new FirestoreClientsStore();
    this.baseUrl = baseUrl;
  }

  async authorize(client, params, res) {
    const pendingId = randomToken(16);
    await db()
      .collection("mcpPendingAuth")
      .doc(pendingId)
      .set({
        clientId: client.client_id,
        redirectUri: params.redirectUri,
        state: params.state || null,
        codeChallenge: params.codeChallenge,
        resource: params.resource ? params.resource.toString() : null,
        createdAt: admin.firestore.Timestamp.now(),
      });
    res.redirect(`${this.baseUrl}/login?pending=${pendingId}`);
  }

  async challengeForAuthorizationCode(client, authorizationCode) {
    const snap = await db().collection("mcpAuthCodes").doc(authorizationCode).get();
    if (!snap.exists) throw new Error("Invalid or expired authorization code.");
    return snap.data().codeChallenge;
  }

  async exchangeAuthorizationCode(client, authorizationCode) {
    const ref = db().collection("mcpAuthCodes").doc(authorizationCode);
    const snap = await ref.get();
    if (!snap.exists) throw new Error("Invalid or expired authorization code.");
    const data = snap.data();
    if (data.clientId !== client.client_id) throw new Error("Authorization code was issued to a different client.");
    await ref.delete(); // one-time use
    return this._issueTokens(client.client_id, data.resource);
  }

  async exchangeRefreshToken(client, refreshToken) {
    const snap = await db().collection("mcpRefreshTokens").doc(refreshToken).get();
    if (!snap.exists) throw new Error("Invalid refresh token.");
    const data = snap.data();
    if (data.clientId !== client.client_id) throw new Error("Refresh token was issued to a different client.");
    return this._issueTokens(client.client_id, data.resource, refreshToken);
  }

  async _issueTokens(clientId, resource, existingRefreshToken) {
    const accessToken = randomToken();
    const expiresAt = Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS;
    await db().collection("mcpTokens").doc(accessToken).set({
      clientId,
      resource: resource || null,
      scopes: ["mcp"],
      expiresAt,
    });
    const refreshToken = existingRefreshToken || randomToken();
    if (!existingRefreshToken) {
      await db().collection("mcpRefreshTokens").doc(refreshToken).set({ clientId, resource: resource || null });
    }
    return {
      access_token: accessToken,
      token_type: "bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
    };
  }

  async verifyAccessToken(token) {
    // The admin kill switch - checked here so it's enforced on every
    // single authenticated call (list_games, get_game_snapshot,
    // post_result, get_game_result) with no way to bypass it per-tool.
    const settingsSnap = await db().collection("settings").doc("mcpConnector").get();
    if (!settingsSnap.exists || settingsSnap.data().enabled !== true) {
      throw new Error("The results connector is currently disabled by the admin.");
    }
    const snap = await db().collection("mcpTokens").doc(token).get();
    if (!snap.exists) throw new Error("Invalid token.");
    const data = snap.data();
    if (data.expiresAt && data.expiresAt < Math.floor(Date.now() / 1000)) throw new Error("Token expired.");
    return {
      token,
      clientId: data.clientId,
      scopes: data.scopes || [],
      expiresAt: data.expiresAt,
      resource: data.resource ? new URL(data.resource) : undefined,
    };
  }
}

module.exports = { FirestoreOAuthProvider, randomToken };
