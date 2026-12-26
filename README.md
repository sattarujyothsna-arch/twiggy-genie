# Twiggy Genie

Order food from any AI assistant, over MCP.

## What's Inside

1. **Commerce API (`server/commerce.ts` + `server.ts`)**: Authenticated REST API backed by SQLite (`node:sqlite`, PostgreSQL-compatible schema) seeded verbatim with the official `twiggy_genie_v1` dataset (120 restaurants `R001`–`R120`, 3,000 dishes `D0001`–`D3000`, 40 sample intents).
2. **Remote MCP Server (`server/mcp.ts`)**: Official `@modelcontextprotocol/sdk` Streamable HTTP transport mounted at `/mcp` with per-user bearer-token authentication exposing exactly the 8 required tools:
   - `search_restaurants`
   - `get_menu`
   - `add_to_cart`
   - `view_cart`
   - `preview_order`
   - `place_order`
   - `track_order`
   - `cancel_order`
3. **Genie AI Agent (`server/agent.ts`)**: Multi-turn streaming assistant powered by `@google/genai` (`ai.interactions.create` with `gemini-helium`) calling the exact same validated MCP tool dispatcher with visible tool traces and preference memory.
4. **Code-Level Guardrails (`server/guardrails.ts`)**: Dietary policies (`veg`, `jain`, `eggetarian`, `nonveg`), conservative fail-closed allergen checks, closed-restaurant rejection, prompt-injection sanitization (neutralizing `R023`, `R058`, `R118`), single-use cart-hash-bound `confirmation_id` enforcement, and double confirmation for orders above ₹2,000.
5. **Automated Evaluation (`server/eval.ts`)**: Reproducible 33-case suite combining 25 official `intents.json` cases and 8 targeted security/guardrail/lifecycle traps.

## Environment Variables

See `.env.example`:
- `GEMINI_API_KEY` — required on the server for Genie AI chat (configured via Settings → Secrets).
- `APP_URL` — public app URL.
- `TOKEN_TTL_HOURS` — bearer token expiration (default `24`).
- `HIGH_VALUE_THRESHOLD` — extra confirmation threshold in INR (default `2000`).
- `DATABASE_PATH` — optional SQLite file path.

## Running Locally

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm start
```

## Minting an Evaluation Token

`POST /api/eval/token` accepts both flat and nested profile formats:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
```

Use the returned `token` as `Authorization: Bearer <token>` against both `/api/*` and `/mcp`.

## Connecting an MCP Client

```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer <YOUR_TOKEN>" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```
