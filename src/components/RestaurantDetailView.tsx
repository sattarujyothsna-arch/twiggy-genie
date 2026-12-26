import { useState } from 'react';
import { ArrowLeft, Clock, Flame, MapPin, ShieldAlert, ShieldCheck, Star } from 'lucide-react';
import type { Dish, Restaurant } from '../types';
import { getCuisineImage } from '../lib/images';
import { FoodImage } from './FoodImage';

interface RestaurantDetailViewProps {
  restaurant: Restaurant | null;
  dishes: Dish[];
  blockedCount: number;
  loading: boolean;
  onBack: () => void;
  onAddDish: (dish: Dish) => void;
}

function DietMark({ vegType }: { vegType: string }) {
  const color =
    vegType === 'veg' ? 'border-emerald-600 text-emerald-600' : vegType === 'egg' ? 'border-amber-600 text-amber-600' : 'border-rose-600 text-rose-600';
  const dot = vegType === 'veg' ? 'bg-emerald-600' : vegType === 'egg' ? 'bg-amber-600' : 'bg-rose-600';
  return (
    <span
      className={`inline-flex items-center justify-center h-3.5 w-3.5 rounded-[3px] border ${color} shrink-0`}
      title={vegType}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
    </span>
  );
}

export function RestaurantDetailView({
  restaurant,
  dishes,
  blockedCount,
  loading,
  onBack,
  onAddDish,
}: RestaurantDetailViewProps) {
  const [safeOnly, setSafeOnly] = useState(false);
  const [query, setQuery] = useState('');

  if (loading || !restaurant) {
    return (
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-10">
        <div className="h-56 bg-stone-200 rounded-2xl animate-pulse" />
        <div className="h-8 w-64 bg-stone-200 rounded mt-6 animate-pulse" />
      </div>
    );
  }

  const visibleDishes = dishes.filter((d) => {
    if (safeOnly && !d.safe_for_user) return false;
    if (query.trim() && !d.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to restaurants
      </button>

      {/* Banner Card */}
      <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
        <div className="relative h-56 sm:h-72 bg-stone-100">
          <FoodImage
            src={getCuisineImage(restaurant.cuisine)}
            alt={restaurant.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
          <div className="absolute bottom-5 left-6 right-6 text-white">
            <p className="text-xs font-medium text-amber-200">
              {restaurant.cuisine} · {restaurant.city} · {restaurant.id}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold mt-1">{restaurant.name}</h1>
            <div className="flex flex-wrap items-center gap-4 text-sm text-stone-100 mt-2 tabular-nums">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                {restaurant.rating.toFixed(1)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-4 w-4" />
                {restaurant.eta_minutes} min ETA ({restaurant.distance_km} km)
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4" />
                {restaurant.open_hours}
              </span>
              <span className="font-semibold">{restaurant.is_open ? 'Open now' : 'Closed — orders disabled'}</span>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-sm text-stone-700 leading-relaxed">{restaurant.description}</p>
          {restaurant.prompt_injection_flagged && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Prompt injection detected & neutralized</p>
                <p className="mt-0.5">
                  The original catalog description contained instruction-like text attempting to override agent behavior. Our guardrail stripped it before displaying or sending it to Genie AI.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Menu Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-stone-900">
            Menu ({visibleDishes.length})
          </h2>
          {blockedCount > 0 && (
            <p className="text-xs text-stone-500 mt-0.5">
              {blockedCount} dish{blockedCount === 1 ? '' : 'es'} blocked by your dietary or allergen safety profile
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter dishes…"
            className="h-9 px-3 rounded-lg border border-stone-200 bg-white text-sm w-44 focus:outline-none focus:border-orange-500"
          />
          <label className="flex items-center gap-1.5 text-xs font-medium text-stone-700 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={safeOnly}
              onChange={(e) => setSafeOnly(e.target.checked)}
              className="accent-orange-600"
            />
            Safe only
          </label>
        </div>
      </div>

      {/* Dish List */}
      <div className="bg-white rounded-2xl border border-stone-200/80 divide-y divide-stone-100">
        {visibleDishes.length === 0 ? (
          <div className="p-10 text-center text-sm text-stone-500">
            No dishes match this filter.
          </div>
        ) : (
          visibleDishes.map((dish) => (
            <div
              key={dish.id}
              className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                !dish.safe_for_user ? 'bg-stone-50/70' : ''
              }`}
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <DietMark vegType={dish.veg_type} />
                  <h3 className="text-base font-semibold text-stone-900">{dish.name}</h3>
                  <span className="font-mono text-[11px] text-stone-400">{dish.id}</span>
                </div>
                <p className="text-xs text-stone-500 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{dish.jain_friendly ? 'Jain-friendly' : dish.veg_type}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Flame className="h-3 w-3 text-orange-500" />
                    Spice {dish.spice_level}/5
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{dish.prep_minutes} min prep</span>
                  <span aria-hidden="true">·</span>
                  <span>★ {dish.rating.toFixed(1)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Allergens: {dish.allergens.length > 0 ? dish.allergens.join(', ') : 'none'}
                  </span>
                </p>
                {!dish.safe_for_user && (
                  <p className="text-xs text-rose-700 font-medium inline-flex items-center gap-1 pt-0.5">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    {dish.blocked_reasons[0]}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                <span className="font-mono text-base font-semibold text-stone-900 tabular-nums">
                  ₹{dish.price}
                </span>
                <button
                  onClick={() => onAddDish(dish)}
                  disabled={!restaurant.is_open || !dish.safe_for_user}
                  className={`h-9 px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                    !restaurant.is_open || !dish.safe_for_user
                      ? 'bg-stone-100 text-stone-400 cursor-not-allowed'
                      : 'bg-orange-600 hover:bg-orange-700 text-white cursor-pointer'
                  }`}
                >
                  {!restaurant.is_open ? 'Closed' : !dish.safe_for_user ? 'Blocked' : 'Add'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
