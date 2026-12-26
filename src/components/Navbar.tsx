import { ShoppingBag, User } from 'lucide-react';
import type { ActivePage, UserProfile } from '../types';

interface NavbarProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  cartCount: number;
  onOpenCart: () => void;
  user: UserProfile | null;
  onOpenProfile: () => void;
}

const NAV_ITEMS: Array<{ id: ActivePage; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'restaurants', label: 'Restaurants' },
  { id: 'genie', label: 'Genie AI' },
  { id: 'orders', label: 'Orders' },
  { id: 'eval', label: 'MCP & Eval' },
];

export function Navbar({ activePage, onNavigate, cartCount, onOpenCart, user, onOpenProfile }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 bg-[#FAF9F7]/95 backdrop-blur-md border-b border-stone-200/80">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single wordmark */}
        <button
          onClick={() => onNavigate('home')}
          className="font-display text-xl font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 hover:text-orange-600 transition-colors cursor-pointer"
        >
          Twiggy Genie
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id || (item.id === 'restaurants' && activePage === 'detail');
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-stone-900 font-semibold after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-orange-600 after:rounded-full'
                    : 'hover:text-stone-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Cart & Account action cluster */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onOpenProfile}
            className="h-9 px-3 rounded-lg text-sm font-medium text-stone-700 hover:bg-stone-200/60 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            title={user ? `${user.name} (${user.diet})` : 'Account'}
          >
            <User className="h-4 w-4 text-stone-500" />
            <span className="hidden sm:inline max-w-[110px] truncate">{user ? user.name.split(' ')[0] : 'Sign in'}</span>
          </button>
          <button
            onClick={onOpenCart}
            className="h-9 px-4 rounded-lg text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="tabular-nums">Cart{cartCount > 0 ? ` (${cartCount})` : ''}</span>
          </button>
        </div>
      </div>

      {/* Compact single-row mobile nav */}
      <nav className="md:hidden border-t border-stone-200/60 px-3 py-1.5 flex items-center justify-between gap-1 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = activePage === item.id || (item.id === 'restaurants' && activePage === 'detail');
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                isActive ? 'bg-orange-50 text-orange-700 font-semibold' : 'text-stone-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
