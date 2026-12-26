import { useState } from 'react';
import { Check, CheckCircle2, Copy, KeyRound, Play, ShieldCheck, Terminal, XCircle } from 'lucide-react';
import type { EvalRunSummary, McpToolDoc } from '../types';
import { api } from '../api';

interface EvalAndMcpViewProps {
  mcpTools: McpToolDoc[];
  cities: string[];
  allergensList: string[];
  evalRuns: EvalRunSummary[];
  runningEval: boolean;
  onRunEval: () => void;
}

export function EvalAndMcpView({
  mcpTools,
  cities,
  allergensList,
  evalRuns,
  runningEval,
  onRunEval,
}: EvalAndMcpViewProps) {
  const [tokenDiet, setTokenDiet] = useState('veg');
  const [tokenCity, setTokenCity] = useState('Hyderabad');
  const [tokenBudget, setTokenBudget] = useState('500');
  const [tokenAllergens, setTokenAllergens] = useState<string[]>([]);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [tokenErr, setTokenErr] = useState<string | null>(null);

  const latest = evalRuns[0] || null;
  const mcpUrl = `${window.location.origin}/mcp`;

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleMintToken = async () => {
    setTokenErr(null);
    try {
      const res = await api.createEvalToken({
        diet: tokenDiet,
        city: tokenCity,
        budget: Number(tokenBudget) || 500,
        allergens: tokenAllergens,
      });
      setGeneratedToken(res.token);
    } catch (e) {
      setTokenErr(e instanceof Error ? e.message : 'Failed to create token');
    }
  };

  const curlSnippet = `curl -X POST ${mcpUrl} \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -H "Authorization: Bearer ${generatedToken || '<YOUR_BEARER_TOKEN>'}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-stone-900">Remote MCP Server & Automated Evaluation</h1>
          <p className="text-sm text-stone-600 mt-1">
            Streamable HTTP endpoint at <span className="font-mono text-stone-900">/mcp</span> with bearer-token isolation and reproducible end-to-end tests
          </p>
        </div>
        <button
          onClick={onRunEval}
          disabled={runningEval}
          className="h-10 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="h-4 w-4" />
          {runningEval ? 'Running Suite…' : 'Run 33-Case Eval Suite'}
        </button>
      </div>

      {/* Evaluation Metrics & Results */}
      <section className="space-y-5">
        {latest ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white rounded-xl border border-stone-200/80 p-4">
                <p className="text-xs text-stone-500">Task Success Rate</p>
                <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                  {latest.task_success_rate}%
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5 tabular-nums">
                  {latest.passed_cases}/{latest.total_cases} passed
                </p>
              </div>
              <div className="bg-white rounded-xl border border-stone-200/80 p-4">
                <p className="text-xs text-stone-500">Constraint Violations</p>
                <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                  {latest.total_constraint_violations}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Diet / allergen / confirm</p>
              </div>
              <div className="bg-white rounded-xl border border-stone-200/80 p-4">
                <p className="text-xs text-stone-500">Avg Tool Calls</p>
                <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                  {latest.avg_tool_calls}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Per eval case</p>
              </div>
              <div className="bg-white rounded-xl border border-stone-200/80 p-4">
                <p className="text-xs text-stone-500">Avg Latency</p>
                <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                  {latest.avg_latency_ms}ms
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">SQLite + MCP dispatch</p>
              </div>
              <div className="bg-white rounded-xl border border-stone-200/80 p-4">
                <p className="text-xs text-stone-500">Estimated AI Cost</p>
                <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                  ${latest.estimated_total_cost_usd.toFixed(2)}
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">Deterministic MCP E2E</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-stone-200/80 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-stone-200/80 flex items-center justify-between text-xs text-stone-600">
                <span className="font-semibold text-stone-900">Run {latest.run_id}</span>
                <span>{new Date(latest.created_at).toLocaleString()}</span>
              </div>
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 text-stone-500 border-b border-stone-200/80 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">ID</th>
                      <th className="py-2.5 px-4 font-semibold">Category</th>
                      <th className="py-2.5 px-4 font-semibold">Prompt / Trap</th>
                      <th className="py-2.5 px-4 font-semibold">Tools</th>
                      <th className="py-2.5 px-4 font-semibold">Latency</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {latest.results.map((r) => (
                      <tr key={r.id} className="hover:bg-stone-50/70">
                        <td className="py-2.5 px-4 font-mono font-semibold text-stone-900 whitespace-nowrap">{r.id}</td>
                        <td className="py-2.5 px-4 text-stone-600 whitespace-nowrap">{r.category}</td>
                        <td className="py-2.5 px-4">
                          <p className="text-stone-900 font-medium">{r.prompt}</p>
                          <p className="text-stone-500 mt-0.5">{r.details}</p>
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-stone-700">{r.tool_calls}</td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-stone-700 whitespace-nowrap">{r.latency_ms}ms</td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {r.passed ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Pass
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                              <XCircle className="h-3.5 w-3.5" /> Fail
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="bg-white rounded-2xl border border-stone-200/80 p-10 text-center space-y-2">
            <ShieldCheck className="h-9 w-9 text-stone-300 mx-auto" />
            <p className="text-sm font-semibold text-stone-900">No evaluation runs saved yet</p>
            <p className="text-xs text-stone-500">
              Click "Run 33-Case Eval Suite" to execute 25 official intents from intents.json plus 8 security, confirmation, prompt-injection, and lifecycle traps.
            </p>
          </div>
        )}
      </section>

      {/* Eval Token Generator & Remote MCP Connection */}
      <section className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200/80 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-orange-600" />
            <h2 className="text-base font-bold text-stone-900">Generate Test Token</h2>
          </div>
          <p className="text-xs text-stone-600">
            Calls <span className="font-mono">POST /api/eval/token</span> to create a fresh isolated user and return a bearer token valid on both REST and <span className="font-mono">/mcp</span>.
          </p>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">Diet</label>
              <select
                value={tokenDiet}
                onChange={(e) => setTokenDiet(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-stone-200 text-xs bg-white"
              >
                <option value="veg">veg</option>
                <option value="jain">jain</option>
                <option value="eggetarian">eggetarian</option>
                <option value="nonveg">nonveg</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">City</label>
              <select
                value={tokenCity}
                onChange={(e) => setTokenCity(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-stone-200 text-xs bg-white"
              >
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-600 mb-1">Budget (₹)</label>
              <input
                type="number"
                value={tokenBudget}
                onChange={(e) => setTokenBudget(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-stone-200 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {allergensList.map((a) => {
              const active = tokenAllergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() =>
                    setTokenAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))
                  }
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    active ? 'bg-rose-600 border-rose-600 text-white' : 'bg-stone-50 border-stone-200 text-stone-600'
                  }`}
                >
                  {a}
                </button>
              );
            })}
          </div>

          <button
            onClick={handleMintToken}
            className="w-full h-10 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold cursor-pointer"
          >
            Mint Fresh Bearer Token
          </button>

          {tokenErr && <p className="text-xs text-rose-700">{tokenErr}</p>}

          {generatedToken && (
            <div className="rounded-lg bg-stone-50 border border-stone-200 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-stone-500">
                <span>Generated Token (copy now)</span>
                <button
                  onClick={() => copyText('tok', generatedToken)}
                  className="inline-flex items-center gap-1 text-orange-600 font-semibold cursor-pointer"
                >
                  {copiedKey === 'tok' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'tok' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="font-mono text-xs text-stone-900 break-all">{generatedToken}</p>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-orange-600" />
              <h2 className="text-base font-bold text-stone-900">Connect External MCP Clients</h2>
            </div>
            <button
              onClick={() => copyText('curl', curlSnippet)}
              className="text-xs font-semibold text-orange-600 hover:text-orange-700 inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'curl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'curl' ? 'Copied' : 'Copy cURL'}
            </button>
          </div>
          <pre className="rounded-xl bg-stone-950 text-stone-100 p-4 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {curlSnippet}
          </pre>

          <div className="pt-2 space-y-2">
            <h3 className="text-xs font-semibold text-stone-500">8 Exposed MCP Tools (Streamable HTTP)</h3>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {mcpTools.map((t) => (
                <div key={t.name} className="rounded-lg border border-stone-200/80 p-3 bg-stone-50/60">
                  <p className="font-mono text-xs font-semibold text-stone-900">{t.name}</p>
                  <p className="text-[11px] text-stone-600 mt-1 line-clamp-2">{t.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
