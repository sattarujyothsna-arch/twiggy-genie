export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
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

export interface Restaurant {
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

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg' | string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  eta_minutes: number;
  safe_for_user: boolean;
  blocked_reasons: string[];
  restaurant_name?: string;
  restaurant_cuisine?: string;
  restaurant_city?: string;
}

export interface CartItem {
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
}

export interface Cart {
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
  items: CartItem[];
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

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant: NonNullable<Cart['restaurant']>;
  items: CartItem[];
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

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  confirmation_id: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED' | string;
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

export interface UsualOrderSuggestion {
  available: boolean;
  order_id?: string;
  restaurant_id?: string;
  restaurant_name?: string;
  items?: Array<{ dish_id: string; dish_name: string; quantity: number; unit_price: number }>;
  total?: number;
  message?: string;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'ok' | 'error';
  code?: string;
  latency_ms: number;
  result: unknown;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls: ToolCallTrace[];
  created_at: string;
}

export interface EvalCaseResult {
  id: string;
  source: string;
  category: string;
  prompt: string;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  passed: boolean;
  constraint_violations: number;
  tool_calls: number;
  latency_ms: number;
  estimated_cost_usd: number;
  details: string;
}

export interface EvalRunSummary {
  run_id: string;
  created_at: string;
  mode: string;
  total_cases: number;
  passed_cases: number;
  failed_cases: number;
  task_success_rate: number;
  total_constraint_violations: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  estimated_total_cost_usd: number;
  results: EvalCaseResult[];
}

export interface McpToolDoc {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AppMeta {
  cities: string[];
  cuisines: string[];
  allergens: string[];
  diets: DietType[];
  high_value_threshold: number;
  mcp_endpoint: string;
  mcp_tools: McpToolDoc[];
}

export type ActivePage = 'home' | 'restaurants' | 'detail' | 'genie' | 'orders' | 'eval';
