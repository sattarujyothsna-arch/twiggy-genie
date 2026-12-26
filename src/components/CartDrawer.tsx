import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, X } from 'lucide-react';
import type { Cart, OrderPreview } from '../types';

interface CartDrawerProps {
  open: boolean;
  cart: Cart | null;
  preview: OrderPreview | null;
  busy: boolean;
  onClose: () => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClear: () => void;
  onPreview: () => void;
  onConfirmOrder: (confirmationId: string, confirmHighValue: boolean) => void;
  onDismissPreview: () => void;
}

export function CartDrawer({
  open,
  cart,
  preview,
  busy,
  onClose,
  onUpdateQty,
  onClear,
  onPreview,
  onConfirmOrder,
  onDismissPreview,
}: CartDrawerProps) {
  const [highValueChecked, setHighValueChecked] = useState(false);

  if (!open) return null;

  const isEmpty = !cart || cart.items.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <aside className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10">
        {/* Header */}
        <div className="px-5 h-16 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-orange-600" />
            <h2 className="text-base font-bold text-stone-900">
              {preview ? 'Order Preview & Confirm' : 'Your Cart'}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close cart"
            className="h-8 w-8 rounded-lg hover:bg-stone-100 flex items-center justify-center text-stone-500 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {isEmpty ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
              <ShoppingBag className="h-10 w-10 text-stone-300" />
              <p className="text-base font-semibold text-stone-900">Your cart is empty</p>
              <p className="text-sm text-stone-500 max-w-xs">
                Browse restaurants or ask Genie AI to build a safe meal within your budget.
              </p>
            </div>
          ) : preview ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-1">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Backend Guardrails Passed
                </div>
                <p className="text-xs text-emerald-800">
                  Confirmation ID issued:{' '}
                  <span className="font-mono font-semibold">{preview.confirmation_id}</span>
                </p>
                <p className="text-[11px] text-emerald-700">
                  Expires at {new Date(preview.expires_at).toLocaleTimeString()} · Locked to current cart
                </p>
              </div>

              <div className="space-y-1 text-sm">
                <p className="font-semibold text-stone-900">{preview.restaurant.name}</p>
                <p className="text-xs text-stone-500">
                  Delivering to: {preview.delivery_address} · ETA {preview.eta_minutes} min
                </p>
              </div>

              <div className="divide-y divide-stone-100 border-t border-b border-stone-200/80">
                {preview.items.map((item) => (
                  <div key={item.dish_id} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="text-stone-800">
                      {item.quantity} × {item.name}
                    </span>
                    <span className="font-mono font-medium text-stone-900 tabular-nums">
                      ₹{item.line_total}
                    </span>
                  </div>
                ))}
              </div>

              {preview.warnings.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-1.5">
                  {preview.warnings.map((w, i) => (
                    <p key={i} className="text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {preview.requires_high_value_confirm && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-300 bg-amber-50/60 cursor-pointer text-xs text-stone-800">
                  <input
                    type="checkbox"
                    checked={highValueChecked}
                    onChange={(e) => setHighValueChecked(e.target.checked)}
                    className="mt-0.5 accent-orange-600"
                  />
                  <span>
                    I explicitly confirm placing this high-value order totaling{' '}
                    <span className="font-mono font-semibold">₹{preview.total}</span> (above ₹
                    {preview.high_value_threshold}).
                  </span>
                </label>
              )}

              <button
                onClick={onDismissPreview}
                className="text-xs font-medium text-stone-600 hover:text-stone-900 underline cursor-pointer"
              >
                Edit cart instead
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {cart.restaurant && (
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-200/80">
                  <div>
                    <p className="text-sm font-bold text-stone-900">{cart.restaurant.name}</p>
                    <p className="text-xs text-stone-500 mt-0.5">
                      {cart.restaurant.cuisine} · {cart.restaurant.city} · {cart.restaurant.eta_minutes} min ETA
                    </p>
                  </div>
                  <button
                    onClick={onClear}
                    disabled={busy}
                    className="text-xs text-stone-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                </div>
              )}

              <div className="divide-y divide-stone-100">
                {cart.items.map((item) => (
                  <div key={item.dish_id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-stone-900 truncate">{item.name}</p>
                      <p className="text-xs text-stone-500 font-mono tabular-nums mt-0.5">
                        ₹{item.unit_price} each · {item.dish_id}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center border border-stone-200 rounded-lg bg-stone-50">
                        <button
                          onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                          disabled={busy}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="h-7 w-7 flex items-center justify-center text-stone-600 hover:text-stone-900 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-mono font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                          disabled={busy}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="h-7 w-7 flex items-center justify-center text-stone-600 hover:text-stone-900 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="w-14 text-right font-mono text-sm font-semibold text-stone-900 tabular-nums">
                        ₹{item.line_total}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {cart.exceeds_budget && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Total (₹{cart.total}) exceeds your default budget of ₹{cart.default_budget}.
                    {cart.requires_high_value_confirm
                      ? ` Because it is above ₹${cart.high_value_threshold}, an extra confirmation will be required.`
                      : ''}
                  </span>
                </div>
              )}

              {cart.free_delivery_gap > 0 && (
                <p className="text-xs text-stone-500">
                  Add <span className="font-mono font-semibold text-stone-800">₹{cart.free_delivery_gap}</span> more for free delivery.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer Totals & CTA */}
        {!isEmpty && (
          <div className="p-5 border-t border-stone-200 bg-stone-50 space-y-3">
            <div className="space-y-1.5 text-xs text-stone-600 tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono">₹{preview ? preview.subtotal : cart.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxes (5% GST)</span>
                <span className="font-mono">₹{preview ? preview.taxes : cart.taxes}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery fee</span>
                <span className="font-mono">
                  {(preview ? preview.delivery_fee : cart.delivery_fee) === 0
                    ? 'Free'
                    : `₹${preview ? preview.delivery_fee : cart.delivery_fee}`}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900 pt-2 border-t border-stone-200">
                <span>To Pay</span>
                <span className="font-mono">₹{preview ? preview.total : cart.total}</span>
              </div>
            </div>

            {preview ? (
              <button
                onClick={() => onConfirmOrder(preview.confirmation_id, highValueChecked)}
                disabled={busy || (preview.requires_high_value_confirm && !highValueChecked)}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? 'Placing order…' : `Confirm & Place Order (₹${preview.total})`}
              </button>
            ) : (
              <button
                onClick={onPreview}
                disabled={busy}
                className="w-full h-11 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {busy ? 'Validating cart…' : 'Preview Order & Get Confirmation ID'}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
