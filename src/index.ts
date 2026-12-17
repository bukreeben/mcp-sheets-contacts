/**
 * mcp-sheets-contacts — a minimal remote MCP server that lets Claude
 * (claude.ai custom connector) search and add rows in ONE Google Sheet
 * used as a simple CRM.
 *
 * Design principles:
 *  - Exactly two tools: search_contacts, add_contact.
 *    Delete / bulk change tools DO NOT EXIST on this server, so they are
 *    structurally impossible, not merely forbidden.
 *  - No secrets in code: service-account JSON and the bearer token come
 *    from environment variables (host secret store).
 *  - Transport: Streamable HTTP (the transport claude.ai custom
 *    connectors use), stateless mode — simple to host anywhere.
 */
import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createStore } from "./sheets.js";

const PORT = Number(process.env.PORT ?? 3000);
const AUTH_TOKEN = process.env.AUTH_TOKEN; // bearer token Claude presents

const store = createStore();

function buildServer(): McpServer {
  const server = new McpServer({ name: "sheets-contacts", version: "1.0.0" });

  server.registerTool(
    "search_contacts",
    {
      title: "Search contacts",
      description:
        "Search the CRM Google Sheet. Matches the query against name, email, phone, company and notes (case-insensitive substring). Empty query returns the first 20 contacts.",
      inputSchema: { query: z.string().default("") },
    },
    async ({ query }) => {
      const results = await store.search(query);
      return {
        content: [
          {
            type: "text",
            text: results.length
              ? JSON.stringify(results, null, 2)
              : `No contact matches "${query}".`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "add_contact",
    {
      title: "Add a contact",
      description:
        "Append ONE new contact row to the CRM Google Sheet. This is the only write this server can do: rows can never be deleted or bulk-edited through it.",
      inputSchema: {
        name: z.string().min(1),
        email: z.string().default(""),
        phone: z.string().default(""),
        company: z.string().default(""),
        notes: z.string().default(""),
      },
    },
    async ({ name, email, phone, company, notes }) => {
      const { row } = await store.add({ name, email, phone, company, notes });
      return {
        content: [
          { type: "text", text: `Added "${name}" to the sheet (row ${row}).` },
        ],
      };
    },
  );

  return server;
}

const app = express();
app.use(express.json());

// Health check for the hosting platform.
app.get("/healthz", (_req, res) => res.json({ ok: true }));

// Bearer-token gate: Claude's connector sends Authorization: Bearer <token>.
app.use("/mcp", (req, res, next) => {
  if (!AUTH_TOKEN) return next(); // DEMO_MODE convenience; set AUTH_TOKEN in prod
  const header = req.headers.authorization ?? "";
  if (header === `Bearer ${AUTH_TOKEN}`) return next();
  res.status(401).json({ error: "unauthorized" });
});

// Stateless Streamable HTTP: one server+transport per request, no sessions.
app.post("/mcp", async (req, res) => {
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// Method guards required by the spec for stateless servers.
const methodNotAllowed = (_req: express.Request, res: express.Response) =>
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed." },
    id: null,
  });
app.get("/mcp", methodNotAllowed);
app.delete("/mcp", methodNotAllowed);

app.listen(PORT, () => {
  console.log(
    `sheets-contacts MCP server on :${PORT}/mcp` +
      (process.env.DEMO_MODE === "1" ? " (DEMO_MODE, in-memory data)" : ""),
  );
});
