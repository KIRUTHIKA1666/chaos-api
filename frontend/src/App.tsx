import React, { useState, useMemo } from 'react';
import {
  Zap,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Check,
  Play,
  Loader2,
  AlertTriangle,
  Activity,
  FileCode2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

interface TestResult {
  test_name: string;
  category: string;
  endpoint: string;
  method: string;
  status_code: number;
  latency_ms: number;
  verdict: 'CRASH_500' | 'RESILIENT_4XX' | 'UNVALIDATED_2XX' | 'TIMEOUT' | 'CONNECTION_ERROR';
  passed: boolean;
  payload: string | null;
  response_preview: string;
  curl: string;
}

export default function App() {
  const [targetUrl, setTargetUrl] = useState('http://localhost:8001');
  const [openapiJson, setOpenapiJson] = useState('');
  const [maxCases, setMaxCases] = useState(20);
  const [concurrency, setConcurrency] = useState(5);

  const [isRunning, setIsRunning] = useState(false);
  const [totalExpected, setTotalExpected] = useState(0);
  const [results, setResults] = useState<TestResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'ALL' | 'FAILS'>('ALL');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const handleRunChaos = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsRunning(true);
    setResults([]);
    setTotalExpected(0);
    setErrorMsg(null);

    try {
      const response = await fetch('http://localhost:8000/api/run-chaos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_base_url: targetUrl,
          openapi_json: openapiJson.trim() || null,
          max_cases: maxCases,
          concurrency: concurrency,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || `Server responded with ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) throw new Error('ReadableStream not supported in this browser.');

      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const event of events) {
          if (event.startsWith('data: ')) {
            const payload = JSON.parse(event.slice(6));
            if (payload.type === 'start') {
              setTotalExpected(payload.total);
            } else if (payload.type === 'result') {
              setResults((prev) => [...prev, payload.data]);
            } else if (payload.type === 'complete') {
              setIsRunning(false);
            }
          }
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to connect to ChaosAPI backend.');
    } finally {
      setIsRunning(false);
    }
  };

  const stats = useMemo(() => {
    const total = results.length;
    const passed = results.filter((r) => r.passed).length;
    const crashes = results.filter((r) => r.verdict === 'CRASH_500').length;
    const unvalidated = results.filter((r) => r.verdict === 'UNVALIDATED_2XX').length;
    const avgLatency =
      total > 0
        ? Math.round(results.reduce((acc, r) => acc + r.latency_ms, 0) / total)
        : 0;
    const score = total > 0 ? Math.round((passed / total) * 100) : 100;

    return { total, passed, crashes, unvalidated, avgLatency, score };
  }, [results]);

  const chartData = [
    { name: 'Resilient (4xx)', count: stats.passed, color: '#10b981' },
    { name: '500 Crashes', count: stats.crashes, color: '#ef4444' },
    { name: 'Unvalidated (2xx)', count: stats.unvalidated, color: '#f59e0b' },
  ];

  const displayedResults =
    filterMode === 'FAILS' ? results.filter((r) => !r.passed) : results;

  const copyCurl = (curl: string, idx: number) => {
    navigator.clipboard.writeText(curl);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">ChaosAPI</h1>
              <p className="text-sm text-zinc-400">
                AI-Powered API Contract & Edge-Case Resilience Stress Tester
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs bg-zinc-900 border border-zinc-800 px-3 py-1.5 rounded-full text-zinc-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Localhost Guardrail Active
          </div>
        </header>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Configuration Panel */}
          <form
            onSubmit={handleRunChaos}
            className="lg:col-span-4 bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4 h-fit"
          >
            <h2 className="font-semibold text-zinc-200 flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-rose-400" />
              Target Configuration
            </h2>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Target Base URL (Localhost Only)
              </label>
              <input
                type="text"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="http://localhost:8001"
                required
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  AI Payloads ({maxCases})
                </label>
                <input
                  type="number"
                  min={5}
                  max={50}
                  value={maxCases}
                  onChange={(e) => setMaxCases(Number(e.target.value))}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Concurrency ({concurrency})
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={concurrency}
                  onChange={(e) => setConcurrency(Number(e.target.value))}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                OpenAPI / Swagger JSON{' '}
                <span className="text-zinc-500">(Optional — auto-fetches /openapi.json)</span>
              </label>
              <textarea
                rows={7}
                value={openapiJson}
                onChange={(e) => setOpenapiJson(e.target.value)}
                placeholder="Leave blank to auto-fetch from target/openapi.json, or paste OpenAPI 3.x JSON here..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs font-mono focus:outline-none focus:border-rose-500"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isRunning}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 font-medium text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {totalExpected > 0
                    ? `Stress Testing (${results.length}/${totalExpected})...`
                    : 'Gemini Generating Edge Cases...'}
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  Launch Chaos Stress Test
                </>
              )}
            </button>
          </form>

          {/* Right Live Report Panel */}
          <div className="lg:col-span-8 space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Resilience Score</p>
                <p
                  className={`text-2xl font-bold mt-1 ${
                    stats.score >= 80
                      ? 'text-emerald-400'
                      : stats.score >= 50
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {results.length > 0 ? `${stats.score}%` : '--'}
                </p>
              </div>
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">500 Server Crashes</p>
                <p className="text-2xl font-bold mt-1 text-rose-400">{stats.crashes}</p>
              </div>
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Clean 4xx Rejections</p>
                <p className="text-2xl font-bold mt-1 text-emerald-400">{stats.passed}</p>
              </div>
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Avg Latency</p>
                <p className="text-2xl font-bold mt-1 text-sky-400">{stats.avgLatency} ms</p>
              </div>
            </div>

            {/* Chart Card */}
            {results.length > 0 && (
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5">
                <h3 className="text-sm font-semibold text-zinc-300 mb-4 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-rose-400" />
                  HTTP Response Distribution
                </h3>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} layout="vertical" margin={{ left: 20 }}>
                      <XAxis type="number" stroke="#71717a" fontSize={12} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        stroke="#a1a1aa"
                        fontSize={12}
                        width={120}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#18181b',
                          borderColor: '#27272a',
                          borderRadius: '8px',
                        }}
                      />
                      <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                        {chartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Live Results Feed */}
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-300">
                  Live Chaos Execution Log ({displayedResults.length})
                </h3>
                <div className="flex gap-2">
                  <button
                    onClick={() => setFilterMode('ALL')}
                    className={`px-3 py-1 rounded-lg text-xs cursor-pointer ${
                      filterMode === 'ALL'
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    All ({results.length})
                  </button>
                  <button
                    onClick={() => setFilterMode('FAILS')}
                    className={`px-3 py-1 rounded-lg text-xs cursor-pointer ${
                      filterMode === 'FAILS'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Failures Only ({results.filter((r) => !r.passed).length})
                  </button>
                </div>
              </div>

              {displayedResults.length === 0 ? (
                <div className="text-center py-12 text-zinc-500 text-sm">
                  {isRunning
                    ? 'Waiting for mutated payloads to hit target...'
                    : 'Click "Launch Chaos Stress Test" to analyze your API contract.'} 
                </div>
              ) : (
                <div className="space-y-3 max-h-135 overflow-y-auto pr-1">
                  {displayedResults.map((item, idx) => (
                    <div
                      key={idx}
                      className={`p-4 rounded-xl border ${
                        item.passed
                          ? 'bg-zinc-950/60 border-zinc-800/80'
                          : 'bg-rose-950/20 border-rose-500/30'
                      } space-y-2.5`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {item.passed ? (
                            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                          )}
                          <span className="font-medium text-sm text-zinc-100">
                            {item.test_name}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            {item.category}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-zinc-400">{item.latency_ms}ms</span>
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              item.status_code >= 500
                                ? 'bg-rose-500/20 text-rose-300'
                                : item.passed
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            HTTP {item.status_code}
                          </span>
                        </div>
                      </div>

                      <div className="text-xs font-mono text-zinc-400">
                        <span className="text-rose-400 font-semibold">{item.method}</span>{' '}
                        {item.endpoint}
                      </div>

                      {item.payload && (
                        <pre className="text-xs bg-zinc-950 border border-zinc-800/80 rounded-lg p-2.5 overflow-x-auto text-zinc-300">
                          {item.payload}
                        </pre>
                      )}

                      {!item.passed && (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <p className="text-xs text-rose-300/90 truncate">
                            Response: {item.response_preview}
                          </p>
                          <button
                            onClick={() => copyCurl(item.curl, idx)}
                            className="shrink-0 flex items-center gap-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
                          >
                            {copiedIdx === idx ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Terminal className="w-3.5 h-3.5" />
                                Copy cURL
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
               </div>
          </div>
        </div>
      </div>
    </div>
    );
}