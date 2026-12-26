import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  Cart,
  ChatMessage,
  OrderPreview,
  OrderRecord,
  ToolCallTrace,
  UserProfile,
  UsualOrderSuggestion,
} from '../types';
import { streamGenieChat } from '../api';

interface GenieChatViewProps {
  user: UserProfile | null;
  cart: Cart | null;
  messages: ChatMessage[];
  usualOrder: UsualOrderSuggestion | null;
  aiConfigured: boolean;
  pendingPrompt: string | null;
  onClearPendingPrompt: () => void;
  onMessagesChange: (messages: ChatMessage[]) => void;
  onCartUpdated: (cart: Cart) => void;
  onOrderUpdated: (order: OrderRecord) => void;
  onClearHistory: () => void;
  onPreviewFromCart: () => void;
  onConfirmOrder: (confirmationId: string, confirmHighValue: boolean) => void;
  onReorderUsual: (orderId: string) => void;
  onOpenCart: () => void;
}

const SUGGESTED_PROMPTS = [
  'Find spicy vegetarian food under ₹300, no peanuts.',
  'Show me top-rated open restaurants in Hyderabad.',
  'I want Jain food without gluten.',
  'Track my last order.',
  'I want prawn curry.',
];

function ToolTraceAccordion({ traces }: { traces: ToolCallTrace[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  if (!traces || traces.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-1.5">
      {traces.map((t, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div
            key={`${t.id}-${idx}`}
            className="rounded-lg border border-stone-200/90 bg-stone-50/90 overflow-hidden text-xs"
          >
            <button
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-stone-100/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Wrench className="h-3.5 w-3.5 text-orange-600 shrink-0" />
                <span className="font-mono font-semibold text-stone-800 truncate">{t.name}</span>
                <span className={t.status === 'ok' ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                  {t.status === 'ok' ? 'ok' : t.code || 'blocked'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-stone-500 font-mono tabular-nums shrink-0">
                <span>{t.latency_ms}ms</span>
                {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </div>
            </button>
            {isOpen && (
              <div className="px-3 py-2.5 border-t border-stone-200 bg-white space-y-2 font-mono text-[11px] overflow-x-auto">
                <div>
                  <p className="text-stone-400 mb-0.5">Arguments</p>
                  <pre className="text-stone-800 whitespace-pre-wrap break-all">
                    {JSON.stringify(t.args, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="text-stone-400 mb-0.5">Result</p>
                  <pre className="text-stone-700 whitespace-pre-wrap break-all max-h-52 overflow-y-auto">
                    {JSON.stringify(t.result, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function GenieChatView({
  user,
  cart,
  messages,
  usualOrder,
  aiConfigured,
  pendingPrompt,
  onClearPendingPrompt,
  onMessagesChange,
  onCartUpdated,
  onOrderUpdated,
  onClearHistory,
  onPreviewFromCart,
  onConfirmOrder,
  onReorderUsual,
  onOpenCart,
}: GenieChatViewProps) {
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [thinkingMsg, setThinkingMsg] = useState<string | null>(null);
  const [liveText, setLiveText] = useState('');
  const [liveTraces, setLiveTraces] = useState<ToolCallTrace[]>([]);
  const [livePreview, setLivePreview] = useState<OrderPreview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, liveText, liveTraces.length, thinkingMsg]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming) return;

    setInput('');
    setErrorMsg(null);
    setStreaming(true);
    setThinkingMsg('Connecting to Genie AI…');
    setLiveText('');
    setLiveTraces([]);

    const optimisticUser: ChatMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      content: trimmed,
      tool_calls: [],
      created_at: new Date().toISOString(),
    };
    const nextHistory = [...messages, optimisticUser];
    onMessagesChange(nextHistory);

    let accumulated = '';
    const tracesAcc: ToolCallTrace[] = [];

    await streamGenieChat(trimmed, {
      onThinking: (msg) => setThinkingMsg(msg),
      onToolCall: (call) => {
        setThinkingMsg(`Calling MCP tool: ${call.name}…`);
      },
      onToolResult: (trace) => {
        tracesAcc.push(trace);
        setLiveTraces([...tracesAcc]);
      },
      onTextDelta: (chunk) => {
        setThinkingMsg(null);
        accumulated += chunk;
        setLiveText(accumulated);
      },
      onCartUpdated: (updatedCart) => onCartUpdated(updatedCart),
      onOrderPreview: (preview) => {
        setLivePreview(preview);
        setHighValueAck(false);
      },
      onOrderUpdated: (order) => {
        onOrderUpdated(order);
        setLivePreview(null);
      },
      onDone: ({ message, cart: finalCart, preview }) => {
        onMessagesChange([...nextHistory, message]);
        onCartUpdated(finalCart);
        if (preview) setLivePreview(preview);
        setStreaming(false);
        setThinkingMsg(null);
        setLiveText('');
        setLiveTraces([]);
      },
      onError: (err) => {
        onMessagesChange(messages);
        setInput(trimmed);
        setErrorMsg(err.message);
        setStreaming(false);
        setThinkingMsg(null);
        setLiveText('');
      },
    });
  };

  useEffect(() => {
    if (pendingPrompt && !streaming) {
      const p = pendingPrompt;
      onClearPendingPrompt();
      sendMessage(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6">
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Chat Column */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-stone-200/80 flex flex-col h-[calc(100vh-140px)] min-h-[560px]">
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-stone-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
                <Bot className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-stone-900 truncate">Genie AI Assistant</h1>
                <p className="text-xs text-stone-500 truncate">
                  Uses the 8 remote MCP tools · {user?.diet || 'veg'} · {user?.city || 'Bengaluru'}
                  {user && user.allergens.length > 0 ? ` · no ${user.allergens.join(', ')}` : ''}
                </p>
              </div>
            </div>
            <button
              onClick={onClearHistory}
              disabled={streaming || messages.length === 0}
              className="h-8 px-2.5 rounded-lg text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>

          {!aiConfigured && (
            <div className="mx-4 mt-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <p>
                <span className="font-semibold">GEMINI_API_KEY is not configured.</span> Genie AI requires a server-side Gemini API key in Settings → Secrets. You can still browse menus, manage your cart, use MCP directly, and run evaluations.
              </p>
            </div>
          )}

          {/* Usual Order Preference Memory Banner */}
          {usualOrder?.available && messages.length === 0 && (
            <div className="mx-4 mt-4 rounded-xl bg-orange-50/70 border border-orange-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-stone-800">
                <p className="font-semibold text-orange-900 flex items-center gap-1.5">
                  <RotateCcw className="h-3.5 w-3.5" />
                  Preference Memory
                </p>
                <p className="mt-0.5">
                  {usualOrder.message} (₹{usualOrder.total})
                </p>
              </div>
              <button
                onClick={() => usualOrder.order_id && onReorderUsual(usualOrder.order_id)}
                className="h-8 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reorder usual
              </button>
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
            {messages.length === 0 && !streaming ? (
              <div className="py-8 space-y-5">
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl font-bold text-stone-900">What are you craving today?</h2>
                  <p className="text-sm text-stone-600 max-w-lg">
                    Ask naturally across multiple turns. Every restaurant search, cart edit, preview confirmation, and safety check runs through live MCP tools.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_PROMPTS.map((p) => (
                    <button
                      key={p}
                      onClick={() => sendMessage(p)}
                      className="px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 hover:border-orange-300 hover:bg-orange-50/50 text-xs font-medium text-stone-800 transition-colors text-left cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-100/90 text-stone-900'
                    }`}
                  >
                    {m.content}
                  </div>
                  {m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0 && (
                    <div className="w-full max-w-[85%]">
                      <ToolTraceAccordion traces={m.tool_calls} />
                    </div>
                  )}
                </div>
              ))
            )}

            {streaming && (
              <div className="flex flex-col items-start space-y-2">
                {thinkingMsg && (
                  <p className="text-xs font-medium text-orange-700">{thinkingMsg}</p>
                )}
                {liveTraces.length > 0 && (
                  <div className="w-full max-w-[85%]">
                    <ToolTraceAccordion traces={liveTraces} />
                  </div>
                )}
                {liveText && (
                  <div className="max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap bg-stone-100/90 text-stone-900">
                    {liveText}
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Composer */}
          <form onSubmit={handleSubmit} className="p-4 border-t border-stone-200/80 flex items-center gap-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder="Ask Genie: e.g. 'Add 2 masala dosas' or 'Replace one with paneer dosa'…"
              className="flex-1 h-11 px-4 rounded-xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/25 focus:border-orange-500 focus:bg-white"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              aria-label="Send message"
              className="h-11 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>

        {/* Live Cart & Order Preview Sidebar */}
        <div className="lg:col-span-4 space-y-5">
          {livePreview && (
            <div className="bg-white rounded-2xl border border-emerald-300 p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-800 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Ready for Confirmation
              </div>
              <p className="text-xs text-stone-600">
                ID: <span className="font-mono font-semibold text-stone-900">{livePreview.confirmation_id}</span>
              </p>
              <div className="text-xs text-stone-700 space-y-1 border-t border-b border-stone-100 py-2.5">
                {livePreview.items.map((it) => (
                  <div key={it.dish_id} className="flex justify-between">
                    <span>
                      {it.quantity}× {it.name}
                    </span>
                    <span className="font-mono tabular-nums">₹{it.line_total}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold text-stone-900 pt-1.5">
                  <span>Total Payable</span>
                  <span className="font-mono tabular-nums">₹{livePreview.total}</span>
                </div>
              </div>
              {livePreview.requires_high_value_confirm && (
                <label className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 p-2.5 rounded-lg border border-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5 accent-orange-600"
                  />
                  <span>I explicitly approve this order over ₹{livePreview.high_value_threshold}.</span>
                </label>
              )}
              <button
                onClick={() => onConfirmOrder(livePreview.confirmation_id, highValueAck)}
                disabled={livePreview.requires_high_value_confirm && !highValueAck}
                className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm & Place Order
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-orange-600" />
                Live Cart
              </h2>
              {cart && cart.item_count > 0 && (
                <button
                  onClick={onOpenCart}
                  className="text-xs font-medium text-orange-600 hover:text-orange-700 cursor-pointer"
                >
                  Edit
                </button>
              )}
            </div>

            {!cart || cart.items.length === 0 ? (
              <p className="text-xs text-stone-500 py-4 text-center">
                No items in your cart yet. Ask Genie to add dishes for you.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="text-xs text-stone-600">
                  <p className="font-semibold text-stone-900">{cart.restaurant?.name}</p>
                  <p>{cart.restaurant?.eta_minutes} min ETA · {cart.restaurant?.city}</p>
                </div>
                <div className="divide-y divide-stone-100 border-t border-b border-stone-100">
                  {cart.items.map((i) => (
                    <div key={i.dish_id} className="py-2 flex justify-between text-xs">
                      <span className="text-stone-800 truncate pr-2">
                        {i.quantity}× {i.name}
                      </span>
                      <span className="font-mono font-semibold text-stone-900 tabular-nums shrink-0">
                        ₹{i.line_total}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-sm font-bold text-stone-900 tabular-nums">
                  <span>Total (incl. tax & delivery)</span>
                  <span className="font-mono">₹{cart.total}</span>
                </div>
                <button
                  onClick={onPreviewFromCart}
                  className="w-full h-9 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Preview & Confirm Order
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
