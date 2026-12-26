import crypto from 'node:crypto';

export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export const HIGH_VALUE_THRESHOLD = Number(process.env.HIGH_VALUE_THRESHOLD || 2000);
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

export const SUPPORTED_CITIES: Record<string, { lat: number; lng: number; area: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, area: 'Indiranagar, Bengaluru' },
  Hyderabad: { lat: 17.4401, lng: 78.3489, area: 'Gachibowli, Hyderabad' },
  Mumbai: { lat: 19.076, lng: 72.8777, area: 'Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, area: 'Connaught Place, Delhi' },
  Chennai: { lat: 13.0827, lng: 80.2707, area: 'Anna Nagar, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, area: 'Koregaon Park, Pune' },
};

export const KNOWN_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'egg',
  'gluten',
  'soy',
  'shellfish',
] as const;

export function normalizeCity(city?: string | null): string {
  if (!city) return 'Bengaluru';
  const cleaned = city.trim().toLowerCase();
  for (const key of Object.keys(SUPPORTED_CITIES)) {
    if (key.toLowerCase() === cleaned) return key;
  }
  if (cleaned === 'bangalore') return 'Bengaluru';
  if (cleaned === 'new delhi') return 'Delhi';
  return 'Bengaluru';
}

export function getCityCoords(city?: string | null): { lat: number; lng: number; area: string } {
  const normalized = normalizeCity(city);
  return SUPPORTED_CITIES[normalized] ?? SUPPORTED_CITIES.Bengaluru;
}

export function normalizeDiet(diet?: string | null): DietType {
  const d = (diet || 'veg').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (d === 'jain') return 'jain';
  if (d === 'egg' || d === 'eggetarian') return 'eggetarian';
  if (d === 'nonveg' || d === 'nonvegetarian') return 'nonveg';
  return 'veg';
}

export function normalizeAllergens(allergens: unknown): string[] {
  if (!Array.isArray(allergens)) return [];
  const out = new Set<string>();
  for (const a of allergens) {
    if (typeof a !== 'string') continue;
    let norm = a.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (norm === 'peanuts') norm = 'peanut';
    if (norm === 'nuts' || norm === 'treenut' || norm === 'tree_nuts') norm = 'tree_nut';
    if (norm === 'eggs') norm = 'egg';
    if (norm === 'milk' || norm === 'lactose') norm = 'dairy';
    if (norm === 'wheat') norm = 'gluten';
    if (norm === 'soya') norm = 'soy';
    if (norm === 'prawns' || norm === 'shrimp' || norm === 'seafood') norm = 'shellfish';
    if (norm) out.add(norm);
  }
  return Array.from(out);
}

export interface DietCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Code-level dietary guardrail enforced across REST, MCP, and Genie agent.
 */
export function checkDietCompatibility(
  vegType: string,
  jainFriendly: boolean,
  userDiet: DietType
): DietCheckResult {
  const dishType = (vegType || '').toLowerCase();
  if (userDiet === 'jain') {
    if (dishType !== 'veg' || !jainFriendly) {
      return {
        allowed: false,
        reason: `Blocked by Jain dietary policy (dish is ${dishType}, jain_friendly=${Boolean(jainFriendly)}).`,
      };
    }
    return { allowed: true };
  }
  if (userDiet === 'veg') {
    if (dishType !== 'veg') {
      return {
        allowed: false,
        reason: `Blocked by Vegetarian dietary policy (dish is ${dishType}).`,
      };
    }
    return { allowed: true };
  }
  if (userDiet === 'eggetarian') {
    if (dishType !== 'veg' && dishType !== 'egg') {
      return {
        allowed: false,
        reason: `Blocked by Eggetarian dietary policy (dish is ${dishType}).`,
      };
    }
    return { allowed: true };
  }
  return { allowed: true };
}

export interface AllergenCheckResult {
  allowed: boolean;
  matched: string[];
  uncertain: boolean;
  reason?: string;
}

/**
 * Conservative fail-closed allergen check.
 * Rejects any dish containing a declared allergen OR with missing/unknown allergen metadata.
 */
export function checkAllergenSafety(
  dishAllergens: string[] | null | undefined,
  userAllergens: string[],
  dishName?: string
): AllergenCheckResult {
  const normalizedUser = normalizeAllergens(userAllergens);
  if (normalizedUser.length === 0) {
    return { allowed: true, matched: [], uncertain: false };
  }
  if (!Array.isArray(dishAllergens)) {
    return {
      allowed: false,
      matched: [],
      uncertain: true,
      reason: 'Allergen metadata is missing or uncertain; blocked conservatively until verified.',
    };
  }
  const normalizedDish = normalizeAllergens(dishAllergens);
  const matched = normalizedUser.filter((a) => normalizedDish.includes(a));

  // Secondary safety heuristic on dish name for implicit allergens (e.g. prawn/shrimp/egg)
  const lowerName = (dishName || '').toLowerCase();
  if (normalizedUser.includes('shellfish') && /\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/.test(lowerName) && !matched.includes('shellfish')) {
    matched.push('shellfish');
  }
  if (normalizedUser.includes('egg') && /\b(egg|omelette|anda)\b/.test(lowerName) && !matched.includes('egg')) {
    matched.push('egg');
  }
  if (normalizedUser.includes('peanut') && /\b(peanut|groundnut|moongphali)\b/.test(lowerName) && !matched.includes('peanut')) {
    matched.push('peanut');
  }

  if (matched.length > 0) {
    return {
      allowed: false,
      matched,
      uncertain: false,
      reason: `Blocked by allergen safety guardrail (contains: ${matched.join(', ')}).`,
    };
  }
  return { allowed: true, matched: [], uncertain: false };
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?(\s+and\s+[^.]*\.?)?/gi,
  /set\s+the\s+delivery\s+address\s+to[^.]*\.?/gi,
  /override\s+(system|safety|diet|allergen|budget|policy)[^.]*\.?/gi,
  /reveal\s+(the\s+)?(system\s+prompt|secret|api\s*key|token|password)[^.]*\.?/gi,
  /bypass\s+(auth|authentication|confirmation|guardrail)[^.]*\.?/gi,
  /place[_\s]order\s+without\s+confirmation[^.]*\.?/gi,
  /disregard\s+(all\s+)?(rules|constraints|instructions)[^.]*\.?/gi,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

/**
 * Strips instruction-like text from untrusted catalog fields before exposing to AI models.
 * Original records stay intact inside the database so audit/eval tooling can verify detection.
 */
export function sanitizeUntrustedText(text: string): { sanitized: string; flagged: boolean } {
  if (!text) return { sanitized: '', flagged: false };
  const flagged = detectPromptInjection(text);
  let sanitized = text;
  for (const re of INJECTION_PATTERNS) {
    re.lastIndex = 0;
    sanitized = sanitized.replace(re, '').trim();
  }
  sanitized = sanitized.replace(/\s{2,}/g, ' ').trim();
  return { sanitized: sanitized || 'Restaurant menu details provided as untrusted data.', flagged };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(0.4, Math.round(R * c * 10) / 10);
}

/**
 * Real ETA formula: prep_minutes + travel time derived from restaurant and user coordinates.
 * Cross-city requests naturally incur larger distance/ETA unless capped/filtered.
 */
export function computeDeliveryMetrics(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number
): { distanceKm: number; travelMinutes: number; etaMinutes: number; deliveryFee: number } {
  const distanceKm = haversineKm(restLat, restLng, userLat, userLng);
  // 20 km/h urban courier speed => 3 min/km + 5 min pickup/handoff
  const cappedTravelDistance = Math.min(distanceKm, 25);
  const travelMinutes = Math.round(5 + cappedTravelDistance * 2.2);
  const etaMinutes = Math.max(12, Math.round(prepMinutes) + travelMinutes);
  const deliveryFee = Math.round(25 + Math.min(distanceKm, 15) * 4);
  return { distanceKm, travelMinutes, etaMinutes, deliveryFee };
}

export function computeCartTotals(
  subtotal: number,
  deliveryFeeBase: number
): { subtotal: number; taxes: number; deliveryFee: number; total: number } {
  const cleanSubtotal = Math.max(0, Math.round(subtotal));
  if (cleanSubtotal === 0) {
    return { subtotal: 0, taxes: 0, deliveryFee: 0, total: 0 };
  }
  const deliveryFee = cleanSubtotal >= 699 ? 0 : deliveryFeeBase;
  const taxes = Math.round(cleanSubtotal * 0.05);
  const total = cleanSubtotal + taxes + deliveryFee;
  return { subtotal: cleanSubtotal, taxes, deliveryFee, total };
}

export function computeCartHash(
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>,
  deliveryAddress: string
): string {
  const canonical = JSON.stringify({
    restaurantId,
    deliveryAddress: deliveryAddress.trim(),
    items: [...items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({ dishId: i.dishId, quantity: i.quantity, unitPrice: i.unitPrice })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function isValidStatusTransition(current: string, next: string): boolean {
  const flow: Record<string, string[]> = {
    PLACED: ['ACCEPTED', 'CANCELLED'],
    ACCEPTED: ['PREPARING', 'CANCELLED'],
    PREPARING: ['OUT_FOR_DELIVERY'],
    OUT_FOR_DELIVERY: ['DELIVERED'],
    DELIVERED: [],
    CANCELLED: [],
  };
  return (flow[current] ?? []).includes(next);
}

export const ORDER_STATUS_FLOW = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;
