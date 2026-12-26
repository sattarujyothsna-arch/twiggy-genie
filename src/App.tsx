import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { api, setAuthToken } from './api';
import type {
  ActivePage,
  AppMeta,
  Cart,
  ChatMessage,
  DietType,
  Dish,
  EvalRunSummary,
  OrderPreview,
  OrderRecord,
  Restaurant,
  UserProfile,
  UsualOrderSuggestion,
} from './types';
import { Navbar } from './components/Navbar';
import { LandingView } from './components/LandingView';
import { DashboardView } from './components/DashboardView';
import { RestaurantDetailView } from './components/RestaurantDetailView';
import { GenieChatView } from './components/GenieChatView';
import { CartDrawer } from './components/CartDrawer';
import { OrdersView } from './components/OrdersView';
import { ProfileModal } from './components/ProfileModal';
import { EvalAndMcpView } from './components/EvalAndMcpView';

interface ToastState {
  message: string;
  tone: 'ok' | 'error';
}

const DEFAULT_FILTERS = {
  query: '',
  city: 'all',
  cuisine: 'all',
  veg_only: false,
  max_price: '',
  min_rating: '',
  max_eta: '',
  open_only: false,
};

export default function App() {
  const [activePage, setActivePage] = useState<ActivePage>('home');
  const [meta, setMeta] = useState<AppMeta | null>(null);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bootLoading, setBootLoading] = useState(true);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [trendingRestaurants, setTrendingRestaurants] = useState<Restaurant[]>([]);
  const [popularDishes, setPopularDishes] = useState<Dish[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(false);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);

  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [menuBlockedCount, setMenuBlockedCount] = useState(0);
  const [menuLoading, setMenuLoading] = useState(false);

  const [cart, setCart] = useState<Cart | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [orderPreview, setOrderPreview] = useState<OrderPreview | null>(null);
  const [cartBusy, setCartBusy] = useState(false);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [usualOrder, setUsualOrder] = useState<UsualOrderSuggestion | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  const [evalRuns, setEvalRuns] = useState<EvalRunSummary[]>([]);
  const [runningEval, setRunningEval] = useState(false);

  const [profileOpen, setProfileOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const refreshUserState = useCallback(async () => {
    const [restRes, dishRes, cartRes, ordRes, usualRes, histRes] = await Promise.all([
      api.searchRestaurants({ open_only: true, limit: 12 }),
      api.getPopularDishes(8),
      api.getCart(),
      api.listOrders(),
      api.getUsualOrder(),
      api.getChatHistory(),
    ]);
    setTrendingRestaurants(restRes.restaurants);
    setPopularDishes(dishRes.dishes);
    setCart(cartRes);
    setOrders(ordRes.orders);
    setUsualOrder(usualRes);
    setMessages(histRes.messages);
  }, []);

  // Boot app: fetch meta, health, eval runs, and initialize showcase guest session
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [metaRes, healthRes, evalRes] = await Promise.all([
          api.getMeta(),
          api.getHealth(),
          api.getEvalRuns(),
        ]);
        if (!mounted) return;
        setMeta(metaRes);
        setAiConfigured(healthRes.ai_configured);
        setEvalRuns(evalRes.runs);

        const session = await api.createGuestSession();
        if (!mounted) return;
        setAuthToken(session.token);
        setUser(session.user);
        await refreshUserState();
      } catch (err) {
        if (mounted) {
          showToast(err instanceof Error ? err.message : 'Failed to load Twiggy Genie', 'error');
        }
      } finally {
        if (mounted) setBootLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshUserState, showToast]);

  // Fetch filtered restaurants whenever Dashboard filters change
  const loadRestaurants = useCallback(async () => {
    if (!user) return;
    setRestaurantsLoading(true);
    try {
      const res = await api.searchRestaurants({
        query: filters.query,
        city: filters.city,
        cuisine: filters.cuisine,
        veg_only: filters.veg_only || undefined,
        max_price: filters.max_price ? Number(filters.max_price) : undefined,
        min_rating: filters.min_rating ? Number(filters.min_rating) : undefined,
        max_eta: filters.max_eta ? Number(filters.max_eta) : undefined,
        open_only: filters.open_only || undefined,
        limit: 120,
      });
      setRestaurants(res.restaurants);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load restaurants', 'error');
    } finally {
      setRestaurantsLoading(false);
    }
  }, [user, filters, showToast]);

  useEffect(() => {
    if (activePage === 'restaurants' && user) {
      loadRestaurants();
    }
  }, [activePage, user, loadRestaurants]);

  const handleOpenRestaurant = async (restaurantId: string) => {
    setActivePage('detail');
    setMenuLoading(true);
    try {
      const menu = await api.getRestaurantMenu(restaurantId);
      setSelectedRestaurant(menu.restaurant);
      setMenuDishes(menu.dishes);
      setMenuBlockedCount(menu.blocked_count);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load menu', 'error');
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAddToCart = async (dishId: string, replaceCart = false) => {
    setCartBusy(true);
    try {
      const updated = await api.addToCart(dishId, 1, replaceCart);
      setCart(updated);
      setOrderPreview(null);
      showToast('Added to cart');
    } catch (err: unknown) {
      const apiErr = err as { code?: string; message?: string };
      if (apiErr?.code === 'DIFFERENT_RESTAURANT') {
        const shouldReplace = window.confirm(`${apiErr.message}\n\nClear your existing cart and add this item instead?`);
        if (shouldReplace) {
          await handleAddToCart(dishId, true);
        }
      } else {
        showToast(apiErr?.message || 'Could not add item', 'error');
      }
    } finally {
      setCartBusy(false);
    }
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    setCartBusy(true);
    try {
      const updated = await api.updateCartQuantity(dishId, qty);
      setCart(updated);
      setOrderPreview(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update cart', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const updated = await api.clearCart();
      setCart(updated);
      setOrderPreview(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not clear cart', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handlePreviewOrder = async () => {
    setCartBusy(true);
    try {
      const preview = await api.previewOrder();
      setOrderPreview(preview);
      setCartOpen(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not preview order', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleConfirmOrder = async (confirmationId: string, confirmHighValue: boolean) => {
    setCartBusy(true);
    try {
      const placed = await api.placeOrder(confirmationId, confirmHighValue);
      setOrderPreview(null);
      setCartOpen(false);
      const [freshCart, freshOrders, usual] = await Promise.all([
        api.getCart(),
        api.listOrders(),
        api.getUsualOrder(),
      ]);
      setCart(freshCart);
      setOrders(freshOrders.orders);
      setUsualOrder(usual);
      setActivePage('orders');
      showToast(`Order ${placed.id} placed successfully!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order confirmation failed', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleOrderAdvance = async (orderId: string) => {
    try {
      const updated = await api.simulateOrderAdvance(orderId);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      showToast(`Order ${updated.id} moved to ${updated.status.replace(/_/g, ' ')}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not advance order', 'error');
    }
  };

  const handleOrderCancel = async (orderId: string) => {
    try {
      const updated = await api.cancelOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      showToast(`Order ${updated.id} cancelled`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel order', 'error');
    }
  };

  const handleReorder = async (orderId: string) => {
    try {
      const updatedCart = await api.reorder(orderId);
      setCart(updatedCart);
      setOrderPreview(null);
      setCartOpen(true);
      showToast('Previous order added to your cart');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reorder', 'error');
    }
  };

  const handleRunEval = async () => {
    setRunningEval(true);
    try {
      const summary = await api.runEvaluation();
      setEvalRuns((prev) => [summary, ...prev].slice(0, 5));
      showToast(`Evaluation finished: ${summary.passed_cases}/${summary.total_cases} passed`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Evaluation failed', 'error');
    } finally {
      setRunningEval(false);
    }
  };

  const handleUpdateProfile = async (payload: {
    name: string;
    address: string;
    city: string;
    diet: DietType;
    allergens: string[];
    default_budget: number;
  }) => {
    const res = await api.updateProfile(payload);
    setUser(res.user);
    await refreshUserState();
    if (activePage === 'detail' && selectedRestaurant) {
      await handleOpenRestaurant(selectedRestaurant.id);
    }
    showToast('Safety profile updated');
  };

  const handleRegister = async (payload: {
    name: string;
    email: string;
    password: string;
    address: string;
    city: string;
    diet: DietType;
    allergens: string[];
    default_budget: number;
  }) => {
    const res = await api.register(payload);
    setAuthToken(res.token);
    setUser(res.user);
    setOrderPreview(null);
    await refreshUserState();
    showToast(`Welcome, ${res.user.name}!`);
  };

  const handleLogin = async (email: string, password: string) => {
    const res = await api.login(email, password);
    setAuthToken(res.token);
    setUser(res.user);
    setOrderPreview(null);
    await refreshUserState();
    showToast(`Signed in as ${res.user.name}`);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    const guest = await api.createGuestSession();
    setAuthToken(guest.token);
    setUser(guest.user);
    setOrderPreview(null);
    await refreshUserState();
    showToast('Switched to guest profile');
  };

  const handleClearChat = async () => {
    try {
      await api.clearChatHistory();
      setMessages([]);
      showToast('Chat history cleared');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not clear history', 'error');
    }
  };

  const handleOrderLiveUpdate = useCallback((updated: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === updated.id);
      return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
    });
  }, []);

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display text-3xl font-bold text-stone-900">Twiggy Genie</p>
          <p className="text-sm text-stone-500">Loading 120 restaurants and MCP tools…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-stone-900 flex flex-col">
      <Navbar
        activePage={activePage}
        onNavigate={setActivePage}
        cartCount={cart?.item_count ?? 0}
        onOpenCart={() => setCartOpen(true)}
        user={user}
        onOpenProfile={() => setProfileOpen(true)}
      />

      <main className="flex-1">
        {activePage === 'home' && (
          <LandingView
            user={user}
            trendingRestaurants={trendingRestaurants}
            popularDishes={popularDishes}
            onNavigate={setActivePage}
            onSearchSubmit={(query) => {
              setFilters((prev) => ({ ...prev, query }));
              setActivePage('restaurants');
            }}
            onSelectCuisine={(cuisine) => {
              setFilters({ ...DEFAULT_FILTERS, cuisine });
              setActivePage('restaurants');
            }}
            onSelectRestaurant={handleOpenRestaurant}
            onQuickAddDish={(dishId) => handleAddToCart(dishId)}
            onStartGeniePrompt={(prompt) => {
              setPendingPrompt(prompt);
              setActivePage('genie');
            }}
          />
        )}

        {activePage === 'restaurants' && (
          <DashboardView
            restaurants={restaurants}
            loading={restaurantsLoading}
            cities={meta?.cities ?? ['Bengaluru', 'Hyderabad', 'Mumbai', 'Delhi', 'Chennai', 'Pune']}
            cuisines={meta?.cuisines ?? []}
            filters={filters}
            onChangeFilter={(key, val) => setFilters((prev) => ({ ...prev, [key]: val }))}
            onResetFilters={() => setFilters(DEFAULT_FILTERS)}
            onSelectRestaurant={handleOpenRestaurant}
          />
        )}

        {activePage === 'detail' && (
          <RestaurantDetailView
            restaurant={selectedRestaurant}
            dishes={menuDishes}
            blockedCount={menuBlockedCount}
            loading={menuLoading}
            onBack={() => setActivePage('restaurants')}
            onAddDish={(dish) => handleAddToCart(dish.id)}
          />
        )}

        {activePage === 'genie' && (
          <GenieChatView
            user={user}
            cart={cart}
            messages={messages}
            usualOrder={usualOrder}
            aiConfigured={aiConfigured}
            pendingPrompt={pendingPrompt}
            onClearPendingPrompt={() => setPendingPrompt(null)}
            onMessagesChange={setMessages}
            onCartUpdated={(c) => {
              setCart(c);
              setOrderPreview(null);
            }}
            onOrderUpdated={handleOrderLiveUpdate}
            onClearHistory={handleClearChat}
            onPreviewFromCart={handlePreviewOrder}
            onConfirmOrder={handleConfirmOrder}
            onReorderUsual={handleReorder}
            onOpenCart={() => setCartOpen(true)}
          />
        )}

        {activePage === 'orders' && (
          <OrdersView
            orders={orders}
            onRefresh={refreshUserState}
            onAdvance={handleOrderAdvance}
            onCancel={handleOrderCancel}
            onReorder={handleReorder}
            onOrderLiveUpdate={handleOrderLiveUpdate}
          />
        )}

        {activePage === 'eval' && (
          <EvalAndMcpView
            mcpTools={meta?.mcp_tools ?? []}
            cities={meta?.cities ?? ['Bengaluru', 'Hyderabad', 'Mumbai', 'Delhi', 'Chennai', 'Pune']}
            allergensList={meta?.allergens ?? []}
            evalRuns={evalRuns}
            runningEval={runningEval}
            onRunEval={handleRunEval}
          />
        )}
      </main>

      <CartDrawer
        open={cartOpen}
        cart={cart}
        preview={orderPreview}
        busy={cartBusy}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onClear={handleClearCart}
        onPreview={handlePreviewOrder}
        onConfirmOrder={handleConfirmOrder}
        onDismissPreview={() => setOrderPreview(null)}
      />

      <ProfileModal
        open={profileOpen}
        user={user}
        cities={meta?.cities ?? ['Bengaluru', 'Hyderabad', 'Mumbai', 'Delhi', 'Chennai', 'Pune']}
        allergensList={meta?.allergens ?? []}
        onClose={() => setProfileOpen(false)}
        onUpdateProfile={handleUpdateProfile}
        onRegister={handleRegister}
        onLogin={handleLogin}
        onLogout={handleLogout}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2 max-w-sm ${
            toast.tone === 'ok'
              ? 'bg-stone-900 border-stone-800 text-white'
              : 'bg-rose-600 border-rose-700 text-white'
          }`}
        >
          {toast.tone === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-white shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
