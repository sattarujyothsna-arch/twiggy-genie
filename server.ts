import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { initDatabase, loadOfficialIntents } from './server/db.ts';
import {
  createEvalUserAndToken,
  createGuestDemoSession,
  loginUser,
  registerUser,
  requireAuth,
  revokeToken,
  updateUserProfile,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  CommerceError,
  addToCart,
  cancelOrder,
  clearCart,
  getCart,
  getMenu,
  getPopularDishes,
  getRestaurantById,
  getUsualOrderSuggestion,
  listOrders,
  orderEvents,
  placeOrder,
  previewOrder,
  removeCartItem,
  reorderFromOrder,
  searchRestaurants,
  simulateAdvanceOrder,
  trackOrder,
  updateCartItemQuantity,
} from './server/commerce.ts';
import { getMcpToolDocs, handleMcpHttpRequest } from './server/mcp.ts';
import { clearChatHistory, getChatHistory, streamGenieChatTurn } from './server/agent.ts';
import { getRecentEvaluationRuns, runAutomatedEvaluation } from './server/eval.ts';
import { HIGH_VALUE_THRESHOLD, KNOWN_ALLERGENS, SUPPORTED_CITIES } from './server/guardrails.ts';

const PORT = Number(process.env.PORT || 3000);

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Disciplined CORS: allow same-origin and explicitly configured origins (never wildcard '*' with auth)
const extraOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin) {
    let allowed = extraOrigins.includes(origin);
    if (!allowed && host) {
      try {
        const parsed = new URL(origin);
        allowed = parsed.host === host;
      } catch {
        allowed = false;
      }
    }
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Helper to map Commerce/Zod errors cleanly
function sendError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
      code: 'VALIDATION_ERROR',
    });
    return;
  }
  const status = (err as { status?: number })?.status || 500;
  res.status(status).json({
    error: err instanceof Error ? err.message : 'Internal server error',
    code: 'SERVER_ERROR',
  });
}

// =========================================================================
// PUBLIC METADATA & HEALTH
// =========================================================================
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Twiggy Genie Commerce API & MCP Server',
    mcp_endpoint: '/mcp',
    ai_configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

app.get('/api/meta', (_req, res) => {
  res.json({
    cities: Object.keys(SUPPORTED_CITIES),
    cuisines: ['South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Desserts', 'Healthy', 'Seafood'],
    allergens: [...KNOWN_ALLERGENS],
    diets: ['veg', 'jain', 'eggetarian', 'nonveg'],
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    mcp_endpoint: '/mcp',
    mcp_tools: getMcpToolDocs(),
  });
});

// =========================================================================
// M1 — AUTHENTICATION & EVALUATION TOKEN CONTRACT
// =========================================================================
app.post('/api/auth/register', (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(100),
      email: z.string().email(),
      password: z.string().min(6).max(128),
      address: z.string().max(300).optional(),
      city: z.string().optional(),
      diet: z.string().optional(),
      allergens: z.array(z.string()).optional(),
      default_budget: z.number().finite().min(50).max(50000).optional(),
    });
    const body = schema.parse(req.body);
    const result = registerUser({
      name: body.name,
      email: body.email,
      password: body.password,
      address: body.address,
      city: body.city,
      diet: body.diet,
      allergens: body.allergens,
      defaultBudget: body.default_budget,
    });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const body = schema.parse(req.body);
    const result = loginUser(body.email, body.password);
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

// Non-privileged showcase guest session for frictionless demo exploration
app.post('/api/auth/guest', (_req, res) => {
  try {
    const result = createGuestDemoSession();
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.bearerToken) revokeToken(req.bearerToken);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

app.patch('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(100).optional(),
      address: z.string().min(3).max(300).optional(),
      city: z.string().optional(),
      diet: z.string().optional(),
      allergens: z.array(z.string()).optional(),
      default_budget: z.number().finite().min(50).max(50000).optional(),
    });
    const body = schema.parse(req.body);
    const user = updateUserProfile(req.user!.id, {
      name: body.name,
      address: body.address,
      city: body.city,
      diet: body.diet,
      allergens: body.allergens,
      defaultBudget: body.default_budget,
    });
    res.json({ user });
  } catch (err) {
    sendError(res, err);
  }
});

/**
 * REQUIRED AUTOMATED EVALUATION CONTRACT:
 * POST /api/eval/token
 * Accepts both flat { diet, allergens, city, budget } AND nested { profile: { ... } }.
 */
app.post('/api/eval/token', (req, res) => {
  try {
    const profileSchema = z.object({
      diet: z.string().optional(),
      allergens: z.array(z.string()).optional(),
      city: z.string().optional(),
      budget: z.number().finite().min(50).max(50000).optional(),
      name: z.string().optional(),
      address: z.string().optional(),
    });
    const raw = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const candidate =
      raw.profile && typeof raw.profile === 'object' ? (raw.profile as Record<string, unknown>) : raw;
    const profile = profileSchema.parse(candidate);
    const created = createEvalUserAndToken(profile);
    res.status(201).json({
      token: created.token,
      expires_at: created.expiresAt,
      user: created.user,
    });
  } catch (err) {
    sendError(res, err);
  }
});

// =========================================================================
// M2 — COMMERCE REST API (Authenticated, shared logic with MCP server)
// =========================================================================
app.get('/api/restaurants', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const restaurants = searchRestaurants(req.user!, {
      query: typeof q.query === 'string' ? q.query : undefined,
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      veg_only: q.veg_only === 'true',
      diet: typeof q.diet === 'string' ? q.diet : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      open_only: q.open_only === 'true',
      max_eta: q.max_eta ? Number(q.max_eta) : undefined,
      limit: q.limit ? Number(q.limit) : 120,
    });
    res.json({ count: restaurants.length, restaurants });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/dishes/popular', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 8;
    const dishes = getPopularDishes(req.user!, Math.max(1, Math.min(24, limit)));
    res.json({ dishes });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/restaurants/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const restaurant = getRestaurantById(req.user!, String(req.params.id));
    res.json({ restaurant });
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/restaurants/:id/menu', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const q = req.query;
    const menu = getMenu(req.user!, String(req.params.id), {
      safe_only: q.safe_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
    });
    res.json(menu);
  } catch (err) {
    sendError(res, err);
  }
});

// Cart endpoints
app.get('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(getCart(req.user!));
});

app.post('/api/cart/items', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      dish_id: z.string().min(1),
      quantity: z.number().int().min(1).max(50).optional(),
      replace_cart: z.boolean().optional(),
    });
    const body = schema.parse(req.body);
    const cart = addToCart(req.user!, body.dish_id, body.quantity ?? 1, body.replace_cart ?? false);
    res.json(cart);
  } catch (err) {
    sendError(res, err);
  }
});

app.patch('/api/cart/items/:dishId', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      quantity: z.number().int().min(0).max(50),
    });
    const body = schema.parse(req.body);
    const cart = updateCartItemQuantity(req.user!, String(req.params.dishId), body.quantity);
    res.json(cart);
  } catch (err) {
    sendError(res, err);
  }
});

app.delete('/api/cart/items/:dishId', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const cart = removeCartItem(req.user!, String(req.params.dishId));
    res.json(cart);
  } catch (err) {
    sendError(res, err);
  }
});

app.delete('/api/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(clearCart(req.user!));
});

// Order Preview, Place, List, Track, Cancel, Simulator, Reorder
app.post('/api/orders/preview', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(previewOrder(req.user!));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const schema = z.object({
      confirmation_id: z.string().min(1),
      confirm_high_value: z.boolean().optional(),
    });
    const body = schema.parse(req.body);
    const order = placeOrder(req.user!, body.confirmation_id, body.confirm_high_value ?? false);
    res.status(201).json(order);
  } catch (err) {
    sendError(res, err);
  }
});

app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ orders: listOrders(req.user!) });
});

app.get('/api/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(trackOrder(req.user!, String(req.params.id)));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    res.json(cancelOrder(req.user!, String(req.params.id), reason));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/orders/:id/simulate', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const targetStatus = typeof req.body?.status === 'string' ? req.body.status : undefined;
    res.json(simulateAdvanceOrder(req.user!, String(req.params.id), targetStatus));
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/orders/:id/reorder', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    res.json(reorderFromOrder(req.user!, String(req.params.id)));
  } catch (err) {
    sendError(res, err);
  }
});

// G3 — Live Order Tracking via SSE
app.get('/api/orders/:id/stream', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const initial = trackOrder(req.user!, String(req.params.id));
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`event: order_update\ndata: ${JSON.stringify(initial)}\n\n`);

    const onUpdate = (updated: unknown) => {
      res.write(`event: order_update\ndata: ${JSON.stringify(updated)}\n\n`);
    };
    const eventKey = `order:${initial.id}`;
    orderEvents.on(eventKey, onUpdate);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      orderEvents.off(eventKey, onUpdate);
    });
  } catch (err) {
    sendError(res, err);
  }
});

// G2 — Preference Memory
app.get('/api/usual-order', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(getUsualOrderSuggestion(req.user!));
});

// =========================================================================
// M4 + G1 — GENIE AI AGENT (Streaming SSE with visible MCP tool traces)
// =========================================================================
app.get('/api/agent/history', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ messages: getChatHistory(req.user!.id) });
});

app.delete('/api/agent/history', requireAuth, (req: AuthenticatedRequest, res) => {
  clearChatHistory(req.user!.id);
  res.json({ ok: true });
});

app.post('/api/agent/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }
  if (message.length > 2000) {
    res.status(400).json({ error: 'Message is too long (max 2000 characters).' });
    return;
  }
  await streamGenieChatTurn(req.user!, message, res);
});

// =========================================================================
// M6 — AUTOMATED EVALUATIONS
// =========================================================================
app.get('/api/eval/intents', (_req, res) => {
  res.json({ intents: loadOfficialIntents() });
});

app.get('/api/eval/runs', (_req, res) => {
  res.json({ runs: getRecentEvaluationRuns(5) });
});

app.post('/api/eval/run', (_req, res) => {
  try {
    const summary = runAutomatedEvaluation();
    res.json(summary);
  } catch (err) {
    sendError(res, err);
  }
});

// =========================================================================
// M3 — REMOTE MCP SERVER (Streamable HTTP, Bearer Auth, 8 exact tools)
// =========================================================================
app.all('/mcp', async (req: Request, res: Response) => {
  await handleMcpHttpRequest(req, res);
});

// =========================================================================
// FRONTEND SERVING (Vite dev middleware in dev, dist/ in production)
// =========================================================================
async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[twiggy-genie] Server listening on http://0.0.0.0:${PORT}`);
    console.log(`[twiggy-genie] Remote MCP Streamable HTTP endpoint: http://0.0.0.0:${PORT}/mcp`);
  });
}

start().catch((err) => {
  console.error('[twiggy-genie] Failed to start server:', err);
  process.exit(1);
});
