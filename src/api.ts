import type {
  AppMeta,
  Cart,
  ChatMessage,
  Dish,
  EvalRunSummary,
  OrderPreview,
  OrderRecord,
  Restaurant,
  UserProfile,
  UsualOrderSuggestion,
} from './types';

// Keep auth token strictly in memory (never written to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const errObj = data as { error?: string; code?: string } | null;
    throw new ApiError(errObj?.error || `Request failed (${res.status})`, res.status, errObj?.code);
  }
  return data as T;
}

export const api = {
  getHealth: () => apiFetch<{ status: string; ai_configured: boolean; mcp_endpoint: string }>('/api/health'),
  getMeta: () => apiFetch<AppMeta>('/api/meta'),

  createGuestSession: () =>
    apiFetch<{ user: UserProfile; token: string; expiresAt: string }>('/api/auth/guest', { method: 'POST' }),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    address?: string;
    city: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  }) =>
    apiFetch<{ user: UserProfile; token: string; expiresAt: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    apiFetch<{ user: UserProfile; token: string; expiresAt: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getMe: () => apiFetch<{ user: UserProfile }>('/api/auth/me'),

  updateProfile: (payload: Partial<{ name: string; address: string; city: string; diet: string; allergens: string[]; default_budget: number }>) =>
    apiFetch<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createEvalToken: (profile: { diet: string; allergens: string[]; city: string; budget: number }) =>
    apiFetch<{ token: string; expires_at: string; user: UserProfile }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== 'all') sp.set(k, String(v));
    }
    return apiFetch<{ count: number; restaurants: Restaurant[] }>(`/api/restaurants?${sp.toString()}`);
  },

  getPopularDishes: (limit = 8) => apiFetch<{ dishes: Dish[] }>(`/api/dishes/popular?limit=${limit}`),

  getRestaurantMenu: (restaurantId: string, params: { safe_only?: boolean; query?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.safe_only) sp.set('safe_only', 'true');
    if (params.query) sp.set('query', params.query);
    return apiFetch<{ restaurant: Restaurant; dishes: Dish[]; blocked_count: number }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${sp.toString()}`
    );
  },

  getCart: () => apiFetch<Cart>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_cart = false) =>
    apiFetch<Cart>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),

  updateCartQuantity: (dish_id: string, quantity: number) =>
    apiFetch<Cart>(`/api/cart/items/${encodeURIComponent(dish_id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  removeCartItem: (dish_id: string) =>
    apiFetch<Cart>(`/api/cart/items/${encodeURIComponent(dish_id)}`, { method: 'DELETE' }),

  clearCart: () => apiFetch<Cart>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<OrderRecord>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  listOrders: () => apiFetch<{ orders: OrderRecord[] }>('/api/orders'),

  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<OrderRecord>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  simulateOrderAdvance: (orderId: string) =>
    apiFetch<OrderRecord>(`/api/orders/${encodeURIComponent(orderId)}/simulate`, { method: 'POST' }),

  reorder: (orderId: string) =>
    apiFetch<Cart>(`/api/orders/${encodeURIComponent(orderId)}/reorder`, { method: 'POST' }),

  getUsualOrder: () => apiFetch<UsualOrderSuggestion>('/api/usual-order'),

  getChatHistory: () => apiFetch<{ messages: ChatMessage[] }>('/api/agent/history'),

  clearChatHistory: () => apiFetch<{ ok: boolean }>('/api/agent/history', { method: 'DELETE' }),

  getEvalRuns: () => apiFetch<{ runs: EvalRunSummary[] }>('/api/eval/runs'),

  runEvaluation: () => apiFetch<EvalRunSummary>('/api/eval/run', { method: 'POST' }),
};

export interface StreamCallbacks {
  onThinking?: (message: string) => void;
  onToolCall?: (payload: { id: string; name: string; args: Record<string, unknown> }) => void;
  onToolResult?: (payload: {
    id: string;
    name: string;
    args: Record<string, unknown>;
    status: 'ok' | 'error';
    code?: string;
    latency_ms: number;
    result: unknown;
  }) => void;
  onTextDelta?: (text: string) => void;
  onCartUpdated?: (cart: Cart) => void;
  onOrderPreview?: (preview: OrderPreview) => void;
  onOrderUpdated?: (order: OrderRecord) => void;
  onDone?: (payload: { message: ChatMessage; cart: Cart; preview: OrderPreview | null }) => void;
  onError?: (payload: { message: string; code?: string }) => void;
}

export async function streamGenieChat(message: string, callbacks: StreamCallbacks): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

  const res = await fetch('/api/agent/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify({ message }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text();
    let msg = `Request failed (${res.status})`;
    try {
      msg = JSON.parse(errText).error || msg;
    } catch {
      // keep fallback
    }
    callbacks.onError?.({ message: msg });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      let eventName = 'message';
      let dataStr = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const payload = JSON.parse(dataStr);
        switch (eventName) {
          case 'thinking':
            callbacks.onThinking?.(payload.message);
            break;
          case 'tool_call':
            callbacks.onToolCall?.(payload);
            break;
          case 'tool_result':
            callbacks.onToolResult?.(payload);
            break;
          case 'text_delta':
            callbacks.onTextDelta?.(payload.text);
            break;
          case 'cart_updated':
            callbacks.onCartUpdated?.(payload);
            break;
          case 'order_preview':
            callbacks.onOrderPreview?.(payload);
            break;
          case 'order_updated':
            callbacks.onOrderUpdated?.(payload);
            break;
          case 'done':
            callbacks.onDone?.(payload);
            break;
          case 'error':
            callbacks.onError?.(payload);
            break;
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
