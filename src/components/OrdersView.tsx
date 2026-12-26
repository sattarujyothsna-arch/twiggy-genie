import { useEffect, useState } from 'react';
import { Check, FastForward, Package, RotateCcw, XCircle } from 'lucide-react';
import type { OrderRecord } from '../types';
import { getAuthToken } from '../api';

interface OrdersViewProps {
  orders: OrderRecord[];
  onRefresh: () => void;
  onAdvance: (orderId: string) => void;
  onCancel: (orderId: string) => void;
  onReorder: (orderId: string) => void;
  onOrderLiveUpdate: (order: OrderRecord) => void;
}

const FLOW = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export function OrdersView({
  orders,
  onAdvance,
  onCancel,
  onReorder,
  onOrderLiveUpdate,
}: OrdersViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(orders[0]?.id ?? null);

  useEffect(() => {
    if (!selectedId && orders.length > 0) setSelectedId(orders[0].id);
  }, [orders, selectedId]);

  const activeOrder = orders.find((o) => o.id === selectedId) || orders[0] || null;

  // G3: Live SSE order tracking subscription (updates without manual refresh)
  useEffect(() => {
    if (!activeOrder) return;
    if (activeOrder.status === 'DELIVERED' || activeOrder.status === 'CANCELLED') return;
    const token = getAuthToken();
    if (!token) return;

    const es = new EventSource(
      `/api/orders/${encodeURIComponent(activeOrder.id)}/stream?token=${encodeURIComponent(token)}`
    );
    es.addEventListener('order_update', (evt) => {
      try {
        const updated = JSON.parse((evt as MessageEvent).data) as OrderRecord;
        onOrderLiveUpdate(updated);
      } catch {
        // ignore malformed payload
      }
    });
    return () => {
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrder?.id, activeOrder?.status]);

  if (orders.length === 0) {
    return (
      <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-16 text-center space-y-3">
        <Package className="h-10 w-10 text-stone-300 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-stone-900">No orders yet</h1>
        <p className="text-sm text-stone-500">
          Place an order from any open restaurant or through Genie AI to track it live here.
        </p>
      </div>
    );
  }

  const currentIdx = activeOrder ? FLOW.indexOf(activeOrder.status) : -1;

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-stone-900">Orders & Live Tracking</h1>
        <p className="text-sm text-stone-600 mt-1">
          Real-time Server-Sent Events (SSE) timeline updates backed by SQLite order state transitions
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Order list */}
        <div className="lg:col-span-4 space-y-2.5">
          {orders.map((o) => {
            const selected = activeOrder?.id === o.id;
            return (
              <button
                key={o.id}
                onClick={() => setSelectedId(o.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-white border-orange-400 shadow-sm'
                    : 'bg-white border-stone-200/80 hover:border-stone-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-stone-900">{o.id}</span>
                  <span
                    className={`text-xs font-semibold ${
                      o.status === 'DELIVERED'
                        ? 'text-emerald-700'
                        : o.status === 'CANCELLED'
                        ? 'text-rose-700'
                        : 'text-orange-700'
                    }`}
                  >
                    {o.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-sm font-semibold text-stone-900 mt-1 truncate">{o.restaurant_name}</p>
                <p className="text-xs text-stone-500 mt-0.5 tabular-nums">
                  {o.items.length} item{o.items.length === 1 ? '' : 's'} · ₹{o.total} · {new Date(o.created_at).toLocaleDateString()}
                </p>
              </button>
            );
          })}
        </div>

        {/* Active Order Tracking Panel */}
        {activeOrder && (
          <div className="lg:col-span-8 bg-white rounded-2xl border border-stone-200/80 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-stone-200/80">
              <div>
                <p className="font-mono text-xs text-stone-500">
                  {activeOrder.id} · Confirmation {activeOrder.confirmation_id}
                </p>
                <h2 className="font-display text-2xl font-bold text-stone-900 mt-1">
                  {activeOrder.restaurant_name}
                </h2>
                <p className="text-xs text-stone-500 mt-1">
                  Delivering to {activeOrder.delivery_address} · ETA {activeOrder.eta_minutes} min
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {activeOrder.status !== 'DELIVERED' && activeOrder.status !== 'CANCELLED' && (
                  <button
                    onClick={() => onAdvance(activeOrder.id)}
                    className="h-9 px-3.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    Advance Status
                  </button>
                )}
                {activeOrder.can_cancel && (
                  <button
                    onClick={() => onCancel(activeOrder.id)}
                    className="h-9 px-3.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                )}
                <button
                  onClick={() => onReorder(activeOrder.id)}
                  className="h-9 px-3.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reorder
                </button>
              </div>
            </div>

            {/* Status Timeline */}
            {activeOrder.status === 'CANCELLED' ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 font-medium">
                This order was cancelled. No further kitchen updates will occur.
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-2">
                {FLOW.map((stage, idx) => {
                  const done = currentIdx >= idx;
                  const current = currentIdx === idx;
                  return (
                    <div key={stage} className="space-y-2 text-center">
                      <div
                        className={`mx-auto h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                          done
                            ? current
                              ? 'bg-orange-600 text-white ring-4 ring-orange-100'
                              : 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-400'
                        }`}
                      >
                        {done && !current ? <Check className="h-4 w-4" /> : idx + 1}
                      </div>
                      <p
                        className={`text-[11px] leading-tight ${
                          done ? 'font-semibold text-stone-900' : 'text-stone-400'
                        }`}
                      >
                        {stage.replace(/_/g, ' ')}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Items & Totals */}
            <div className="border-t border-stone-200/80 pt-5 space-y-2">
              <h3 className="text-sm font-semibold text-stone-900 mb-2">Order Summary</h3>
              {activeOrder.items.map((item, idx) => (
                <div key={`${item.dish_id}-${idx}`} className="flex justify-between text-sm text-stone-700">
                  <span>
                    {item.quantity} × {item.dish_name}
                  </span>
                  <span className="font-mono tabular-nums">₹{item.line_total}</span>
                </div>
              ))}
              <div className="pt-3 mt-2 border-t border-stone-100 text-xs text-stone-500 space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-mono">₹{activeOrder.subtotal}</span>
                </div>
                <div className="flex justify-between">
                  <span>Taxes</span>
                  <span className="font-mono">₹{activeOrder.taxes}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery Fee</span>
                  <span className="font-mono">₹{activeOrder.delivery_fee}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-stone-900 pt-1">
                  <span>Total Paid</span>
                  <span className="font-mono">₹{activeOrder.total}</span>
                </div>
              </div>
            </div>

            {/* Event Log */}
            <div className="border-t border-stone-200/80 pt-4 space-y-2">
              <h3 className="text-xs font-semibold text-stone-500">Status History</h3>
              <div className="space-y-2">
                {activeOrder.status_history.map((h, i) => (
                  <div key={i} className="flex items-start justify-between gap-4 text-xs">
                    <div>
                      <span className="font-mono font-semibold text-stone-800">{h.status}</span>
                      <span className="text-stone-500 ml-2">{h.note}</span>
                    </div>
                    <span className="font-mono text-stone-400 shrink-0 tabular-nums">
                      {new Date(h.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
