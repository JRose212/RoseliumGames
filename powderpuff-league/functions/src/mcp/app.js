const express = require("express");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { mcpAuthRouter } = require("@modelcontextprotocol/sdk/server/auth/router.js");
const { requireBearerAuth } = require("@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js");
const { FirestoreOAuthProvider } = require("./firestoreOAuthProvider");
const { registerLoginRoutes } = require("./loginRoutes");
const { registerTools } = require("./tools");

// PLACEHOLDER - replace with the real Cloud Run URL after the first
// deploy (`firebase functions:list` or the deploy output shows it), then
// redeploy. Must be the bare Cloud Run origin, not the cloudfunctions.net
// URL or anything with a path - confirmed on the Pokeball League's build
// that a leading "/" in a path discards the base URL's own path entirely
// per WHATWG URL resolution (new URL("/authorize", "https://host/foo")
// resolves to "https://host/authorize", silently dropping "/foo").
const MCP_BASE_URL = "https://mcpserver-964051727934.us-central1.run.app";
const MCP_RESOURCE_URL = `${MCP_BASE_URL}/mcp`;

const buildApp = () => {
  const app = express();
  // Required behind Cloud Run's load balancer, which always sets
  // X-Forwarded-For - without this, Express's default trust-proxy
  // setting (false) makes express-rate-limit (used internally by the
  // SDK's DCR /register handler) refuse every request with a 500.
  app.set("trust proxy", true);
  const provider = new FirestoreOAuthProvider(MCP_BASE_URL);

  // Protected Resource Metadata (RFC 9728) is deliberately advertised at
  // the BARE /.well-known/oauth-protected-resource path, not the
  // spec-preferred path-suffixed /.well-known/oauth-protected-resource/mcp
  // form - confirmed on the Pokeball League's identical deployment that
  // any path ending in exactly "mcp" under .well-known/oauth-protected-
  // resource/ gets intercepted (200, empty body) by Cloud Run/Frontend
  // infrastructure, not this application. This server only ever exposes
  // one resource anyway, so the bare origin as the resource identifier
  // isn't a meaningful spec violation in practice.
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(MCP_BASE_URL),
      baseUrl: new URL(MCP_BASE_URL),
      resourceServerUrl: new URL(MCP_BASE_URL),
      resourceName: "Powderpuff League Results Connector",
      scopesSupported: ["mcp"],
    })
  );

  registerLoginRoutes(app);

  const resourceMetadataUrl = `${MCP_BASE_URL}/.well-known/oauth-protected-resource`;
  const mcpHandler = async (req, res) => {
    // Stateless - a fresh server+transport per request. Cloud Functions
    // instances are ephemeral and can be recycled between requests, so
    // there's no safe way to keep a session alive across them.
    const server = new McpServer({ name: "powderpuff-league-results", version: "1.0.0" });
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
  app.get("/mcp", requireBearerAuth({ verifier: provider, resourceMetadataUrl }), (req, res) => {
    res.status(405).json({ error: "This server only supports POST for /mcp." });
  });

  return app;
};

module.exports = { buildApp, MCP_BASE_URL, MCP_RESOURCE_URL };
