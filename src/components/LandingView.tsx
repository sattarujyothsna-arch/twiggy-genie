import { useState, type FormEvent } from 'react';
import { ArrowRight, Search, ShieldCheck, Star, Terminal, Zap } from 'lucide-react';
import type { ActivePage, Dish, Restaurant, UserProfile } from '../types';
import { FEATURED_CUISINES, HERO_IMAGE, getCuisineImage } from '../lib/images';
import { FoodImage } from './FoodImage';

interface LandingViewProps {
  user: UserProfile | null;
  trendingRestaurants: Restaurant[];
  popularDishes: Dish[];
  onNavigate: (page: ActivePage) => void;
  onSearchSubmit: (query: string) => void;
  onSelectCuisine: (cuisine: string) => void;
  onSelectRestaurant: (restaurantId: string) => void;
  onQuickAddDish: (dishId: string) => void;
  onStartGeniePrompt: (prompt: string) => void;
}

export function LandingView({
  user,
  trendingRestaurants,
  popularDishes,
  onNavigate,
  onSearchSubmit,
  onSelectCuisine,
  onSelectRestaurant,
  onQuickAddDish,
  onStartGeniePrompt,
}: LandingViewProps) {
  const [searchText, setSearchText] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearchSubmit(searchText.trim());
  };

  return (
    <div className="space-y-20 pb-16">
      {/* Hero Section: balanced 2-column split */}
      <section className="pt-8 md:pt-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-sm font-medium text-orange-700">
                Order food from any AI assistant, over MCP
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold leading-[1.08] tracking-tight text-stone-900 text-balance">
                Your Cravings, Your AI Food Genie.
              </h1>
              <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-[50ch]">
                Discover 120 restaurants and 3,000 dishes across 6 Indian cities with real distance-based ETAs, dietary and allergen guardrails enforced in backend code, and one-tap ordering via Genie AI.
              </p>

              <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Search dosa, biryani, paneer, or cuisine…"
                    className="w-full h-12 pl-10 pr-4 rounded-xl bg-white border border-stone-200 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  />
                </div>
                <button
                  type="submit"
                  className="h-12 px-6 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  Search Food
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  onClick={() => onNavigate('genie')}
                  className="h-11 px-5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  Order with Genie AI
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  onClick={() => onNavigate('restaurants')}
                  className="h-11 px-5 rounded-xl bg-white border border-stone-200 hover:border-stone-300 text-stone-800 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  Explore Restaurants
                </button>
              </div>
              {user && (
                <p className="text-xs text-stone-500">
                  Delivering to <span className="font-medium text-stone-800">{user.city}</span> · Profile:{' '}
                  <span className="font-medium text-stone-800 capitalize">{user.diet}</span>
                  {user.allergens.length > 0 ? ` · Avoiding ${user.allergens.join(', ')}` : ''} · Budget ₹{user.defaultBudget}
                </p>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-2xl overflow-hidden shadow-sm h-[320px] sm:h-[400px] lg:h-full lg:min-h-[440px] bg-stone-200">
                <FoodImage
                  src={HERO_IMAGE}
                  alt="Fresh Indian feast with saffron biryani, masala dosa, paneer butter masala, and garlic naan"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-white">
                  <div>
                    <p className="text-xs font-medium text-amber-200">Try asking Genie AI</p>
                    <p className="text-sm sm:text-base font-semibold mt-0.5">
                      "Spicy veg dinner under ₹300, no peanuts, arrives in 30 min"
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      onStartGeniePrompt('Find spicy vegetarian food under ₹300 that arrives in 30 minutes, no peanuts.')
                    }
                    className="h-9 px-3.5 rounded-lg bg-white text-stone-900 hover:bg-orange-50 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    Ask Now
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Grounding stats strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mt-10 pt-8 border-t border-stone-200/80">
            <div>
              <p className="font-mono text-2xl font-semibold text-stone-900 tabular-nums">120</p>
              <p className="text-xs text-stone-500 mt-1">Restaurants across 6 Indian cities</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-stone-900 tabular-nums">3,000</p>
              <p className="text-xs text-stone-500 mt-1">Dishes with allergen & spice data</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-stone-900 tabular-nums">8 MCP Tools</p>
              <p className="text-xs text-stone-500 mt-1">Streamable HTTP at /mcp</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-stone-900 tabular-nums">40 Intents</p>
              <p className="text-xs text-stone-500 mt-1">Official evaluation test suite</p>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Cuisines */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="flex items-end justify-between mb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900">Popular Cuisines</h2>
            <p className="text-sm text-stone-600 mt-1">Filter verified kitchens by your craving</p>
          </div>
          <button
            onClick={() => onNavigate('restaurants')}
            className="text-sm font-semibold text-orange-600 hover:text-orange-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
          {FEATURED_CUISINES.map((c) => (
            <button
              key={c.name}
              onClick={() => onSelectCuisine(c.name)}
              className="group text-left bg-white rounded-xl overflow-hidden border border-stone-200/70 hover:border-orange-300 hover:-translate-y-0.5 transition-all duration-150 cursor-pointer"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-stone-100">
                <FoodImage
                  src={c.image}
                  alt={c.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="p-3.5">
                <p className="text-sm font-semibold text-stone-900">{c.name}</p>
                <p className="text-xs text-stone-500 mt-0.5">{c.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Trending Restaurants */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="flex items-end justify-between mb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900">
              Top Rated in {user?.city || 'Your City'}
            </h2>
            <p className="text-sm text-stone-600 mt-1">Open kitchens filtered against your safety profile</p>
          </div>
          <button
            onClick={() => onNavigate('restaurants')}
            className="text-sm font-semibold text-orange-600 hover:text-orange-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Browse all 120
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {trendingRestaurants.slice(0, 6).map((rest) => (
            <button
              key={rest.id}
              onClick={() => onSelectRestaurant(rest.id)}
              className="group text-left bg-white rounded-2xl overflow-hidden border border-stone-200/70 hover:border-orange-300 hover:shadow-md hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-stone-100">
                <FoodImage
                  src={getCuisineImage(rest.cuisine)}
                  alt={`${rest.name} - ${rest.cuisine}`}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-stone-900 truncate">{rest.name}</h3>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-stone-900 tabular-nums shrink-0">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {rest.rating.toFixed(1)}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 mt-1 truncate">
                    {rest.cuisine} · {rest.city} · {rest.is_open ? 'Open' : 'Closed'}
                  </p>
                </div>
                <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs text-stone-600 tabular-nums">
                  <span>{rest.eta_minutes} min · {rest.distance_km} km</span>
                  <span className="font-semibold text-stone-900">From ₹{rest.min_dish_price}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Safe Popular Dishes */}
      {popularDishes.length > 0 && (
        <section className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between mb-6">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900">Popular Dishes For You</h2>
              <p className="text-sm text-stone-600 mt-1">
                Verified safe for your {user?.diet || 'veg'} profile
                {user && user.allergens.length > 0 ? ` without ${user.allergens.join(', ')}` : ''}
              </p>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {popularDishes.slice(0, 4).map((dish) => (
              <div
                key={dish.id}
                className="bg-white rounded-xl border border-stone-200/70 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-stone-500 truncate">{dish.restaurant_name}</p>
                  <h3 className="text-sm font-semibold text-stone-900 leading-snug">{dish.name}</h3>
                  <p className="text-xs text-stone-500 tabular-nums">
                    {dish.jain_friendly ? 'Jain · ' : ''}
                    {dish.veg_type === 'veg' ? 'Veg' : dish.veg_type === 'egg' ? 'Egg' : 'Non-veg'} · Spice {dish.spice_level}/5 · {dish.prep_minutes}m prep
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                  <span className="font-mono text-sm font-semibold text-stone-900 tabular-nums">₹{dish.price}</span>
                  <button
                    onClick={() => onQuickAddDish(dish.id)}
                    className="h-8 px-3 rounded-lg bg-orange-50 hover:bg-orange-600 text-orange-700 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* How It Works */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="bg-white rounded-2xl border border-stone-200/80 p-8 sm:p-10">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 mb-2">How Twiggy Genie Works</h2>
          <p className="text-sm text-stone-600 mb-8 max-w-2xl">
            Every recommendation and cart action flows through the same authenticated commerce engine and remote MCP server—so safety is enforced in code, never left to prompt luck.
          </p>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="space-y-2.5">
              <div className="h-10 w-10 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
                <Terminal className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-stone-900">1. Natural Request over MCP</h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                Ask Genie AI—or connect any external MCP client to <span className="font-mono text-xs">/mcp</span>—using your personal bearer token.
              </p>
            </div>
            <div className="space-y-2.5">
              <div className="h-10 w-10 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-stone-900">2. Code-Level Guardrails</h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                Diet rules, allergens, closed kitchens, prompt-injection stripping, and single-use confirmation IDs are verified on the server.
              </p>
            </div>
            <div className="space-y-2.5">
              <div className="h-10 w-10 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
                <Zap className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-stone-900">3. Explicit Confirm & Live Track</h3>
              <p className="text-sm text-stone-600 leading-relaxed">
                Preview totals, confirm orders explicitly (with extra verification above ₹2,000), and follow live kitchen status updates.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 border-t border-stone-200/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
        <p className="font-medium text-stone-700">Twiggy Genie · AI-Powered Food Ordering over MCP</p>
        <div className="flex items-center gap-5">
          <button onClick={() => onNavigate('restaurants')} className="hover:text-stone-900 cursor-pointer">
            Restaurants
          </button>
          <button onClick={() => onNavigate('genie')} className="hover:text-stone-900 cursor-pointer">
            Genie AI
          </button>
          <button onClick={() => onNavigate('orders')} className="hover:text-stone-900 cursor-pointer">
            Orders
          </button>
          <button onClick={() => onNavigate('eval')} className="hover:text-stone-900 cursor-pointer">
            MCP & Eval
          </button>
        </div>
      </footer>
    </div>
  );
}
