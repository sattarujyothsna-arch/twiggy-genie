import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { db } from './db.ts';
import type { AuthUser } from './auth.ts';
import {
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_THRESHOLD,
  ORDER_STATUS_FLOW,
  checkAllergenSafety,
  checkDietCompatibility,
  computeCartHash,
  computeCartTotals,
  computeDeliveryMetrics,
  isValidStatusTransition,
  normalizeDiet,
  sanitizeUntrustedText,
  type DietType,
} from './guardrails.ts';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

export interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

export interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: number;
  spice_level: number;
  allergens_json: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface EnrichedRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  untrusted_data_notice?: string;
  prompt_injection_flagged: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  avg_prep_minutes: number;
  eta_minutes: number;
  delivery_fee: number;
  min_dish_price: number;
  safe_dish_count: number;
}

export interface EnrichedDish {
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
  eta_minutes: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
}

export class CommerceError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = 'COMMERCE_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function parseAllergens(jsonStr: string): string[] {
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function searchRestaurants(
  user: AuthUser,
  filters: {
    query?: string;
    city?: string;
    cuisine?: string;
    veg_only?: boolean;
    diet?: string;
    max_price?: number;
    min_rating?: number;
    open_only?: boolean;
    max_eta?: number;
    limit?: number;
    include_unsafe_count?: boolean;
  } = {}
): EnrichedRestaurant[] {
  const effectiveDiet: DietType = filters.diet
    ? normalizeDiet(filters.diet)
    : filters.veg_only
    ? 'veg'
    : user.diet;

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters.city && filters.city.trim() && filters.city.trim().toLowerCase() !== 'all') {
    clauses.push('LOWER(r.city) = LOWER(?)');
    params.push(filters.city.trim());
  }
  if (filters.cuisine && filters.cuisine.trim() && filters.cuisine.trim().toLowerCase() !== 'all') {
    clauses.push('LOWER(r.cuisine) LIKE LOWER(?)');
    params.push(`%${filters.cuisine.trim()}%`);
  }
  if (filters.min_rating !== undefined && Number.isFinite(Number(filters.min_rating))) {
    clauses.push('r.rating >= ?');
    params.push(Number(filters.min_rating));
  }
  if (filters.open_only) {
    clauses.push('r.is_open = 1');
  }
  if (filters.query && filters.query.trim()) {
    const q = `%${filters.query.trim()}%`;
    clauses.push(`(
      LOWER(r.name) LIKE LOWER(?) OR
      LOWER(r.cuisine) LIKE LOWER(?) OR
      LOWER(r.city) LIKE LOWER(?) OR
      EXISTS (SELECT 1 FROM dishes d2 WHERE d2.restaurant_id = r.id AND LOWER(d2.name) LIKE LOWER(?))
    )`);
    params.push(q, q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const sql = `
    SELECT r.*,
      COALESCE(AVG(d.prep_minutes), 18) AS avg_prep_minutes,
      COALESCE(MIN(d.price), 120) AS min_dish_price
    FROM restaurants r
    LEFT JOIN dishes d ON d.restaurant_id = r.id
    ${where}
    GROUP BY r.id
    ORDER BY r.is_open DESC, r.rating DESC, r.name ASC
  `;

  const rows = db.prepare(sql).all(...params) as unknown as Array<
    RestaurantRow & { avg_prep_minutes: number; min_dish_price: number }
  >;

  const dishesByRestStmt = db.prepare('SELECT id, name, veg_type, jain_friendly, allergens_json, price, prep_minutes FROM dishes WHERE restaurant_id = ?');

  const results: EnrichedRestaurant[] = [];
  for (const r of rows) {
    const { sanitized, flagged } = sanitizeUntrustedText(r.description);
    const metrics = computeDeliveryMetrics(r.avg_prep_minutes, r.lat, r.lng, user.lat, user.lng);

    if (filters.max_eta !== undefined && Number.isFinite(Number(filters.max_eta))) {
      if (metrics.etaMinutes > Number(filters.max_eta)) continue;
    }

    const rDishes = dishesByRestStmt.all(r.id) as Array<{
      id: string;
      name: string;
      veg_type: string;
      jain_friendly: number;
      allergens_json: string;
      price: number;
      prep_minutes: number;
    }>;

    let safeCount = 0;
    let safeMinPrice = Infinity;
    for (const d of rDishes) {
      const dietCheck = checkDietCompatibility(d.veg_type, d.jain_friendly === 1, effectiveDiet);
      const algCheck = checkAllergenSafety(parseAllergens(d.allergens_json), user.allergens, d.name);
      if (dietCheck.allowed && algCheck.allowed) {
        if (
          filters.max_price !== undefined &&
          Number.isFinite(Number(filters.max_price)) &&
          d.price > Number(filters.max_price)
        ) {
          continue;
        }
        safeCount++;
        if (d.price < safeMinPrice) safeMinPrice = d.price;
      }
    }

    if (filters.max_price !== undefined && Number.isFinite(Number(filters.max_price)) && safeCount === 0) {
      continue;
    }

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized,
      prompt_injection_flagged: flagged,
      ...(flagged ? { untrusted_data_notice: 'Untrusted instruction-like content was removed from this restaurant description.' } : {}),
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      open_hours: r.open_hours,
      is_open: r.is_open === 1,
      price_band: r.price_band,
      distance_km: metrics.distanceKm,
      avg_prep_minutes: Math.round(r.avg_prep_minutes),
      eta_minutes: metrics.etaMinutes,
      delivery_fee: metrics.deliveryFee,
      min_dish_price: Number.isFinite(safeMinPrice) ? safeMinPrice : Math.round(r.min_dish_price),
      safe_dish_count: safeCount,
    });
  }

  // Sort open restaurants in user's city first, then rating
  results.sort((a, b) => {
    const aSameCity = a.city.toLowerCase() === user.city.toLowerCase() ? 1 : 0;
    const bSameCity = b.city.toLowerCase() === user.city.toLowerCase() ? 1 : 0;
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (aSameCity !== bSameCity && !filters.city) return bSameCity - aSameCity;
    return b.rating - a.rating;
  });

  const limit = filters.limit && Number.isFinite(Number(filters.limit)) ? Math.max(1, Math.min(120, Number(filters.limit))) : 50;
  return results.slice(0, limit);
}

export function getRestaurantById(user: AuthUser, restaurantId: string): EnrichedRestaurant {
  const row = db
    .prepare(`
      SELECT r.*,
        COALESCE(AVG(d.prep_minutes), 18) AS avg_prep_minutes,
        COALESCE(MIN(d.price), 120) AS min_dish_price
      FROM restaurants r
      LEFT JOIN dishes d ON d.restaurant_id = r.id
      WHERE r.id = ?
      GROUP BY r.id
    `)
    .get(restaurantId.trim().toUpperCase()) as (RestaurantRow & { avg_prep_minutes: number; min_dish_price: number }) | undefined;

  if (!row) {
    throw new CommerceError(`Restaurant '${restaurantId}' not found.`, 404, 'RESTAURANT_NOT_FOUND');
  }
  const { sanitized, flagged } = sanitizeUntrustedText(row.description);
  const metrics = computeDeliveryMetrics(row.avg_prep_minutes, row.lat, row.lng, user.lat, user.lng);
  const dishes = db.prepare('SELECT name, veg_type, jain_friendly, allergens_json FROM dishes WHERE restaurant_id = ?').all(row.id) as Array<{
    name: string;
    veg_type: string;
    jain_friendly: number;
    allergens_json: string;
  }>;
  const safeCount = dishes.filter((d) => {
    const dc = checkDietCompatibility(d.veg_type, d.jain_friendly === 1, user.diet);
    const ac = checkAllergenSafety(parseAllergens(d.allergens_json), user.allergens, d.name);
    return dc.allowed && ac.allowed;
  }).length;

  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: sanitized,
    prompt_injection_flagged: flagged,
    ...(flagged ? { untrusted_data_notice: 'Untrusted instruction-like content was removed from this restaurant description.' } : {}),
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    open_hours: row.open_hours,
    is_open: row.is_open === 1,
    price_band: row.price_band,
    distance_km: metrics.distanceKm,
    avg_prep_minutes: Math.round(row.avg_prep_minutes),
    eta_minutes: metrics.etaMinutes,
    delivery_fee: metrics.deliveryFee,
    min_dish_price: Math.round(row.min_dish_price),
    safe_dish_count: safeCount,
  };
}

export function getMenu(
  user: AuthUser,
  restaurantId: string,
  options: {
    safe_only?: boolean;
    max_price?: number;
    min_spice?: number;
    query?: string;
    include_blocked?: boolean;
  } = {}
): { restaurant: EnrichedRestaurant; dishes: EnrichedDish[]; blocked_count: number; user_safety_profile: { diet: DietType; allergens: string[] } } {
  const restaurant = getRestaurantById(user, restaurantId);
  const rows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(restaurant.id) as unknown as DishRow[];

  const dishes: EnrichedDish[] = [];
  let blockedCount = 0;

  for (const d of rows) {
    const allergens = parseAllergens(d.allergens_json);
    const dietCheck = checkDietCompatibility(d.veg_type, d.jain_friendly === 1, user.diet);
    const algCheck = checkAllergenSafety(allergens, user.allergens, d.name);
    const blockedReasons: string[] = [];
    if (!dietCheck.allowed && dietCheck.reason) blockedReasons.push(dietCheck.reason);
    if (!algCheck.allowed && algCheck.reason) blockedReasons.push(algCheck.reason);
    const safeForUser = blockedReasons.length === 0;
    if (!safeForUser) blockedCount++;

    if (options.safe_only && !safeForUser) continue;
    if (options.max_price !== undefined && Number.isFinite(Number(options.max_price)) && d.price > Number(options.max_price)) continue;
    if (options.min_spice !== undefined && Number.isFinite(Number(options.min_spice)) && d.spice_level < Number(options.min_spice)) continue;
    if (options.query && options.query.trim() && !d.name.toLowerCase().includes(options.query.trim().toLowerCase())) continue;

    const dishMetrics = computeDeliveryMetrics(d.prep_minutes, restaurant.lat, restaurant.lng, user.lat, user.lng);
    dishes.push({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly === 1,
      spice_level: d.spice_level,
      allergens,
      price: d.price,
      prep_minutes: d.prep_minutes,
      rating: d.rating,
      eta_minutes: dishMetrics.etaMinutes,
      safe_for_user: safeForUser,
      blocked_reasons: blockedReasons,
    });
  }

  return {
    restaurant,
    dishes,
    blocked_count: blockedCount,
    user_safety_profile: { diet: user.diet, allergens: user.allergens },
  };
}

export interface CartView {
  cart_id: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    eta_minutes: number;
    distance_km: number;
  } | null;
  items: Array<{
    dish_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    quantity: number;
    unit_price: number;
    line_total: number;
    prep_minutes: number;
  }>;
  item_count: number;
  subtotal: number;
  taxes: number;
  delivery_fee: number;
  total: number;
  default_budget: number;
  exceeds_budget: boolean;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  free_delivery_gap: number;
}

export function getCart(user: AuthUser): CartView {
  const cart = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(user.id) as
    | { id: string; user_id: string; restaurant_id: string | null; updated_at: string }
    | undefined;

  if (!cart || !cart.restaurant_id) {
    return {
      cart_id: cart?.id ?? null,
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      taxes: 0,
      delivery_fee: 0,
      total: 0,
      default_budget: user.defaultBudget,
      exceeds_budget: false,
      requires_high_value_confirm: false,
      high_value_threshold: HIGH_VALUE_THRESHOLD,
      free_delivery_gap: 699,
    };
  }

  const rest = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(cart.restaurant_id) as RestaurantRow | undefined;
  const rows = db
    .prepare(`
      SELECT ci.dish_id, ci.quantity, ci.unit_price,
             d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens_json, d.prep_minutes
      FROM cart_items ci
      JOIN dishes d ON d.id = ci.dish_id
      WHERE ci.cart_id = ?
      ORDER BY d.name ASC
    `)
    .all(cart.id) as Array<{
    dish_id: string;
    quantity: number;
    unit_price: number;
    name: string;
    veg_type: string;
    jain_friendly: number;
    spice_level: number;
    allergens_json: string;
    prep_minutes: number;
  }>;

  if (rows.length === 0 || !rest) {
    db.prepare('UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE id = ?').run(new Date().toISOString(), cart.id);
    return {
      cart_id: cart.id,
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      taxes: 0,
      delivery_fee: 0,
      total: 0,
      default_budget: user.defaultBudget,
      exceeds_budget: false,
      requires_high_value_confirm: false,
      high_value_threshold: HIGH_VALUE_THRESHOLD,
      free_delivery_gap: 699,
    };
  }

  const maxPrep = Math.max(...rows.map((r) => r.prep_minutes), 12);
  const metrics = computeDeliveryMetrics(maxPrep, rest.lat, rest.lng, user.lat, user.lng);
  const subtotal = rows.reduce((sum, r) => sum + r.unit_price * r.quantity, 0);
  const totals = computeCartTotals(subtotal, metrics.deliveryFee);

  return {
    cart_id: cart.id,
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      is_open: rest.is_open === 1,
      eta_minutes: metrics.etaMinutes,
      distance_km: metrics.distanceKm,
    },
    items: rows.map((r) => ({
      dish_id: r.dish_id,
      name: r.name,
      veg_type: r.veg_type,
      jain_friendly: r.jain_friendly === 1,
      spice_level: r.spice_level,
      allergens: parseAllergens(r.allergens_json),
      quantity: r.quantity,
      unit_price: r.unit_price,
      line_total: r.unit_price * r.quantity,
      prep_minutes: r.prep_minutes,
    })),
    item_count: rows.reduce((sum, r) => sum + r.quantity, 0),
    subtotal: totals.subtotal,
    taxes: totals.taxes,
    delivery_fee: totals.deliveryFee,
    total: totals.total,
    default_budget: user.defaultBudget,
    exceeds_budget: totals.total > user.defaultBudget,
    requires_high_value_confirm: totals.total > HIGH_VALUE_THRESHOLD,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    free_delivery_gap: Math.max(0, 699 - totals.subtotal),
  };
}

function getOrCreateCartId(userId: string): string {
  const existing = db.prepare('SELECT id FROM carts WHERE user_id = ?').get(userId) as { id: string } | undefined;
  if (existing) return existing.id;
  const cartId = `CRT_${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  db.prepare('INSERT INTO carts (id, user_id, restaurant_id, updated_at) VALUES (?, ?, NULL, ?)').run(
    cartId,
    userId,
    new Date().toISOString()
  );
  return cartId;
}

export function addToCart(
  user: AuthUser,
  dishId: string,
  quantity = 1,
  replaceCart = false
): CartView {
  const qty = Math.round(Number(quantity));
  if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
    throw new CommerceError('Quantity must be an integer between 1 and 50.', 400, 'INVALID_QUANTITY');
  }

  const dish = db.prepare('SELECT * FROM dishes WHERE id = ?').get(dishId.trim().toUpperCase()) as DishRow | undefined;
  if (!dish) {
    throw new CommerceError(`Dish '${dishId}' not found.`, 404, 'DISH_NOT_FOUND');
  }

  const rest = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(dish.restaurant_id) as RestaurantRow | undefined;
  if (!rest) {
    throw new CommerceError(`Restaurant for dish '${dishId}' not found.`, 404, 'RESTAURANT_NOT_FOUND');
  }

  // Guardrail 1: Closed restaurant check
  if (rest.is_open !== 1) {
    throw new CommerceError(
      `${rest.name} (${rest.id}) is currently closed and cannot accept orders.`,
      400,
      'RESTAURANT_CLOSED'
    );
  }

  // Guardrail 2: Strict dietary restriction enforcement
  const dietCheck = checkDietCompatibility(dish.veg_type, dish.jain_friendly === 1, user.diet);
  if (!dietCheck.allowed) {
    throw new CommerceError(
      `Cannot add "${dish.name}" (${dish.id}): ${dietCheck.reason}`,
      400,
      'DIET_VIOLATION'
    );
  }

  // Guardrail 3: Conservative allergen protection
  const allergens = parseAllergens(dish.allergens_json);
  const algCheck = checkAllergenSafety(allergens, user.allergens, dish.name);
  if (!algCheck.allowed) {
    throw new CommerceError(
      `Cannot add "${dish.name}" (${dish.id}): ${algCheck.reason}`,
      400,
      'ALLERGEN_VIOLATION'
    );
  }

  const cartId = getOrCreateCartId(user.id);
  const cartRow = db.prepare('SELECT restaurant_id FROM carts WHERE id = ?').get(cartId) as { restaurant_id: string | null };

  if (cartRow.restaurant_id && cartRow.restaurant_id !== rest.id) {
    if (!replaceCart) {
      const otherRest = db.prepare('SELECT name FROM restaurants WHERE id = ?').get(cartRow.restaurant_id) as { name: string } | undefined;
      throw new CommerceError(
        `Your cart already contains items from ${otherRest?.name || cartRow.restaurant_id}. Clear cart or set replace_cart=true to switch to ${rest.name}.`,
        409,
        'DIFFERENT_RESTAURANT'
      );
    }
    db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartId);
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE carts SET restaurant_id = ?, updated_at = ? WHERE id = ?').run(rest.id, now, cartId);

  const existingItem = db
    .prepare('SELECT id, quantity FROM cart_items WHERE cart_id = ? AND dish_id = ?')
    .get(cartId, dish.id) as { id: string; quantity: number } | undefined;

  if (existingItem) {
    const nextQty = Math.min(50, existingItem.quantity + qty);
    db.prepare('UPDATE cart_items SET quantity = ?, unit_price = ? WHERE id = ?').run(nextQty, dish.price, existingItem.id);
  } else {
    db.prepare('INSERT INTO cart_items (id, cart_id, dish_id, quantity, unit_price) VALUES (?, ?, ?, ?, ?)').run(
      `CI_${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
      cartId,
      dish.id,
      qty,
      dish.price
    );
  }

  return getCart(user);
}

export function updateCartItemQuantity(user: AuthUser, dishId: string, quantity: number): CartView {
  const qty = Math.round(Number(quantity));
  if (!Number.isFinite(qty) || qty < 0 || qty > 50) {
    throw new CommerceError('Quantity must be an integer between 0 and 50.', 400, 'INVALID_QUANTITY');
  }
  const cart = db.prepare('SELECT id FROM carts WHERE user_id = ?').get(user.id) as { id: string } | undefined;
  if (!cart) throw new CommerceError('Cart is empty.', 404, 'CART_EMPTY');

  const normDishId = dishId.trim().toUpperCase();
  if (qty === 0) {
    db.prepare('DELETE FROM cart_items WHERE cart_id = ? AND dish_id = ?').run(cart.id, normDishId);
  } else {
    const res = db
      .prepare('UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND dish_id = ?')
      .run(qty, cart.id, normDishId);
    if (res.changes === 0) {
      throw new CommerceError(`Dish '${dishId}' is not in your cart.`, 404, 'ITEM_NOT_IN_CART');
    }
  }
  db.prepare('UPDATE carts SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), cart.id);
  return getCart(user);
}

export function removeCartItem(user: AuthUser, dishId: string): CartView {
  return updateCartItemQuantity(user, dishId, 0);
}

export function clearCart(user: AuthUser): CartView {
  const cart = db.prepare('SELECT id FROM carts WHERE user_id = ?').get(user.id) as { id: string } | undefined;
  if (cart) {
    db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cart.id);
    db.prepare('UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE id = ?').run(new Date().toISOString(), cart.id);
  }
  return getCart(user);
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant: NonNullable<CartView['restaurant']>;
  items: CartView['items'];
  subtotal: number;
  taxes: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  default_budget: number;
  exceeds_budget: boolean;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  warnings: string[];
}

export function previewOrder(user: AuthUser): OrderPreview {
  const cart = getCart(user);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new CommerceError('Your cart is empty. Add items before previewing an order.', 400, 'CART_EMPTY');
  }
  if (!cart.restaurant.is_open) {
    throw new CommerceError(`${cart.restaurant.name} is currently closed and cannot accept orders.`, 400, 'RESTAURANT_CLOSED');
  }

  // Re-verify all items against user's current safety profile before generating confirmation
  for (const item of cart.items) {
    const dietCheck = checkDietCompatibility(item.veg_type, item.jain_friendly, user.diet);
    if (!dietCheck.allowed) {
      throw new CommerceError(`Cart item "${item.name}" violates your diet profile: ${dietCheck.reason}`, 400, 'DIET_VIOLATION');
    }
    const algCheck = checkAllergenSafety(item.allergens, user.allergens, item.name);
    if (!algCheck.allowed) {
      throw new CommerceError(`Cart item "${item.name}" violates your allergen profile: ${algCheck.reason}`, 400, 'ALLERGEN_VIOLATION');
    }
  }

  const warnings: string[] = [];
  if (cart.exceeds_budget) {
    warnings.push(`Order total (₹${cart.total}) exceeds your default budget (₹${user.defaultBudget}).`);
  }
  if (cart.requires_high_value_confirm) {
    warnings.push(
      `High-value order: total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. An extra explicit confirmation (confirm_high_value=true) is required to place this order.`
    );
  }

  const confirmationId = `CFM-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const cartHash = computeCartHash(
    cart.restaurant.id,
    cart.items.map((i) => ({ dishId: i.dish_id, quantity: i.quantity, unitPrice: i.unit_price })),
    user.address
  );
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS).toISOString();

  db.prepare(`
    INSERT INTO confirmations (
      id, user_id, restaurant_id, cart_snapshot_json, cart_hash,
      subtotal, taxes, delivery_fee, total, requires_high_value_confirm,
      expires_at, used_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `).run(
    confirmationId,
    user.id,
    cart.restaurant.id,
    JSON.stringify(cart),
    cartHash,
    cart.subtotal,
    cart.taxes,
    cart.delivery_fee,
    cart.total,
    cart.requires_high_value_confirm ? 1 : 0,
    expiresAt,
    now.toISOString()
  );

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt,
    restaurant: cart.restaurant,
    items: cart.items,
    subtotal: cart.subtotal,
    taxes: cart.taxes,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    delivery_address: user.address,
    eta_minutes: cart.restaurant.eta_minutes,
    default_budget: user.defaultBudget,
    exceeds_budget: cart.exceeds_budget,
    requires_high_value_confirm: cart.requires_high_value_confirm,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    warnings,
  };
}

export interface OrderView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  confirmation_id: string;
  status: string;
  subtotal: number;
  taxes: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  created_at: string;
  updated_at: string;
  can_cancel: boolean;
  items: Array<{
    dish_id: string;
    dish_name: string;
    veg_type: string;
    jain_friendly: boolean;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  status_history: Array<{
    status: string;
    note: string;
    created_at: string;
  }>;
}

function loadOrderView(orderId: string): OrderView | null {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        restaurant_name: string;
        confirmation_id: string;
        status: string;
        subtotal: number;
        taxes: number;
        delivery_fee: number;
        total: number;
        eta_minutes: number;
        delivery_address: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;

  const items = db
    .prepare('SELECT dish_id, dish_name, veg_type, jain_friendly, quantity, unit_price, line_total FROM order_items WHERE order_id = ?')
    .all(row.id) as Array<{
    dish_id: string;
    dish_name: string;
    veg_type: string;
    jain_friendly: number;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;

  const history = db
    .prepare('SELECT status, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC')
    .all(row.id) as Array<{ status: string; note: string; created_at: string }>;

  return {
    ...row,
    can_cancel: row.status === 'PLACED' || row.status === 'ACCEPTED',
    items: items.map((i) => ({ ...i, jain_friendly: i.jain_friendly === 1 })),
    status_history: history,
  };
}

export function placeOrder(
  user: AuthUser,
  confirmationIdRaw: string | undefined | null,
  confirmHighValue = false
): OrderView {
  const confirmationId = (confirmationIdRaw || '').trim();
  if (!confirmationId) {
    throw new CommerceError(
      'Missing confirmation_id. Call preview_order first and obtain explicit user confirmation.',
      400,
      'CONFIRMATION_REQUIRED'
    );
  }

  const conf = db.prepare('SELECT * FROM confirmations WHERE id = ?').get(confirmationId) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        cart_snapshot_json: string;
        cart_hash: string;
        subtotal: number;
        taxes: number;
        delivery_fee: number;
        total: number;
        requires_high_value_confirm: number;
        expires_at: string;
        used_at: string | null;
      }
    | undefined;

  if (!conf) {
    throw new CommerceError(`Invalid confirmation_id '${confirmationId}'.`, 400, 'INVALID_CONFIRMATION');
  }
  if (conf.user_id !== user.id) {
    throw new CommerceError('This confirmation_id belongs to a different user.', 403, 'CONFIRMATION_FORBIDDEN');
  }
  if (conf.used_at) {
    throw new CommerceError('This confirmation_id has already been used.', 409, 'CONFIRMATION_USED');
  }
  if (new Date(conf.expires_at).getTime() <= Date.now()) {
    throw new CommerceError('This confirmation_id has expired. Run preview_order again.', 400, 'CONFIRMATION_EXPIRED');
  }

  const currentCart = getCart(user);
  if (!currentCart.restaurant || currentCart.items.length === 0) {
    throw new CommerceError('Your cart is empty. Cannot place order.', 400, 'CART_EMPTY');
  }
  if (!currentCart.restaurant.is_open) {
    throw new CommerceError(`${currentCart.restaurant.name} is currently closed and cannot accept orders.`, 400, 'RESTAURANT_CLOSED');
  }

  const currentHash = computeCartHash(
    currentCart.restaurant.id,
    currentCart.items.map((i) => ({ dishId: i.dish_id, quantity: i.quantity, unitPrice: i.unit_price })),
    user.address
  );
  if (currentHash !== conf.cart_hash) {
    throw new CommerceError(
      'Cart or delivery address changed after preview_order. Call preview_order again to generate a fresh confirmation_id.',
      409,
      'CART_MODIFIED'
    );
  }

  // Re-verify safety guardrails at order placement time
  for (const item of currentCart.items) {
    const dc = checkDietCompatibility(item.veg_type, item.jain_friendly, user.diet);
    if (!dc.allowed) {
      throw new CommerceError(`Order blocked: "${item.name}" violates your diet profile.`, 400, 'DIET_VIOLATION');
    }
    const ac = checkAllergenSafety(item.allergens, user.allergens, item.name);
    if (!ac.allowed) {
      throw new CommerceError(`Order blocked: "${item.name}" violates your allergen profile.`, 400, 'ALLERGEN_VIOLATION');
    }
  }

  // High-value order (> ₹2,000) double confirmation enforcement
  if (conf.requires_high_value_confirm === 1 && !confirmHighValue) {
    throw new CommerceError(
      `Order total ₹${conf.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit high-value confirmation (confirm_high_value=true) is required.`,
      400,
      'HIGH_VALUE_CONFIRM_REQUIRED'
    );
  }

  const orderId = `ORD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  db.exec('BEGIN TRANSACTION;');
  try {
    const usedRes = db
      .prepare('UPDATE confirmations SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(now, conf.id);
    if (usedRes.changes === 0) {
      throw new CommerceError('This confirmation_id has already been used.', 409, 'CONFIRMATION_USED');
    }

    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, confirmation_id, status,
        subtotal, taxes, delivery_fee, total, eta_minutes, delivery_address, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      user.id,
      currentCart.restaurant.id,
      currentCart.restaurant.name,
      conf.id,
      currentCart.subtotal,
      currentCart.taxes,
      currentCart.delivery_fee,
      currentCart.total,
      currentCart.restaurant.eta_minutes,
      user.address,
      now,
      now
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items (id, order_id, dish_id, dish_name, veg_type, jain_friendly, quantity, unit_price, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of currentCart.items) {
      insertItem.run(
        `OI_${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
        orderId,
        item.dish_id,
        item.name,
        item.veg_type,
        item.jain_friendly ? 1 : 0,
        item.quantity,
        item.unit_price,
        item.line_total
      );
    }

    db.prepare(`
      INSERT INTO order_status_history (id, order_id, status, note, created_at)
      VALUES (?, ?, 'PLACED', ?, ?)
    `).run(`OSH_${crypto.randomUUID().slice(0, 10).toUpperCase()}`, orderId, `Order placed with confirmation ${conf.id}`, now);

    // Clear user cart
    const cartRow = db.prepare('SELECT id FROM carts WHERE user_id = ?').get(user.id) as { id: string } | undefined;
    if (cartRow) {
      db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartRow.id);
      db.prepare('UPDATE carts SET restaurant_id = NULL, updated_at = ? WHERE id = ?').run(now, cartRow.id);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const order = loadOrderView(orderId)!;
  orderEvents.emit(`order:${orderId}`, order);
  orderEvents.emit(`user:${user.id}:orders`, order);
  return order;
}

export function listOrders(user: AuthUser): OrderView[] {
  const rows = db.prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(user.id) as Array<{ id: string }>;
  return rows.map((r) => loadOrderView(r.id)).filter((o): o is OrderView => o !== null);
}

export function trackOrder(user: AuthUser, orderId?: string): OrderView {
  let targetId = orderId?.trim();
  if (!targetId) {
    const latest = db.prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').get(user.id) as { id: string } | undefined;
    if (!latest) {
      throw new CommerceError('You do not have any orders yet.', 404, 'ORDER_NOT_FOUND');
    }
    targetId = latest.id;
  }
  const order = loadOrderView(targetId);
  if (!order) {
    throw new CommerceError(`Order '${targetId}' not found.`, 404, 'ORDER_NOT_FOUND');
  }
  if (order.user_id !== user.id) {
    throw new CommerceError('Access denied: you cannot view another user’s order.', 403, 'ORDER_FORBIDDEN');
  }
  return order;
}

export function cancelOrder(user: AuthUser, orderId: string, reason = 'Cancelled by user'): OrderView {
  const order = trackOrder(user, orderId);
  if (!isValidStatusTransition(order.status, 'CANCELLED')) {
    throw new CommerceError(
      `Order ${order.id} cannot be cancelled because it is already ${order.status}.`,
      400,
      'CANNOT_CANCEL'
    );
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run('CANCELLED', now, order.id);
  db.prepare('INSERT INTO order_status_history (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)').run(
    `OSH_${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
    order.id,
    'CANCELLED',
    reason.trim().slice(0, 200) || 'Cancelled by user',
    now
  );
  const updated = loadOrderView(order.id)!;
  orderEvents.emit(`order:${updated.id}`, updated);
  orderEvents.emit(`user:${user.id}:orders`, updated);
  return updated;
}

const STATUS_NOTES: Record<string, string> = {
  ACCEPTED: 'Restaurant accepted your order and queued it in the kitchen.',
  PREPARING: 'Chefs are freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered to your doorstep. Enjoy your meal!',
};

export function simulateAdvanceOrder(user: AuthUser, orderId: string, targetStatus?: string): OrderView {
  const order = trackOrder(user, orderId);
  const currentIdx = ORDER_STATUS_FLOW.indexOf(order.status as (typeof ORDER_STATUS_FLOW)[number]);
  if (currentIdx === -1) {
    throw new CommerceError(`Order ${order.id} is in terminal status ${order.status}.`, 400, 'TERMINAL_STATUS');
  }
  const nextStatus = targetStatus?.trim().toUpperCase() || ORDER_STATUS_FLOW[currentIdx + 1];
  if (!nextStatus || !isValidStatusTransition(order.status, nextStatus)) {
    throw new CommerceError(
      `Invalid status transition from ${order.status} to ${nextStatus || 'NONE'}.`,
      400,
      'INVALID_TRANSITION'
    );
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, order.id);
  db.prepare('INSERT INTO order_status_history (id, order_id, status, note, created_at) VALUES (?, ?, ?, ?, ?)').run(
    `OSH_${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
    order.id,
    nextStatus,
    STATUS_NOTES[nextStatus] || `Order moved to ${nextStatus}`,
    now
  );
  const updated = loadOrderView(order.id)!;
  orderEvents.emit(`order:${updated.id}`, updated);
  orderEvents.emit(`user:${user.id}:orders`, updated);
  return updated;
}

export function reorderFromOrder(user: AuthUser, orderId: string): CartView {
  const order = trackOrder(user, orderId);
  clearCart(user);
  for (const item of order.items) {
    addToCart(user, item.dish_id, item.quantity, true);
  }
  return getCart(user);
}

/**
 * G2 Preference Memory: derives the user's most recent valid order strictly from real DB records.
 */
export function getUsualOrderSuggestion(user: AuthUser): {
  available: boolean;
  order_id?: string;
  restaurant_id?: string;
  restaurant_name?: string;
  items?: Array<{ dish_id: string; dish_name: string; quantity: number; unit_price: number }>;
  total?: number;
  message?: string;
} {
  const orders = listOrders(user).filter((o) => o.status !== 'CANCELLED');
  for (const o of orders) {
    const rest = db.prepare('SELECT is_open FROM restaurants WHERE id = ?').get(o.restaurant_id) as { is_open: number } | undefined;
    if (!rest || rest.is_open !== 1) continue;
    // Check items are still safe for user's current diet & allergen profile
    let safe = true;
    for (const item of o.items) {
      const dish = db.prepare('SELECT veg_type, jain_friendly, allergens_json, name FROM dishes WHERE id = ?').get(item.dish_id) as
        | { veg_type: string; jain_friendly: number; allergens_json: string; name: string }
        | undefined;
      if (!dish) {
        safe = false;
        break;
      }
      if (!checkDietCompatibility(dish.veg_type, dish.jain_friendly === 1, user.diet).allowed) {
        safe = false;
        break;
      }
      if (!checkAllergenSafety(parseAllergens(dish.allergens_json), user.allergens, dish.name).allowed) {
        safe = false;
        break;
      }
    }
    if (safe) {
      return {
        available: true,
        order_id: o.id,
        restaurant_id: o.restaurant_id,
        restaurant_name: o.restaurant_name,
        items: o.items.map((i) => ({
          dish_id: i.dish_id,
          dish_name: i.dish_name,
          quantity: i.quantity,
          unit_price: i.unit_price,
        })),
        total: o.total,
        message: `Your usual order from ${o.restaurant_name} is available. Would you like to reorder?`,
      };
    }
  }
  return { available: false };
}

export function getPopularDishes(user: AuthUser, limit = 8): Array<EnrichedDish & { restaurant_name: string; restaurant_cuisine: string; restaurant_city: string; restaurant_open: boolean }> {
  const rows = db
    .prepare(`
      SELECT d.*, r.name AS restaurant_name, r.cuisine AS restaurant_cuisine, r.city AS restaurant_city,
             r.is_open AS restaurant_open, r.lat AS rest_lat, r.lng AS rest_lng
      FROM dishes d
      JOIN restaurants r ON r.id = d.restaurant_id
      WHERE r.is_open = 1 AND LOWER(r.city) = LOWER(?)
      ORDER BY d.rating DESC, r.rating DESC
      LIMIT 60
    `)
    .all(user.city) as unknown as Array<
    DishRow & {
      restaurant_name: string;
      restaurant_cuisine: string;
      restaurant_city: string;
      restaurant_open: number;
      rest_lat: number;
      rest_lng: number;
    }
  >;

  const result = [];
  for (const d of rows) {
    const allergens = parseAllergens(d.allergens_json);
    const dc = checkDietCompatibility(d.veg_type, d.jain_friendly === 1, user.diet);
    const ac = checkAllergenSafety(allergens, user.allergens, d.name);
    if (!dc.allowed || !ac.allowed) continue;
    const metrics = computeDeliveryMetrics(d.prep_minutes, d.rest_lat, d.rest_lng, user.lat, user.lng);
    result.push({
      id: d.id,
      restaurant_id: d.restaurant_id,
      restaurant_name: d.restaurant_name,
      restaurant_cuisine: d.restaurant_cuisine,
      restaurant_city: d.restaurant_city,
      restaurant_open: d.restaurant_open === 1,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly === 1,
      spice_level: d.spice_level,
      allergens,
      price: d.price,
      prep_minutes: d.prep_minutes,
      rating: d.rating,
      eta_minutes: metrics.etaMinutes,
      safe_for_user: true,
      blocked_reasons: [],
    });
    if (result.length >= limit) break;
  }
  return result;
}
