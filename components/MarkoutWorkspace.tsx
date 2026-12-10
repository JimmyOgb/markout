'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  HORIZON_OPTIONS,
  RANGE_OPTIONS,
  TOKEN_PRESETS,
} from '@/lib/constants';
import {
  buildPayoffCurve,
  type AnalyzedPool,
  type PayoffPoint,
  type VolatilityMetrics,
} from '@/lib/lp-math';
import { PoolComparisonTable } from '@/components/PoolComparisonTable';
import { RiskCharts } from '@/components/RiskCharts';
import {
  ExecutionDesk,
  type LiveExecutionMetrics,
} from '@/components/ExecutionDesk';
import {
  DecisionLog,
  type DecisionAction,
  type DecisionLogEntry,
} from '@/components/DecisionLog';
import { LiveTickerStrip } from '@/components/LiveTickerStrip';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import { TopNav } from '@/components/TopNav';
import type { TickerItem } from '@/lib/coingecko';
import { SOL_MINT } from '@/lib/constants';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface RwaReferenceResponse {
  mint: string;
  symbol: string;
  name: string;
  rwaId: string;
  assetType: string;
  onchainPriceUsd: number;
  onchainReserveUsd: number;
  onchainChange24hPct: number;
  rwaRefPriceUsd: number;
  rwaMarketCapUsd: number;
  rwaVolume24hUsd: number;
  spreadBps: number;
  fallbackUsed: boolean;
  lastUpdated: string;
}

interface AnalyzeResponse {
  tokenAddress: string;
  depositUsd: number;
  horizonDays: number;
  rangePct: number;
  referencePriceUsd?: number;
  topPoolAddress: string;
  activeTraderAddress: string | null;
  volatility: VolatilityMetrics;
  liquidityEvents: { events: unknown[]; supported: boolean; note?: string };
  pools: AnalyzedPool[];
  samePairVenues?: AnalyzedPool[];
  payoffCurve: PayoffPoint[];
  attribution: string;
  timestamp: string;
  error?: string;
}

interface SamplePreset {
  id: string;
  label: string;
  badge: string;
  mint: string;
  depositUsd: number;
  horizonDays: number;
  rangePct: number;
}

const SAMPLE_ANALYSES: SamplePreset[] = [
  {
    id: 'jup-benchmark',
    label: 'JUP · $5K · 14d · ±15%',
    badge: 'CRYPTO',
    mint: TOKEN_PRESETS[0].mint,
    depositUsd: 5000,
    horizonDays: 14,
    rangePct: 15,
  },
  {
    id: 'sol-benchmark',
    label: 'SOL · $10K · 14d · ±15%',
    badge: 'SOLANA',
    mint: SOL_MINT,
    depositUsd: 10000,
    horizonDays: 14,
    rangePct: 15,
  },
  {
    id: 'nvdax-xstock',
    label: 'NVDAx · $25K · 30d · ±15%',
    badge: 'RWA STOCK',
    mint: TOKEN_PRESETS[2].mint,
    depositUsd: 25000,
    horizonDays: 30,
    rangePct: 15,
  },
];

const ADVERSARIAL_STRESS: SamplePreset = {
  id: 'toxic-flow-stress',
  label: 'Try to Break It: BONK $250K · ±5%',
  badge: 'ADVERSARIAL',
  mint: TOKEN_PRESETS[1].mint,
  depositUsd: 250000,
  horizonDays: 30,
  rangePct: 5,
};

export function MarkoutWorkspace() {
  const [tokenAddress, setTokenAddress] = useState(TOKEN_PRESETS[0].mint);
  const [customMint, setCustomMint] = useState('');
  const [depositUsd, setDepositUsd] = useState(5000);
  const [horizonDays, setHorizonDays] = useState<number>(14);
  const [rangePct, setRangePct] = useState<number>(15);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('jup-benchmark');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const [selectedPoolAddress, setSelectedPoolAddress] = useState<string | null>(null);
  const [tickerItems, setTickerItems] = useState<TickerItem[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);
  const [rwaRefState, setRwaRefState] = useState<RwaReferenceResponse | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<LiveExecutionMetrics>({
    avgMarkoutBps: null,
    hiddenSlippageUsd: null,
    tradeCount: null,
    jupiterImpactPct: null,
    jupiterSlippageBps: null,
    jupiterRoute: null,
  });
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [decisionLog, setDecisionLog] = useState<DecisionLogEntry[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('markout_decision_log_v1');
      return raw ? (JSON.parse(raw) as DecisionLogEntry[]) : [];
    } catch {
      return [];
    }
  });

  const activePreset = useMemo(
    () => TOKEN_PRESETS.find((t) => t.mint === tokenAddress) ?? null,
    [tokenAddress]
  );

  const tokenSymbol =
    activePreset?.symbol ??
    (tokenAddress === SOL_MINT ? 'SOL' : `${tokenAddress.slice(0, 4)}…`);

  const applyScenario = useCallback((preset: SamplePreset) => {
    setTokenAddress(preset.mint);
    setDepositUsd(preset.depositUsd);
    setHorizonDays(preset.horizonDays);
    setRangePct(preset.rangePct);
    setActiveScenarioId(preset.id);
  }, []);

  const fetchAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        tokenAddress,
        depositUsd: String(depositUsd),
        horizonDays: String(horizonDays),
        rangePct: String(rangePct),
      });
      const res = await fetch(`/api/lp/analyze?${params.toString()}`);
      const json = (await res.json()) as AnalyzeResponse;
      if (!res.ok) {
        throw new Error(json.error || 'Failed to analyze LP risk');
      }
      setData(json);
      setSelectedPoolAddress((prev) =>
        json.pools.some((p) => p.poolAddress === prev)
          ? prev
          : json.pools[0]?.poolAddress ?? null
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analysis error');
    } finally {
      setLoading(false);
    }
  }, [tokenAddress, depositUsd, horizonDays, rangePct]);

  const fetchTicker = useCallback(async () => {
    try {
      const res = await fetch('/api/market/ticker');
      if (!res.ok) return;
      const json = (await res.json()) as { items?: TickerItem[] };
      if (json.items) setTickerItems(json.items);
    } catch {
      // ignore transient ticker error
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchAnalysis();
      void fetchTicker();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchAnalysis, fetchTicker]);

  // Fetch CoinGecko RWA reference data when an xStock preset is active
  useEffect(() => {
    if (activePreset?.category !== 'XSTOCK') {
      return;
    }
    let cancelled = false;
    async function loadRwa() {
      try {
        const params = new URLSearchParams({
          mint: activePreset!.mint,
          ...(activePreset!.rwaId ? { rwaId: activePreset!.rwaId } : {}),
        });
        const res = await fetch(`/api/rwa/reference?${params.toString()}`);
        if (!res.ok) return;
        const json = (await res.json()) as RwaReferenceResponse;
        if (!cancelled) setRwaRefState(json);
      } catch {
        // ignore transient RWA error
      }
    }
    loadRwa();
    return () => {
      cancelled = true;
    };
  }, [activePreset, refreshTick]);

  const rwaRef = activePreset?.category === 'XSTOCK' ? rwaRefState : null;

  // Persist decision log to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem('markout_decision_log_v1', JSON.stringify(decisionLog));
    } catch {
      // ignore storage quota errors
    }
  }, [decisionLog]);

  // Silent 45s background auto-polling (pauses when tab is hidden)
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      fetchAnalysis();
      fetchTicker();
      setRefreshTick((t) => t + 1);
    }, 45_000);
    return () => clearInterval(id);
  }, [fetchAnalysis, fetchTicker]);

  const selectedPool = useMemo(() => {
    if (!data?.pools?.length) return null;
    return (
      data.pools.find((p) => p.poolAddress === selectedPoolAddress) ?? data.pools[0]
    );
  }, [data, selectedPoolAddress]);

  const activePayoffCurve = useMemo(() => {
    if (!selectedPool) return data?.payoffCurve ?? [];
    return buildPayoffCurve(depositUsd, selectedPool.grossFeeUsd, rangePct);
  }, [selectedPool, depositUsd, rangePct, data?.payoffCurve]);

  const executionVerdict = useMemo(() => {
    if (!selectedPool || !data) return null;

    const jupiterImpactBps = Math.abs(liveMetrics.jupiterImpactPct ?? 0) * 100;
    const auditMarkoutBps = liveMetrics.avgMarkoutBps ?? 0;
    const tradeSlippageUsd = (depositUsd * jupiterImpactBps) / 10_000;
    const lpCarryDragUsd = selectedPool.netPnlUsd < 0 ? Math.abs(selectedPool.netPnlUsd) : 0;
    const estimatedDragUsd = tradeSlippageUsd + lpCarryDragUsd;

    const refPriceUsd =
      rwaRef?.rwaRefPriceUsd && activePreset?.category === 'XSTOCK'
        ? rwaRef.onchainPriceUsd || data.referencePriceUsd || selectedPool.baseTokenPriceUsd
        : data.referencePriceUsd ||
          tickerItems.find((t) => t.mint === tokenAddress)?.priceUsd ||
          selectedPool.baseTokenPriceUsd;

    const isAdverse =
      selectedPool.outOfRangeWarning ||
      selectedPool.netPnlUsd < 0 ||
      selectedPool.positionShareOfPoolPct > 10 ||
      data.volatility.swingPct > rangePct * 2 ||
      jupiterImpactBps > 100 ||
      auditMarkoutBps > 100;

    const isElevated =
      !isAdverse &&
      (jupiterImpactBps > 25 ||
        auditMarkoutBps > 30 ||
        selectedPool.positionShareOfPoolPct > 3);

    const status: 'FAVORABLE' | 'ELEVATED' | 'ADVERSE' = isAdverse
      ? 'ADVERSE'
      : isElevated
        ? 'ELEVATED'
        : 'FAVORABLE';

    const label =
      status === 'ADVERSE'
        ? 'ADVERSE SELECTION — DO NOT ROUTE'
        : status === 'ELEVATED'
          ? 'ELEVATED SLIPPAGE'
          : 'FAVORABLE EXECUTION';

    const action: DecisionAction =
      status === 'ADVERSE' ? 'SKIP' : status === 'ELEVATED' ? 'SIZE DOWN' : 'ROUTE';

    const headline =
      status === 'ADVERSE'
        ? `Routing $${depositUsd.toLocaleString()} into ${tokenSymbol} (${selectedPool.dex}) incurs ~$${estimatedDragUsd.toFixed(2)} modeled drag (${jupiterImpactBps.toFixed(1)} bps Jupiter impact${selectedPool.netPnlUsd < 0 ? ` + $${lpCarryDragUsd.toFixed(2)} negative ${horizonDays}d LP carry` : ''}; 30d swing ${data.volatility.swingPct.toFixed(1)}% vs ±${rangePct}% range).`
        : status === 'ELEVATED'
          ? `Routing $${depositUsd.toLocaleString()} into ${tokenSymbol} (${selectedPool.dex}) shows $${tradeSlippageUsd.toFixed(2)} est. quote drag (${jupiterImpactBps.toFixed(1)} bps Jupiter impact · ${auditMarkoutBps.toFixed(1)} bps recent flow markout). Consider splitting size.`
          : `Routing $${depositUsd.toLocaleString()} into ${tokenSymbol} (${selectedPool.dex}) shows $${tradeSlippageUsd.toFixed(2)} est. quote drag (${jupiterImpactBps.toFixed(1)} bps impact) and +$${selectedPool.netPnlUsd.toFixed(2)} projected ${horizonDays}d LP carry.`;

    return {
      status,
      label,
      action,
      headline,
      jupiterImpactBps,
      auditMarkoutBps,
      estimatedDragUsd,
      refPriceUsd,
      slippageToleranceBps: liveMetrics.jupiterSlippageBps ?? 50,
    };
  }, [
    selectedPool,
    data,
    liveMetrics,
    depositUsd,
    tokenSymbol,
    horizonDays,
    rangePct,
    rwaRef,
    activePreset,
    tickerItems,
    tokenAddress,
  ]);

  const samePairVenues = useMemo(() => {
    if (data?.samePairVenues?.length) return data.samePairVenues;
    if (!data?.pools?.length) return [];
    const targets = ['raydium', 'orca', 'meteora'];
    return targets
      .map((d) => data.pools.find((p) => p.dex.toLowerCase().includes(d)))
      .filter((p): p is AnalyzedPool => Boolean(p));
  }, [data]);

  function handleCopyReceipt() {
    if (!executionVerdict || !selectedPool || !data) return;
    const priceFmt =
      executionVerdict.refPriceUsd > 0 && executionVerdict.refPriceUsd < 0.01
        ? `$${executionVerdict.refPriceUsd.toExponential(3)}`
        : `$${executionVerdict.refPriceUsd.toFixed(4)}`;
    const lines = [
      'MARKOUT EXECUTION RECEIPT',
      `Asset: ${tokenSymbol} (${tokenAddress})`,
      `Size: $${depositUsd.toLocaleString()}`,
      `CoinGecko Ref Price: ${priceFmt}`,
      `Jupiter Impact: ${executionVerdict.jupiterImpactBps.toFixed(1)} bps`,
      `Est. USD Drag: $${executionVerdict.estimatedDragUsd.toFixed(2)}`,
      `Verdict: ${executionVerdict.label}`,
      `Assumptions: ${selectedPool.feeTierLabel} pool fee · ±${rangePct}% range · ${executionVerdict.slippageToleranceBps} bps quote tolerance · ${data.timestamp}`,
      `Live URL: https://markout-gamma.vercel.app/app`,
      'Attribution: Data by CoinGecko API',
    ].join('\n');
    navigator.clipboard.writeText(lines);
    setCopiedReceipt(true);
    setTimeout(() => setCopiedReceipt(false), 2000);
  }

  function handleLogDecision() {
    if (!executionVerdict || !selectedPool) return;
    const entry: DecisionLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      asset: tokenSymbol,
      mint: tokenAddress,
      sizeUsd: depositUsd,
      refPriceUsd: executionVerdict.refPriceUsd,
      jupiterImpactBps: Number(executionVerdict.jupiterImpactBps.toFixed(2)),
      estimatedDragUsd: Number(executionVerdict.estimatedDragUsd.toFixed(2)),
      verdict: executionVerdict.action,
      venue: selectedPool.dex,
    };
    setDecisionLog((prev) => [entry, ...prev].slice(0, 50));
  }

  function handleCustomMintSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = customMint.trim();
    if (trimmed) {
      setTokenAddress(trimmed);
      setActiveScenarioId('custom');
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0D0F12] text-[#F3F4F6]">
      <TopNav showWallet />

      <LiveTickerStrip
        items={tickerItems}
        activeMint={tokenAddress}
        onSelectMint={(mint) => {
          setTokenAddress(mint);
          setActiveScenarioId('custom');
        }}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 p-4">
        {/* Judge One-Click Sample & Adversarial Stress Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#222730] bg-[#13161B] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#9CA3AF] mr-1">
              <Sparkles className="h-3.5 w-3.5 text-[#14B8A6]" />
              Quick Presets:
            </span>
            {SAMPLE_ANALYSES.map((preset) => {
              const active = activeScenarioId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyScenario(preset)}
                  className={`inline-flex items-center gap-2 rounded border px-3 py-1.5 font-mono text-xs transition-colors tabular-nums ${
                    active
                      ? 'border-[#14B8A6] bg-[#14B8A6]/15 text-[#14B8A6] font-semibold'
                      : 'border-[#222730] bg-[#0D0F12] text-[#F3F4F6] hover:border-[#14B8A6]/50'
                  }`}
                >
                  <span className="rounded bg-[#14B8A6]/15 px-1.5 py-0.5 text-[9px] text-[#14B8A6]">
                    {preset.badge}
                  </span>
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => applyScenario(ADVERSARIAL_STRESS)}
            className={`inline-flex items-center gap-2 rounded border px-3 py-1.5 font-mono text-xs font-semibold transition-colors tabular-nums ${
              activeScenarioId === ADVERSARIAL_STRESS.id
                ? 'border-[#F43F5E] bg-[#F43F5E]/20 text-[#F43F5E]'
                : 'border-[#F43F5E]/50 bg-[#F43F5E]/10 text-[#F43F5E] hover:bg-[#F43F5E]/20'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span>{ADVERSARIAL_STRESS.label}</span>
          </button>
        </section>

        {/* Top Control Strip */}
        <section className="rounded-lg border border-[#222730] bg-[#13161B] p-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Asset Selector: Crypto + xStocks */}
            <div className="space-y-2 lg:col-span-5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                <span>Asset Universe (Crypto &amp; xStocks)</span>
                <span className="text-[#14B8A6]">Solana Mainnet</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TOKEN_PRESETS.map((preset) => {
                  const active = tokenAddress === preset.mint;
                  return (
                    <button
                      key={preset.mint}
                      type="button"
                      onClick={() => {
                        setTokenAddress(preset.mint);
                        setActiveScenarioId('custom');
                      }}
                      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                        active
                          ? 'border-[#14B8A6] bg-[#14B8A6]/15 text-[#14B8A6] font-semibold'
                          : 'border-[#222730] bg-[#0D0F12] text-[#F3F4F6] hover:border-[#374151]'
                      }`}
                    >
                      <span>{preset.symbol}</span>
                      <span
                        className={`rounded px-1 py-0.2 text-[9px] ${
                          preset.category === 'XSTOCK'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-[#14B8A6]/15 text-[#14B8A6]'
                        }`}
                      >
                        {preset.category}
                      </span>
                    </button>
                  );
                })}
              </div>
              <form onSubmit={handleCustomMintSubmit} className="flex gap-1.5">
                <input
                  type="text"
                  value={customMint}
                  onChange={(e) => setCustomMint(e.target.value)}
                  placeholder="Or paste any Solana SPL mint address..."
                  className="flex-1 rounded border border-[#222730] bg-[#0D0F12] px-2.5 py-1.5 font-mono text-[11px] text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#14B8A6] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded border border-[#222730] bg-[#181C23] px-2.5 py-1.5 font-mono text-[11px] text-[#F3F4F6] hover:border-[#14B8A6]/50"
                >
                  Load Mint
                </button>
              </form>
            </div>

            {/* Deposit Size */}
            <div className="space-y-2 lg:col-span-3">
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                Position Size (USD)
              </label>
              <input
                type="number"
                min={10}
                step={100}
                value={depositUsd}
                onChange={(e) => {
                  setDepositUsd(Math.max(10, Number(e.target.value) || 10));
                  setActiveScenarioId('custom');
                }}
                className="w-full rounded border border-[#222730] bg-[#0D0F12] px-3 py-1.5 font-mono text-sm font-semibold text-[#F3F4F6] tabular-nums focus:border-[#14B8A6] focus:outline-none"
              />
              <div className="flex gap-1.5">
                {[1000, 5000, 25000, 100000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setDepositUsd(amt);
                      setActiveScenarioId('custom');
                    }}
                    className={`flex-1 rounded border py-1 font-mono text-[10px] tabular-nums ${
                      depositUsd === amt
                        ? 'border-[#14B8A6]/60 bg-[#14B8A6]/15 text-[#14B8A6]'
                        : 'border-[#222730] bg-[#0D0F12] text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    ${amt >= 1000 ? `${amt / 1000}K` : amt}
                  </button>
                ))}
              </div>
            </div>

            {/* Horizon & Range */}
            <div className="grid grid-cols-2 gap-3 lg:col-span-4">
              <div className="space-y-2">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                  Holding Horizon
                </span>
                <div className="flex flex-col gap-1">
                  {HORIZON_OPTIONS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => {
                        setHorizonDays(h);
                        setActiveScenarioId('custom');
                      }}
                      className={`rounded border px-2.5 py-1 font-mono text-xs text-left tabular-nums ${
                        horizonDays === h
                          ? 'border-[#14B8A6] bg-[#14B8A6]/15 text-[#14B8A6] font-semibold'
                          : 'border-[#222730] bg-[#0D0F12] text-[#9CA3AF] hover:text-[#F3F4F6]'
                      }`}
                    >
                      {h} Days
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                  LP Range Width
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {RANGE_OPTIONS.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => {
                        setRangePct(r.value);
                        setActiveScenarioId('custom');
                      }}
                      className={`rounded border px-2 py-1.5 font-mono text-[11px] tabular-nums ${
                        rangePct === r.value
                          ? 'border-[#14B8A6] bg-[#14B8A6]/15 text-[#14B8A6] font-semibold'
                          : 'border-[#222730] bg-[#0D0F12] text-[#9CA3AF] hover:text-[#F3F4F6]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={fetchAnalysis}
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#222730] bg-[#181C23] py-1 font-mono text-[10px] text-[#F3F4F6] hover:border-[#14B8A6]/50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                  Refresh Live Data
                </button>
              </div>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 p-4 font-mono text-xs text-[#F43F5E]">
            {error}
          </div>
        )}

        {/* KPI Summary Strip */}
        {data && selectedPool && (
          <>
            {/* Execution Verdict Banner + Visible Assumptions + Copyable Receipt */}
            {executionVerdict && (
              <section
                className={`rounded-lg border px-4 py-3.5 font-mono text-xs ${
                  executionVerdict.status === 'ADVERSE'
                    ? 'border-[#F43F5E]/60 bg-[#F43F5E]/10'
                    : executionVerdict.status === 'ELEVATED'
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-[#14B8A6]/60 bg-[#14B8A6]/10'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 max-w-4xl">
                    {executionVerdict.status === 'ADVERSE' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F43F5E]" />
                    ) : executionVerdict.status === 'ELEVATED' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#14B8A6]" />
                    )}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                            executionVerdict.status === 'ADVERSE'
                              ? 'bg-[#F43F5E]/20 text-[#F43F5E]'
                              : executionVerdict.status === 'ELEVATED'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-[#14B8A6]/20 text-[#14B8A6]'
                          }`}
                        >
                          {executionVerdict.label}
                        </span>
                        <span className="text-[10px] text-[#9CA3AF]">
                          {tokenSymbol} · ${depositUsd.toLocaleString()} · {selectedPool.dex}
                        </span>
                      </div>

                      <p className="text-[#F3F4F6] leading-relaxed tabular-nums">
                        {executionVerdict.headline}
                      </p>

                      {/* Explicit Fee & Slippage Assumptions */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[10px] text-[#9CA3AF] tabular-nums">
                        <span>
                          Pool Fee:{' '}
                          <strong className="text-[#F3F4F6]">
                            {selectedPool.feeTierLabel}
                          </strong>{' '}
                          ({selectedPool.feeInferred ? 'inferred' : 'pool'})
                        </span>
                        <span>
                          Range Width:{' '}
                          <strong className="text-[#F3F4F6]">
                            {rangePct >= 100 ? 'Full Range' : `±${rangePct}%`}
                          </strong>
                        </span>
                        <span>
                          Quote Slippage Tolerance:{' '}
                          <strong className="text-[#F3F4F6]">
                            {(executionVerdict.slippageToleranceBps / 100).toFixed(2)}% (
                            {executionVerdict.slippageToleranceBps} bps)
                          </strong>
                        </span>
                        <span>
                          Ref Feed:{' '}
                          <strong className="text-[#F3F4F6]">
                            {new Date(data.timestamp).toLocaleTimeString()}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyReceipt}
                      className="inline-flex items-center gap-1.5 rounded border border-[#222730] bg-[#0D0F12] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#F3F4F6] hover:border-[#14B8A6]/60"
                    >
                      {copiedReceipt ? (
                        <Check className="h-3.5 w-3.5 text-[#14B8A6]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-[#14B8A6]" />
                      )}
                      {copiedReceipt ? 'Copied Receipt' : 'Copy Execution Receipt'}
                    </button>

                    <button
                      type="button"
                      onClick={handleLogDecision}
                      className="inline-flex items-center gap-1.5 rounded border border-[#14B8A6]/40 bg-[#14B8A6]/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#14B8A6] hover:bg-[#14B8A6]/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Log Decision
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Cross-Asset Tokenized Stock (RWA) Reference Card */}
            {rwaRef && (
              <section className="rounded-lg border border-amber-500/35 bg-[#13161B] px-4 py-3 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-400">
                      RWA · TOKENIZED EQUITY
                    </span>
                    <span className="font-semibold text-[#F3F4F6]">
                      {rwaRef.name} ({rwaRef.symbol}) — Solana On-Chain vs. CoinGecko RWA Ref
                    </span>
                    {rwaRef.fallbackUsed && (
                      <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
                        FALLBACK LIQUID VENUE
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-[#14B8A6]">
                    Data by CoinGecko API · /rwas/{rwaRef.rwaId}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                  <div className="rounded border border-[#222730] bg-[#0D0F12] p-2.5">
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      Solana On-Chain Price
                    </div>
                    <div className="mt-1 text-base font-bold text-[#F3F4F6]">
                      ${rwaRef.onchainPriceUsd.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded border border-[#222730] bg-[#0D0F12] p-2.5">
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      CoinGecko RWA Ref Price
                    </div>
                    <div className="mt-1 text-base font-bold text-[#14B8A6]">
                      {rwaRef.rwaRefPriceUsd > 0 ? `$${rwaRef.rwaRefPriceUsd.toFixed(2)}` : '—'}
                    </div>
                  </div>
                  <div className="rounded border border-[#222730] bg-[#0D0F12] p-2.5">
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      On-Chain vs. RWA Spread
                    </div>
                    <div
                      className={`mt-1 text-base font-bold ${
                        Math.abs(rwaRef.spreadBps) > 40 ? 'text-amber-400' : 'text-[#14B8A6]'
                      }`}
                    >
                      {rwaRef.spreadBps > 0 ? '+' : ''}
                      {rwaRef.spreadBps.toFixed(1)} bps
                    </div>
                  </div>
                  <div className="rounded border border-[#222730] bg-[#0D0F12] p-2.5">
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      Solana Pool Reserve Depth
                    </div>
                    <div className="mt-1 text-base font-bold text-[#F3F4F6]">
                      ${(rwaRef.onchainReserveUsd / 1_000_000).toFixed(2)}M
                    </div>
                  </div>
                </div>
              </section>
            )}

            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-lg border border-[#222730] bg-[#13161B] p-3.5">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#9CA3AF]">
                  <span>Selected Venue Net Carry</span>
                  <TrendingUp
                    className={`h-3.5 w-3.5 ${
                      selectedPool.netPnlUsd >= 0 ? 'text-[#14B8A6]' : 'text-[#F43F5E]'
                    }`}
                  />
                </div>
                <div
                  className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
                    selectedPool.netPnlUsd >= 0 ? 'text-[#14B8A6]' : 'text-[#F43F5E]'
                  }`}
                >
                  <AnimatedNumber
                    value={selectedPool.netPnlUsd}
                    formatter={(v) =>
                      `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`
                    }
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                  {selectedPool.netPnlPct >= 0 ? '+' : ''}
                  {selectedPool.netPnlPct.toFixed(2)}% over {horizonDays}d ({selectedPool.dex})
                </div>
              </div>

              <div className="rounded-lg border border-[#222730] bg-[#13161B] p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#9CA3AF]">
                  30d Realized Volatility
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-amber-400 tabular-nums">
                  <AnimatedNumber
                    value={data.volatility.annualizedVolPct}
                    formatter={(v) => `${v.toFixed(1)}%`}
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                  Daily σ: {(data.volatility.dailySigma * 100).toFixed(2)}% · Max DD: -
                  {data.volatility.maxDrawdownPct.toFixed(1)}%
                </div>
              </div>

              <div className="rounded-lg border border-[#222730] bg-[#13161B] p-3.5">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#9CA3AF]">
                  <span>95% Parametric VaR ({horizonDays}d)</span>
                  <ShieldAlert className="h-3.5 w-3.5 text-[#F43F5E]" />
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-[#F43F5E] tabular-nums">
                  <AnimatedNumber
                    value={selectedPool.var95Usd}
                    formatter={(v) => `-$${v.toFixed(2)}`}
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                  1.645σ × √{horizonDays}d on ${depositUsd.toLocaleString()}
                </div>
              </div>

              <div className="rounded-lg border border-[#222730] bg-[#13161B] p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#9CA3AF]">
                  Concentration &amp; LP Flow
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-[#14B8A6] tabular-nums">
                  <AnimatedNumber
                    value={selectedPool.concentrationMultiplier}
                    formatter={(v) => `${v.toFixed(2)}x`}
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#9CA3AF] truncate">
                  {data.liquidityEvents.supported
                    ? `${data.liquidityEvents.events.length} recent LP events`
                    : 'CLMM capital efficiency'}
                </div>
              </div>
            </section>

            {/* Same-Pair Venue Comparison Strip (Raydium · Orca · Meteora) */}
            {samePairVenues.length > 0 && (
              <section className="rounded-lg border border-[#222730] bg-[#13161B] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                    Same-Pair Venue Comparison (Raydium · Orca · Meteora)
                  </div>
                  <span className="font-mono text-[10px] text-[#9CA3AF]">
                    Click a venue card to inspect its payoff &amp; execution flow
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {samePairVenues.map((venue) => {
                    const isSelected = venue.poolAddress === selectedPool.poolAddress;
                    const positive = venue.netPnlUsd >= 0;
                    return (
                      <button
                        key={venue.poolAddress}
                        type="button"
                        onClick={() => setSelectedPoolAddress(venue.poolAddress)}
                        className={`rounded-lg border p-3 text-left font-mono transition-colors ${
                          isSelected
                            ? 'border-[#14B8A6] bg-[#14B8A6]/10'
                            : 'border-[#222730] bg-[#0D0F12] hover:border-[#14B8A6]/40'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase text-[#14B8A6]">
                            {venue.dex}
                          </span>
                          <span className="rounded border border-[#222730] bg-[#13161B] px-1.5 py-0.5 text-[10px] text-[#9CA3AF]">
                            Fee {venue.feeTierLabel}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[11px] font-semibold text-[#F3F4F6]">
                          {venue.poolName}
                        </div>
                        <div className="mt-2.5 grid grid-cols-3 gap-2 text-[10px] tabular-nums">
                          <div>
                            <div className="text-[#9CA3AF]">TVL</div>
                            <div className="font-semibold text-[#F3F4F6]">
                              {venue.reserveUsd >= 1_000_000
                                ? `$${(venue.reserveUsd / 1_000_000).toFixed(2)}M`
                                : `$${(venue.reserveUsd / 1_000).toFixed(1)}K`}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#9CA3AF]">24h Vol</div>
                            <div className="font-semibold text-[#F3F4F6]">
                              {venue.volume24hUsd >= 1_000_000
                                ? `$${(venue.volume24hUsd / 1_000_000).toFixed(2)}M`
                                : `$${(venue.volume24hUsd / 1_000).toFixed(1)}K`}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#9CA3AF]">Fee vs. IL</div>
                            <div
                              className={`font-bold ${
                                positive ? 'text-[#14B8A6]' : 'text-[#F43F5E]'
                              }`}
                            >
                              {positive ? '+' : '-'}$
                              {Math.abs(venue.netPnlUsd).toFixed(0)}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <PoolComparisonTable
              pools={data.pools}
              selectedPoolAddress={selectedPool.poolAddress}
              onSelectPool={setSelectedPoolAddress}
            />

            <RiskCharts
              payoffCurve={activePayoffCurve}
              volatility={data.volatility}
              selectedPoolName={`${selectedPool.poolName} (${selectedPool.dex})`}
            />

            <ExecutionDesk
              tokenAddress={tokenAddress}
              tokenSymbol={tokenSymbol}
              depositUsd={depositUsd}
              selectedPool={selectedPool}
              activeTraderAddress={data.activeTraderAddress}
              refreshTick={refreshTick}
              onLiveMetricsChange={setLiveMetrics}
            />

            <DecisionLog
              entries={decisionLog}
              onLogCurrent={handleLogDecision}
              onClear={() => setDecisionLog([])}
              canLog={Boolean(executionVerdict)}
            />
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#222730] bg-[#13161B] py-3">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-[#9CA3AF]">
          <span>
            MARKOUT · Solana Execution Analytics &amp; LP Risk Desk
          </span>
          <div className="flex items-center gap-4">
            <span className="text-[#14B8A6] font-semibold">Data by CoinGecko API</span>
            <span>·</span>
            <span>Jupiter Swap V2</span>
            <span>·</span>
            <span>Solana Actions v2.1.3</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
