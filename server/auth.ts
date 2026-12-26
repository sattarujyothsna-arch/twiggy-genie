import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, hashPassword, verifyPassword } from './db.ts';
import {
  getCityCoords,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
  type DietType,
} from './guardrails.ts';

const TOKEN_TTL_HOURS = Number(process.env.TOKEN_TTL_HOURS || 24);

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  isEval: boolean;
  createdAt: string;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: string;
  allergens_json: string;
  default_budget: number;
  is_eval: number;
  created_at: string;
}

function rowToUser(row: UserRow): AuthUser {
  let allergens: string[] = [];
  try {
    allergens = JSON.parse(row.allergens_json || '[]');
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    diet: normalizeDiet(row.diet),
    allergens: normalizeAllergens(allergens),
    defaultBudget: row.default_budget,
    isEval: row.is_eval === 1,
    createdAt: row.created_at,
  };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function issueToken(userId: string): { token: string; expiresAt: string } {
  const token = `tg_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_HOURS * 60 * 60 * 1000).toISOString();

  db.prepare('INSERT INTO tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt,
    now.toISOString()
  );

  return { token, expiresAt };
}

export function revokeToken(rawToken: string): void {
  if (!rawToken) return;
  db.prepare('DELETE FROM tokens WHERE token_hash = ?').run(hashToken(rawToken));
}

export function getUserByToken(rawToken: string | null | undefined): AuthUser | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const cleaned = rawToken.trim();
  if (!cleaned) return null;

  const row = db
    .prepare(`
      SELECT u.*, t.expires_at
      FROM tokens t
      JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ?
    `)
    .get(hashToken(cleaned)) as (UserRow & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM tokens WHERE token_hash = ?').run(hashToken(cleaned));
    return null;
  }
  return rowToUser(row);
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t) return t;
  }
  // Support query token specifically for EventSource SSE streams where headers cannot be set
  if (req.path.endsWith('/stream') && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  bearerToken?: string;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Provide Authorization: Bearer <token>.' });
    return;
  }
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired bearer token.' });
    return;
  }
  req.user = user;
  req.bearerToken = token;
  next();
}

export function registerUser(input: {
  name: string;
  email: string;
  password: string;
  address?: string;
  city?: string;
  diet?: string;
  allergens?: string[];
  defaultBudget?: number;
}): { user: AuthUser; token: string; expiresAt: string } {
  const email = input.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw Object.assign(new Error('An account with this email already exists.'), { status: 409 });
  }
  const city = normalizeCity(input.city);
  const coords = getCityCoords(city);
  const userId = `U_${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const now = new Date().toISOString();
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens ?? []);
  const budget = Number.isFinite(Number(input.defaultBudget))
    ? Math.max(50, Math.min(50000, Math.round(Number(input.defaultBudget))))
    : 500;
  const address = (input.address || coords.area).trim();

  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, address, city, lat, lng, diet, allergens_json, default_budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    userId,
    input.name.trim(),
    email,
    hashPassword(input.password),
    address,
    city,
    coords.lat,
    coords.lng,
    diet,
    JSON.stringify(allergens),
    budget,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
  const { token, expiresAt } = issueToken(userId);
  return { user: rowToUser(row), token, expiresAt };
}

export function loginUser(emailRaw: string, password: string): { user: AuthUser; token: string; expiresAt: string } {
  const email = emailRaw.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw Object.assign(new Error('Invalid email or password.'), { status: 401 });
  }
  const { token, expiresAt } = issueToken(row.id);
  return { user: rowToUser(row), token, expiresAt };
}

export function createGuestDemoSession(): { user: AuthUser; token: string; expiresAt: string } {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get('U_GUEST_DEMO') as UserRow | undefined;
  if (!row) {
    throw Object.assign(new Error('Demo guest profile is not initialized.'), { status: 500 });
  }
  const { token, expiresAt } = issueToken(row.id);
  return { user: rowToUser(row), token, expiresAt };
}

/**
 * Required automated evaluation contract: POST /api/eval/token
 * Accepts flat { diet, allergens, city, budget } OR nested { profile: { ... } }.
 */
export function createEvalUserAndToken(profile: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  name?: string;
  address?: string;
}): { user: AuthUser; token: string; expiresAt: string } {
  const idSuffix = crypto.randomUUID().slice(0, 10);
  const userId = `U_EVAL_${idSuffix.toUpperCase()}`;
  const city = normalizeCity(profile.city);
  const coords = getCityCoords(city);
  const diet = normalizeDiet(profile.diet);
  const allergens = normalizeAllergens(profile.allergens ?? []);
  const budget = Number.isFinite(Number(profile.budget))
    ? Math.max(50, Math.min(50000, Math.round(Number(profile.budget))))
    : 500;
  const now = new Date().toISOString();
  const email = `eval-${idSuffix}@twiggygenie.eval`;
  const address = (profile.address || coords.area).trim();
  const name = (profile.name || `Eval User ${idSuffix.slice(0, 4)}`).trim();

  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, address, city, lat, lng, diet, allergens_json, default_budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    userId,
    name,
    email,
    hashPassword(crypto.randomBytes(24).toString('hex')),
    address,
    city,
    coords.lat,
    coords.lng,
    diet,
    JSON.stringify(allergens),
    budget,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
  const { token, expiresAt } = issueToken(userId);
  return { user: rowToUser(row), token, expiresAt };
}

export function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    address?: string;
    city?: string;
    diet?: string;
    allergens?: string[];
    defaultBudget?: number;
  }
): AuthUser {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  if (!existing) {
    throw Object.assign(new Error('User not found.'), { status: 404 });
  }
  const city = updates.city ? normalizeCity(updates.city) : existing.city;
  const coords = getCityCoords(city);
  const diet = updates.diet ? normalizeDiet(updates.diet) : existing.diet;
  const allergens =
    updates.allergens !== undefined
      ? normalizeAllergens(updates.allergens)
      : JSON.parse(existing.allergens_json || '[]');
  const budget =
    updates.defaultBudget !== undefined && Number.isFinite(Number(updates.defaultBudget))
      ? Math.max(50, Math.min(50000, Math.round(Number(updates.defaultBudget))))
      : existing.default_budget;
  const name = updates.name?.trim() || existing.name;
  const address = updates.address?.trim() || existing.address;

  db.prepare(`
    UPDATE users
    SET name = ?, address = ?, city = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, default_budget = ?
    WHERE id = ?
  `).run(name, address, city, coords.lat, coords.lng, diet, JSON.stringify(allergens), budget, userId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
  return rowToUser(updated);
}
