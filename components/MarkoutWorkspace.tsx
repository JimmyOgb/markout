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
import { ExecutionDesk } from '@/components/ExecutionDesk';
import { LiveTickerStrip } from '@/components/LiveTickerStrip';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import { TopNav } from '@/components/TopNav';
import type { TickerItem } from '@/lib/coingecko';
import {
  AlertTriangle,
  Flame,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface AnalyzeResponse {
  tokenAddress: string;
  depositUsd: number;
  horizonDays: number;
  rangePct: number;
  topPoolAddress: string;
  activeTraderAddress: string | null;
  volatility: VolatilityMetrics;
  liquidityEvents: { events: unknown[]; supported: boolean; note?: string };
  pools: AnalyzedPool[];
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
    badge: 'SAMPLE 01',
    mint: TOKEN_PRESETS[0].mint,
    depositUsd: 5000,
    horizonDays: 14,
    rangePct: 15,
  },
  {
    id: 'nvdax-xstock',
    label: 'NVDAx · $25K · 30d · ±15%',
    badge: 'SAMPLE 02',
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

  const activePreset = useMemo(
    () => TOKEN_PRESETS.find((t) => t.mint === tokenAddress) ?? null,
    [tokenAddress]
  );

  const tokenSymbol = activePreset?.symbol ?? `${tokenAddress.slice(0, 4)}…`;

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
    fetchAnalysis();
    fetchTicker();
  }, [fetchAnalysis, fetchTicker]);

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

  const hasAdverseExecutionState = useMemo(() => {
    if (!selectedPool || !data) return false;
    return (
      selectedPool.outOfRangeWarning ||
      selectedPool.netPnlUsd < 0 ||
      selectedPool.positionShareOfPoolPct > 10 ||
      data.volatility.swingPct > rangePct * 2
    );
  }, [selectedPool, data, rangePct]);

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
            {hasAdverseExecutionState && (
              <div className="flex items-start gap-3 rounded-lg border border-[#F43F5E]/50 bg-[#F43F5E]/10 px-4 py-3 font-mono text-xs text-[#F43F5E]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F43F5E]" />
                <div className="space-y-1">
                  <div className="font-bold uppercase tracking-wider">
                    ADVERSE EXECUTION / TOXIC FLOW WARNING ({tokenSymbol})
                  </div>
                  <p className="text-[#F3F4F6]/90 leading-relaxed tabular-nums">
                    30d realized swing is <strong>{data.volatility.swingPct.toFixed(1)}%</strong> vs.{' '}
                    <strong>±{rangePct}%</strong> range. Selected venue ({selectedPool.dex}) shows{' '}
                    <strong>
                      {selectedPool.netPnlUsd >= 0 ? '+' : '-'}$
                      {Math.abs(selectedPool.netPnlUsd).toFixed(2)}
                    </strong>{' '}
                    projected net carry, <strong>{selectedPool.positionShareOfPoolPct.toFixed(2)}%</strong>{' '}
                    pool share, and <strong>-${selectedPool.var95Usd.toFixed(2)}</strong> 95% VaR.
                    {selectedPool.outOfRangeWarning
                      ? ' Concentrated range breached — expect fee stoppage and amplified IL.'
                      : ''}
                  </p>
                </div>
              </div>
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
