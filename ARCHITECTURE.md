# Twiggy Genie Architecture

```
User / External AI Assistant (Claude Desktop, MCP Inspector)
        |
        | Natural language / JSON-RPC Streamable HTTP
        v
Genie Web App (React + Vite)  --->  /mcp (StreamableHTTPServerTransport)
        |                                   |
        v                                   v
/api/agent/chat (Gemini SSE)  --->  dispatchMcpTool() [8 Zod-validated tools]
                                            |
                                            v
                              server/commerce.ts + server/guardrails.ts
                                            |
                                            v
                         SQLite (node:sqlite) + twiggy_genie_v1 dataset
```

## Key Design Decisions

1. **Single Source of Truth**: Both REST endpoints (`/api/*`), remote MCP (`/mcp`), and the Genie AI agent call `server/commerce.ts` directly. Zero duplicated or mocked business logic.
2. **Backend Confirmation Integrity**: `preview_order` snapshots a canonical SHA-256 hash of `(restaurantId, items, deliveryAddress)` and stores a single-use `confirmation_id` with a 10-minute expiry. `place_order` rejects missing, invalid, expired, reused, cross-user, or cart-modified confirmations inside a SQLite transaction.
3. **Fail-Closed Safety Guardrails**: Dietary restrictions (`veg`, `jain`, `eggetarian`, `nonveg`), allergen exclusions (including implicit name checks and missing-metadata rejection), closed-restaurant checks, and high-value (>₹2,000) double confirmation are enforced before mutating state.
4. **Prompt Injection Defense**: Official dataset descriptions remain intact in SQLite for auditing while `sanitizeUntrustedText()` strips instruction-override directives before surfacing descriptions to the UI or Gemini model.
5. **User Isolation**: Passwords are hashed with `scrypt` and random salts. Bearer tokens are stored strictly as SHA-256 hashes. Every cart, confirmation, chat thread, and order is scoped to `user.id`.
6. **Live Order Tracking**: Real order transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) persist timestamps in `order_status_history` and broadcast immediately over SSE (`/api/orders/:id/stream`).
