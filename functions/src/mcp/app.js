const express = require("express");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { mcpAuthRouter } = require("@modelcontextprotocol/sdk/server/auth/router.js");
const { requireBearerAuth } = require("@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js");
const { FirestoreOAuthProvider } = require("./firestoreOAuthProvider");
const { registerLoginRoutes } = require("./loginRoutes");
const { registerTools } = require("./tools");

// The Cloud Run URL, NOT the legacy cloudfunctions.net/mcpServer one -
// confirmed by testing (both locally and against a real deploy) that
// the OAuth router's endpoint URLs come out wrong with a path-prefixed
// base: a leading "/" in a path discards the base URL's own path
// entirely per WHATWG URL resolution (new URL("/authorize", "https://
// host/mcpServer") resolves to "https://host/authorize", silently
// dropping "/mcpServer"). The bare Cloud Run origin has no path prefix
// to lose, so this class of bug can't happen. 2nd-gen functions answer
// on both URL forms; this constant has to match whichever one actually
// stays stable for a function named exactly "mcpServer" in this project
// (confirmed via a real deploy - the hash is project-scoped, the same
// across every function here, not per-function-random).
const MCP_BASE_URL = "https://mcpserver-mnb5rjmcsq-uc.a.run.app";
const MCP_RESOURCE_URL = `${MCP_BASE_URL}/mcp`;

const buildApp = () => {
  const app = express();
  // Required behind Cloud Run's load balancer, which always sets
  // X-Forwarded-For - without this, Express's default trust-proxy
  // setting (false) makes express-rate-limit (used internally by the
  // SDK's DCR /register handler) refuse every request with a 500,
  // since it won't trust that header without this being set.
  app.set("trust proxy", true);
  const provider = new FirestoreOAuthProvider(MCP_BASE_URL);

  // Protected Resource Metadata (RFC 9728) is deliberately advertised at
  // the BARE /.well-known/oauth-protected-resource path, not the
  // spec-preferred path-suffixed /.well-known/oauth-protected-resource/mcp
  // form. Confirmed by direct testing against this real deployment: any
  // path ending in exactly "mcp" under .well-known/oauth-protected-
  // resource/ comes back as a 200 with a genuinely empty body -
  // reproduced with three different handlers (the SDK's own, a
  // hand-written duplicate, even after moving the SDK's registration
  // elsewhere) while an otherwise-identical sibling path one segment
  // over (.../debug) works fine every time. That's not an application
  // bug - it's some infrastructure-level interception of that exact
  // path shape (Google Cloud Run/Frontend almost certainly recognizing
  // "mcp" as a reserved keyword), outside anything fixable here. This
  // server only ever exposes one resource anyway, so the bare origin as
  // the resource identifier is a reasonable - not just expedient -
  // choice, not a meaningful spec violation in practice.
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(MCP_BASE_URL),
      baseUrl: new URL(MCP_BASE_URL),
      resourceServerUrl: new URL(MCP_BASE_URL),
      resourceName: "Pokeball League Results Connector",
      scopesSupported: ["mcp"],
    })
  );

  registerLoginRoutes(app);

  const resourceMetadataUrl = `${MCP_BASE_URL}/.well-known/oauth-protected-resource`;
  const mcpHandler = async (req, res) => {
    // Stateless - a fresh server+transport per request, not one shared
    // instance. Cloud Functions instances are ephemeral and can be
    // recycled between requests, so there's no safe way to keep a
    // session alive across them; stateless mode (sessionIdGenerator:
    // undefined) is exactly what the SDK documents for this situation.
    const server = new McpServer({ name: "pokeball-league-results", version: "1.0.0" });
    registerTools(server);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      transport.close();
      server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.log(`mcpHandler error: ${error && error.stack ? error.stack : error}`);
      if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
    }
  };

  app.post("/mcp", requireBearerAuth({ verifier: provider, resourceMetadataUrl }), express.json(), mcpHandler);
  // No server-initiated stream to offer (just tool calls) - explicit
  // 405 is clearer than an implicit 404 for a client that tries GET.
  app.get("/mcp", requireBearerAuth({ verifier: provider, resourceMetadataUrl }), (req, res) => {
    res.status(405).json({ error: "This server only supports POST for /mcp." });
  });

  return app;
};

module.exports = { buildApp, MCP_BASE_URL, MCP_RESOURCE_URL };
