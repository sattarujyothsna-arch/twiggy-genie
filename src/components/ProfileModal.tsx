import { useState, type FormEvent } from 'react';
import { LogOut, X } from 'lucide-react';
import type { DietType, UserProfile } from '../types';

interface ProfileModalProps {
  open: boolean;
  user: UserProfile | null;
  cities: string[];
  allergensList: string[];
  onClose: () => void;
  onUpdateProfile: (data: {
    name: string;
    address: string;
    city: string;
    diet: DietType;
    allergens: string[];
    default_budget: number;
  }) => Promise<void>;
  onRegister: (data: {
    name: string;
    email: string;
    password: string;
    address: string;
    city: string;
    diet: DietType;
    allergens: string[];
    default_budget: number;
  }) => Promise<void>;
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function ProfileModal({
  open,
  user,
  cities,
  allergensList,
  onClose,
  onUpdateProfile,
  onRegister,
  onLogin,
  onLogout,
}: ProfileModalProps) {
  const [tab, setTab] = useState<'profile' | 'login' | 'register'>(user ? 'profile' : 'login');
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState(user?.address || '');
  const [city, setCity] = useState(user?.city || 'Bengaluru');
  const [diet, setDiet] = useState<DietType>(user?.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens || []);
  const [budget, setBudget] = useState(String(user?.defaultBudget || 500));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (tab === 'profile' && user) {
        await onUpdateProfile({
          name: name || user.name,
          address: address || user.address,
          city,
          diet,
          allergens,
          default_budget: Number(budget) || 500,
        });
        onClose();
      } else if (tab === 'login') {
        await onLogin(email, password);
        onClose();
      } else {
        await onRegister({
          name,
          email,
          password,
          address: address || `${city}, India`,
          city,
          diet,
          allergens,
          default_budget: Number(budget) || 500,
        });
        onClose();
      }
    } catch (eObj) {
      setErr(eObj instanceof Error ? eObj.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-stone-900/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative bg-white rounded-2xl border border-stone-200 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto z-10 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-stone-900">
            {tab === 'profile' ? 'Your Safety Profile' : tab === 'login' ? 'Sign In' : 'Create Account'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="h-8 w-8 rounded-lg hover:bg-stone-100 flex items-center justify-center text-stone-500 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="flex gap-1 p-1 bg-stone-100 rounded-lg">
          {user && (
            <button
              type="button"
              onClick={() => {
                setTab('profile');
                setName(user.name);
                setAddress(user.address);
                setCity(user.city);
                setDiet(user.diet);
                setAllergens(user.allergens);
                setBudget(String(user.defaultBudget));
                setErr(null);
              }}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === 'profile' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
              }`}
            >
              Profile
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setErr(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setErr(null);
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'register' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab !== 'login' && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-stone-200 text-sm focus:outline-none focus:border-orange-500"
              />
            </div>
          )}

          {(tab === 'login' || tab === 'register') && (
            <>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-stone-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={tab === 'register' ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-stone-200 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
            </>
          )}

          {tab !== 'login' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-stone-200 text-sm bg-white"
                  >
                    {cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Default Budget (₹)</label>
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-stone-200 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Delivery Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, area, city"
                  className="w-full h-10 px-3 rounded-lg border border-stone-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">Dietary Preference</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['veg', 'jain', 'eggetarian', 'nonveg'] as DietType[]).map((d) => (
                    <button
                      type="button"
                      key={d}
                      onClick={() => setDiet(d)}
                      className={`h-9 rounded-lg border text-xs font-semibold capitalize cursor-pointer ${
                        diet === d
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Declared Allergens (enforced in backend code)
                </label>
                <div className="flex flex-wrap gap-2">
                  {allergensList.map((a) => {
                    const checked = allergens.includes(a);
                    return (
                      <button
                        type="button"
                        key={a}
                        onClick={() => toggleAllergen(a)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          checked
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {err && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{err}</p>}

          <div className="flex items-center justify-between pt-2 gap-3">
            {tab === 'profile' && user ? (
              <button
                type="button"
                onClick={async () => {
                  await onLogout();
                  onClose();
                }}
                className="h-10 px-4 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Switch / Logout
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-6 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white text-sm font-semibold cursor-pointer"
            >
              {busy ? 'Saving…' : tab === 'profile' ? 'Save Profile' : tab === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
