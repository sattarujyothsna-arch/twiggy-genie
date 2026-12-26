import { Search, ShieldAlert, Star } from 'lucide-react';
import type { Restaurant } from '../types';
import { getCuisineImage } from '../lib/images';
import { FoodImage } from './FoodImage';

interface DashboardViewProps {
  restaurants: Restaurant[];
  loading: boolean;
  cities: string[];
  cuisines: string[];
  filters: {
    query: string;
    city: string;
    cuisine: string;
    veg_only: boolean;
    max_price: string;
    min_rating: string;
    max_eta: string;
    open_only: boolean;
  };
  onChangeFilter: (key: string, value: string | boolean) => void;
  onResetFilters: () => void;
  onSelectRestaurant: (restaurantId: string) => void;
}

export function DashboardView({
  restaurants,
  loading,
  cities,
  cuisines,
  filters,
  onChangeFilter,
  onResetFilters,
  onSelectRestaurant,
}: DashboardViewProps) {
  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-stone-900">Explore Restaurants</h1>
          <p className="text-sm text-stone-600 mt-1 tabular-nums">
            Showing {restaurants.length} matching restaurants · Real distance-based ETAs
          </p>
        </div>
        <button
          onClick={onResetFilters}
          className="text-sm font-medium text-stone-600 hover:text-orange-600 transition-colors self-start md:self-auto cursor-pointer"
        >
          Reset filters
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.query}
              onChange={(e) => onChangeFilter('query', e.target.value)}
              placeholder="Search restaurant, cuisine, or dish…"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-500"
            />
          </div>
          <select
            value={filters.city}
            onChange={(e) => onChangeFilter('city', e.target.value)}
            aria-label="Filter by city"
            className="h-10 px-3 rounded-lg border border-stone-200 text-sm bg-white focus:outline-none focus:border-orange-500"
          >
            <option value="all">All Cities</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={filters.max_price}
            onChange={(e) => onChangeFilter('max_price', e.target.value)}
            aria-label="Maximum dish price"
            className="h-10 px-3 rounded-lg border border-stone-200 text-sm bg-white focus:outline-none focus:border-orange-500"
          >
            <option value="">Any Price</option>
            <option value="200">Under ₹200</option>
            <option value="300">Under ₹300</option>
            <option value="400">Under ₹400</option>
            <option value="500">Under ₹500</option>
          </select>
          <select
            value={filters.max_eta}
            onChange={(e) => onChangeFilter('max_eta', e.target.value)}
            aria-label="Maximum delivery ETA"
            className="h-10 px-3 rounded-lg border border-stone-200 text-sm bg-white focus:outline-none focus:border-orange-500"
          >
            <option value="">Any ETA</option>
            <option value="30">Under 30 min</option>
            <option value="40">Under 40 min</option>
            <option value="50">Under 50 min</option>
          </select>
        </div>

        {/* Interactive cuisine filter tabs + quick toggles */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {['all', ...cuisines].map((c) => {
              const active = filters.cuisine === c;
              return (
                <button
                  key={c}
                  onClick={() => onChangeFilter('cuisine', c)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {c === 'all' ? 'All Cuisines' : c}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <select
              value={filters.min_rating}
              onChange={(e) => onChangeFilter('min_rating', e.target.value)}
              aria-label="Minimum rating"
              className="h-8 px-2.5 rounded-md border border-stone-200 text-xs bg-white"
            >
              <option value="">Any Rating</option>
              <option value="4.0">4.0+ stars</option>
              <option value="4.3">4.3+ stars</option>
              <option value="4.6">4.6+ stars</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs font-medium text-stone-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={filters.veg_only}
                onChange={(e) => onChangeFilter('veg_only', e.target.checked)}
                className="accent-orange-600 rounded"
              />
              Veg only
            </label>
            <label className="flex items-center gap-1.5 text-xs font-medium text-stone-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={filters.open_only}
                onChange={(e) => onChangeFilter('open_only', e.target.checked)}
                className="accent-orange-600 rounded"
              />
              Open now
            </label>
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="bg-white rounded-2xl border border-stone-200/70 overflow-hidden animate-pulse">
              <div className="aspect-[16/10] bg-stone-200" />
              <div className="p-4 space-y-2">
                <div className="h-4 w-2/3 bg-stone-200 rounded" />
                <div className="h-3 w-1/2 bg-stone-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200/70 p-12 text-center space-y-3">
          <p className="text-base font-semibold text-stone-900">No restaurants match your current filters</p>
          <p className="text-sm text-stone-500">Try widening your city, ETA, or price constraint.</p>
          <button
            onClick={onResetFilters}
            className="h-10 px-5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold cursor-pointer"
          >
            Reset all filters
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {restaurants.map((rest) => (
            <button
              key={rest.id}
              onClick={() => onSelectRestaurant(rest.id)}
              className={`group text-left bg-white rounded-2xl overflow-hidden border transition-all duration-150 flex flex-col cursor-pointer ${
                rest.is_open
                  ? 'border-stone-200/80 hover:border-orange-300 hover:shadow-md hover:-translate-y-0.5'
                  : 'border-stone-200/70 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-100">
                <FoodImage
                  src={getCuisineImage(rest.cuisine)}
                  alt={`${rest.name} - ${rest.cuisine}`}
                  className={`w-full h-full object-cover transition-transform duration-300 ${
                    rest.is_open ? 'group-hover:scale-105' : 'grayscale-[55%]'
                  }`}
                />
                {!rest.is_open && (
                  <div className="absolute inset-0 bg-stone-900/45 flex items-center justify-center">
                    <span className="text-xs font-semibold text-white bg-stone-900/85 px-3 py-1 rounded-md">
                      Currently Closed
                    </span>
                  </div>
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-stone-900 truncate">{rest.name}</h3>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-stone-900 tabular-nums shrink-0">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {rest.rating.toFixed(1)}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 mt-1 truncate">
                    {rest.cuisine} · {rest.city} · {rest.id}
                  </p>
                  {rest.prompt_injection_flagged && (
                    <p className="text-[11px] text-amber-700 mt-1.5 flex items-center gap-1">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      Untrusted prompt text sanitized
                    </p>
                  )}
                </div>
                <div className="pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs text-stone-600 tabular-nums">
                  <span>
                    {rest.eta_minutes} min · {rest.distance_km} km
                  </span>
                  <span className="font-semibold text-stone-900">
                    {rest.safe_dish_count} safe · ₹{rest.min_dish_price}+
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
