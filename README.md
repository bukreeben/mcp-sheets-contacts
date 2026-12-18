# mcp-sheets-contacts

A minimal **remote MCP server** that lets Claude (claude.ai custom connector) use one Google Sheet as a simple CRM — and nothing more.

- **Two tools only:** `search_contacts` and `add_contact`.
- **Deletes and bulk changes are structurally impossible:** those tools do not exist on the server, and the Google service account only has access to the single Sheet you share with it.
- **No secrets in code:** the service-account JSON and the connector's bearer token live in environment variables (your host's secret store).
- **Transport:** Streamable HTTP (the transport claude.ai custom connectors use), stateless — runs on any free/low-cost Node host (Railway, Render, Fly.io…).

Built with TypeScript and the official [`@modelcontextprotocol/sdk`](https://github.com/modelcontextprotocol/typescript-sdk).

## Try it in 30 seconds (no Google account needed)

```bash
npm install
npm run dev        # builds, then starts with DEMO_MODE=1 (in-memory sample data)
```

Then, in another terminal:

```bash
curl -s -X POST localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_contacts","arguments":{"query":"awa"}}}'
```

## Production setup (Google Sheet)

1. **Create a service account** in Google Cloud Console, enable the Google Sheets API, and download its JSON key.
2. **Share your Sheet** with the service account's email (`…@….iam.gserviceaccount.com`) as *Editor*. The account can open only the files explicitly shared with it — this is the real permission boundary.
3. The Sheet needs a tab (default name `Contacts`) with headers in row 1: `name | email | phone | company | notes`.
4. **Set environment variables** on your host:

| Variable | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | the full JSON key, pasted as one line |
| `SPREADSHEET_ID` | the long id in the Sheet's URL |
| `SHEET_TAB` | tab name (optional, default `Contacts`) |
| `AUTH_TOKEN` | a long random string; Claude must present it |
| `PORT` | set by most hosts automatically |

5. Deploy (`npm run build && npm start`), note your URL: `https://your-app.example.com/mcp`.

## Deploy

**Render (free, one click from the repo):** New + → Blueprint → select this repository. `render.yaml` builds the server and starts it in `DEMO_MODE` (in-memory sample data, reset on every restart), so you get a public URL to try without any Google setup. To use a real Sheet, remove `DEMO_MODE` and fill in `GOOGLE_SERVICE_ACCOUNT_JSON`, `SPREADSHEET_ID` and `AUTH_TOKEN` in the dashboard.

**Any container host (Fly.io, Railway, Cloud Run…):**

```bash
docker build -t mcp-sheets-contacts .
docker run -p 3000:3000 -e DEMO_MODE=1 mcp-sheets-contacts
```

Health check: `GET /healthz`. MCP endpoint: `POST /mcp`.

## Connect it to Claude

In claude.ai → Settings → Connectors → **Add custom connector**:

- **URL:** `https://your-app.example.com/mcp`
- **Authorization:** Bearer token → paste your `AUTH_TOKEN`

Claude will discover the two tools. Ask it *"search our CRM for Dupont"* or *"add contact Jane Roe, jane@acme.com, Acme"*.

## Security model

- **Capability minimalism:** the server's API surface *is* the permission model. There is no code path that deletes or edits existing rows.
- **Narrow Google scope:** the service account sees only the one shared Sheet. Revoke by unsharing the Sheet or deleting the key.
- **Rotatable bearer token:** change `AUTH_TOKEN` on the host and in the connector settings at any time; no redeploy of code needed.
- **Stateless transport:** no sessions, no stored data on the server itself.

## Rotate credentials (runbook)

1. New Google key: create a second key on the service account → update `GOOGLE_SERVICE_ACCOUNT_JSON` → delete the old key.
2. New bearer token: generate (`openssl rand -hex 32`) → update `AUTH_TOKEN` on the host → update the connector in claude.ai.

## License

MIT
