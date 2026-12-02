const admin = require("firebase-admin");

const db = () => admin.firestore();

// OAuthRegisteredClientsStore backed by Firestore. Single real admin
// user, so there's no reason to be fussy about who's allowed to
// register a client - the actual security boundary is the /login page
// (Firebase Auth + the hardcoded admin uid check), not client identity.
// Letting anyone register a client (as claude.ai's "Register
// automatically" option expects) is safe precisely because registering
// a client gets you nowhere without that admin login.
class FirestoreClientsStore {
  async getClient(clientId) {
    const snap = await db().collection("mcpClients").doc(clientId).get();
    return snap.exists ? snap.data() : undefined;
  }

  async registerClient(client) {
    const clientId = db().collection("mcpClients").doc().id;
    const full = {
      ...client,
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
    };
    // A public client (claude.ai's "Register automatically" / DCR path)
    // has no secret - the schema still includes client_secret as a key,
    // just set to undefined, which Firestore rejects outright. Strip
    // undefined keys before writing; the returned object (what the
    // caller sends back to the client) keeps them as-is.
    const toStore = Object.fromEntries(Object.entries(full).filter(([, value]) => value !== undefined));
    await db().collection("mcpClients").doc(clientId).set(toStore);
    return full;
  }
}

module.exports = { FirestoreClientsStore };
