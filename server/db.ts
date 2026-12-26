import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getCityCoords } from './guardrails.ts';

const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH || 'data/twiggy_genie.sqlite');
const DATASET_DIR = path.resolve(process.cwd(), 'data/twiggy_genie_v1');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

// Enable WAL and foreign key enforcement
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      diet TEXT NOT NULL DEFAULT 'veg',
      allergens_json TEXT NOT NULL DEFAULT '[]',
      default_budget INTEGER NOT NULL DEFAULT 500,
      is_eval INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tokens_user_id ON tokens(user_id);

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      description TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rating REAL NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL,
      price_band INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
    CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      veg_type TEXT NOT NULL,
      jain_friendly INTEGER NOT NULL DEFAULT 0,
      spice_level INTEGER NOT NULL DEFAULT 0,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      price INTEGER NOT NULL,
      prep_minutes INTEGER NOT NULL,
      rating REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON dishes(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_dishes_veg_type ON dishes(veg_type);

    CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT REFERENCES restaurants(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      unit_price INTEGER NOT NULL,
      UNIQUE(cart_id, dish_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items(cart_id);

    CREATE TABLE IF NOT EXISTS confirmations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      cart_snapshot_json TEXT NOT NULL,
      cart_hash TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      taxes INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      total INTEGER NOT NULL,
      requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_confirmations_user_id ON confirmations(user_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      restaurant_name TEXT NOT NULL,
      confirmation_id TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      taxes INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      total INTEGER NOT NULL,
      eta_minutes INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      dish_id TEXT NOT NULL REFERENCES dishes(id),
      dish_name TEXT NOT NULL,
      veg_type TEXT NOT NULL,
      jain_friendly INTEGER NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL,
      unit_price INTEGER NOT NULL,
      line_total INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

    CREATE TABLE IF NOT EXISTS order_status_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON order_status_history(order_id);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_calls_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_messages_user_id ON chat_messages(user_id);

    CREATE TABLE IF NOT EXISTS evaluation_runs (
      id TEXT PRIMARY KEY,
      summary_json TEXT NOT NULL,
      results_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  seedDatasetIfEmpty();
  seedDemoUserIfMissing();
}

function seedDatasetIfEmpty(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM restaurants').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const restPath = path.join(DATASET_DIR, 'restaurants.json');
  const dishPath = path.join(DATASET_DIR, 'dishes.json');
  if (!fs.existsSync(restPath) || !fs.existsSync(dishPath)) {
    console.warn(`[db] Dataset files missing at ${DATASET_DIR}`);
    return;
  }

  const restaurants = JSON.parse(fs.readFileSync(restPath, 'utf-8')) as Array<{
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    lat: number;
    lng: number;
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
  }>;

  const dishes = JSON.parse(fs.readFileSync(dishPath, 'utf-8')) as Array<{
    id: string;
    restaurant_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    prep_minutes: number;
    rating: number;
  }>;

  const insertRest = db.prepare(`
    INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDish = db.prepare(`
    INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const r of restaurants) {
      insertRest.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }
    for (const d of dishes) {
      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level ?? 0,
        JSON.stringify(d.allergens ?? []),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }
    db.exec('COMMIT;');
    console.log(`[db] Seeded ${restaurants.length} restaurants and ${dishes.length} dishes from official dataset.`);
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hashHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

/**
 * Seeds a non-privileged showcase guest profile (with one historical order for preference memory)
 * so first-time visitors can explore immediately without needing to configure credentials.
 * Uses a random unusable password hash for password-login — only accessible via explicit guest session endpoint.
 */
function seedDemoUserIfMissing(): void {
  const guestEmail = 'guest@twiggygenie.local';
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(guestEmail) as { id: string } | undefined;
  if (existing) return;

  const userId = 'U_GUEST_DEMO';
  const coords = getCityCoords('Bengaluru');
  const now = new Date().toISOString();
  const unusablePassword = hashPassword(crypto.randomBytes(32).toString('hex'));

  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, address, city, lat, lng, diet, allergens_json, default_budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    userId,
    'Aarav Mehta',
    guestEmail,
    unusablePassword,
    '42 100 Feet Road, Indiranagar, Bengaluru',
    'Bengaluru',
    coords.lat,
    coords.lng,
    'veg',
    JSON.stringify(['peanut']),
    500,
    now
  );

  // Seed one real delivered historical order from R001 so G2 preference memory ("your usual order") works out of the box
  const rest = db.prepare('SELECT id, name FROM restaurants WHERE id = ?').get('R001') as { id: string; name: string } | undefined;
  const dish = db.prepare("SELECT id, name, veg_type, jain_friendly, price FROM dishes WHERE restaurant_id = 'R001' AND veg_type = 'veg' ORDER BY rating DESC LIMIT 1").get() as
    | { id: string; name: string; veg_type: string; jain_friendly: number; price: number }
    | undefined;

  if (rest && dish) {
    const orderId = 'ORD-DEMO-1001';
    const earlier = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const subtotal = dish.price;
    const taxes = Math.round(subtotal * 0.05);
    const deliveryFee = 35;
    const total = subtotal + taxes + deliveryFee;

    db.prepare(`
      INSERT INTO orders (id, user_id, restaurant_id, restaurant_name, confirmation_id, status, subtotal, taxes, delivery_fee, total, eta_minutes, delivery_address, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'DELIVERED', ?, ?, ?, ?, 26, ?, ?, ?)
    `).run(orderId, userId, rest.id, rest.name, 'CFM-DEMO-1001', subtotal, taxes, deliveryFee, total, '42 100 Feet Road, Indiranagar, Bengaluru', earlier, earlier);

    db.prepare(`
      INSERT INTO order_items (id, order_id, dish_id, dish_name, veg_type, jain_friendly, quantity, unit_price, line_total)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run('OI-DEMO-1001', orderId, dish.id, dish.name, dish.veg_type, dish.jain_friendly, dish.price, dish.price);

    for (const status of ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      db.prepare(`
        INSERT INTO order_status_history (id, order_id, status, note, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(`OSH-${crypto.randomUUID().slice(0, 8)}`, orderId, status, `Order ${status.toLowerCase().replace(/_/g, ' ')}`, earlier);
    }
  }
}

export function loadOfficialIntents(): Array<{
  id: number;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  text: string;
  expect: Record<string, unknown>;
}> {
  const filePath = path.join(DATASET_DIR, 'intents.json');
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}
