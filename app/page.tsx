'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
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
import type { TickerItem } from '@/lib/coingecko';
import { AlertTriangle, RefreshCw, ShieldAlert, TrendingUp } from 'lucide-react';

const WalletMultiButton = dynamic(
  async () => (await import('@solana/wallet-adapter-react-ui')).WalletMultiButton,
  { ssr: false }
);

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

export default function MarkoutTerminalPage() {
  const [tokenAddress, setTokenAddress] = useState(TOKEN_PRESETS[0].mint);
  const [customMint, setCustomMint] = useState('');
  const [depositUsd, setDepositUsd] = useState(5000);
  const [horizonDays, setHorizonDays] = useState<number>(14);
  const [rangePct, setRangePct] = useState<number>(15);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const [selectedPoolAddress, setSelectedPoolAddress] = useState<string | null>(null);
  const [tickerItems, setTickerItems] = useState<TickerItem[]>([]);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [countdownSec, setCountdownSec] = useState(20);
  const [refreshTick, setRefreshTick] = useState(0);

  const activePreset = useMemo(
    () => TOKEN_PRESETS.find((t) => t.mint === tokenAddress) ?? null,
    [tokenAddress]
  );

  const tokenSymbol = activePreset?.symbol ?? `${tokenAddress.slice(0, 4)}…`;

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

  // Live 20s auto-polling engine (pauses when tab is hidden)
  useEffect(() => {
    if (!liveEnabled) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      setCountdownSec((prev) => {
        if (prev <= 1) {
          fetchAnalysis();
          fetchTicker();
          setRefreshTick((t) => t + 1);
          return 20;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [liveEnabled, fetchAnalysis, fetchTicker]);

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

  function handleCustomMintSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = customMint.trim();
    if (trimmed) {
      setTokenAddress(trimmed);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#080C14] text-slate-200">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-[#0A0F1A]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded border border-emerald-500/40 bg-emerald-500/10 font-mono text-sm font-bold text-emerald-400">
              M
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-mono text-sm font-bold tracking-widest text-slate-100">
                  MARKOUT
                </h1>
                <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-400">
                  SOLANA LP RISK &amp; EXECUTION DESK
                </span>
              </div>
              <p className="font-mono text-[11px] text-slate-400">
                Cross-DEX Carry Simulation · Tokenized Equities (xStocks) · Jupiter V2 Markout
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setLiveEnabled((v) => !v);
                setCountdownSec(20);
              }}
              title="Toggle 20s live CoinGecko & Jupiter polling"
              className={`relative overflow-hidden inline-flex items-center gap-2 rounded border px-2.5 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                liveEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : 'border-slate-700 bg-[#080C14] text-slate-400'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  liveEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                }`}
              />
              <span>{liveEnabled ? `LIVE · ${countdownSec}s` : 'PAUSED'}</span>
              {liveEnabled && (
                <span
                  className="absolute bottom-0 left-0 h-[2px] bg-emerald-400/70 transition-all duration-1000 ease-linear"
                  style={{ width: `${((20 - countdownSec) / 20) * 100}%` }}
                />
              )}
            </button>
            <span className="hidden sm:inline-block rounded border border-slate-800 bg-[#080C14] px-2.5 py-1 font-mono text-[11px] text-sky-400">
              Data by Coingecko API
            </span>
            <WalletMultiButton />
          </div>
        </div>
      </header>

      <LiveTickerStrip
        items={tickerItems}
        activeMint={tokenAddress}
        onSelectMint={(mint) => setTokenAddress(mint)}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 p-4">
        {/* Top Control Strip */}
        <section className="rounded-lg border border-slate-800 bg-[#0D131F] p-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Asset Selector: Crypto + xStocks */}
            <div className="space-y-2 lg:col-span-5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <span>Asset Universe (Crypto &amp; xStocks)</span>
                <span className="text-sky-400">Solana Mainnet</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TOKEN_PRESETS.map((preset) => {
                  const active = tokenAddress === preset.mint;
                  return (
                    <button
                      key={preset.mint}
                      type="button"
                      onClick={() => setTokenAddress(preset.mint)}
                      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                        active
                          ? 'border-sky-500 bg-sky-500/15 text-sky-300 font-semibold'
                          : 'border-slate-800 bg-[#080C14] text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span>{preset.symbol}</span>
                      <span
                        className={`rounded px-1 py-0.2 text-[9px] ${
                          preset.category === 'XSTOCK'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-400'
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
                  className="flex-1 rounded border border-slate-800 bg-[#080C14] px-2.5 py-1.5 font-mono text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-mono text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  Load Mint
                </button>
              </form>
            </div>

            {/* Deposit Size */}
            <div className="space-y-2 lg:col-span-3">
              <label className="block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Position Size (USD)
              </label>
              <input
                type="number"
                min={10}
                step={100}
                value={depositUsd}
                onChange={(e) => setDepositUsd(Math.max(10, Number(e.target.value) || 10))}
                className="w-full rounded border border-slate-800 bg-[#080C14] px-3 py-1.5 font-mono text-sm font-semibold text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
              />
              <div className="flex gap-1.5">
                {[1000, 5000, 25000, 100000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setDepositUsd(amt)}
                    className={`flex-1 rounded border py-1 font-mono text-[10px] ${
                      depositUsd === amt
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                        : 'border-slate-800 bg-[#080C14] text-slate-400 hover:text-slate-200'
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
                <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Holding Horizon
                </span>
                <div className="flex flex-col gap-1">
                  {HORIZON_OPTIONS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHorizonDays(h)}
                      className={`rounded border px-2.5 py-1 font-mono text-xs text-left ${
                        horizonDays === h
                          ? 'border-sky-500 bg-sky-500/15 text-sky-300 font-semibold'
                          : 'border-slate-800 bg-[#080C14] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {h} Days
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  LP Range Width
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {RANGE_OPTIONS.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setRangePct(r.value)}
                      className={`rounded border px-2 py-1.5 font-mono text-[11px] ${
                        rangePct === r.value
                          ? 'border-sky-500 bg-sky-500/15 text-sky-300 font-semibold'
                          : 'border-slate-800 bg-[#080C14] text-slate-400 hover:text-slate-200'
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
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-slate-700 bg-slate-800/80 py-1 font-mono text-[10px] text-slate-300 hover:bg-slate-700 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                  Refresh Live Data
                </button>
              </div>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 font-mono text-xs text-red-300">
            {error}
          </div>
        )}

        {/* KPI Summary Strip */}
        {data && selectedPool && (
          <>
            {selectedPool.outOfRangeWarning && (
              <div className="flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 font-mono text-xs text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  <strong>OUT-OF-RANGE WARNING:</strong> 30-day realized price swing for{' '}
                  {tokenSymbol} was <strong>{data.volatility.swingPct.toFixed(1)}%</strong>,
                  which exceeds your selected <strong>±{rangePct}%</strong> concentrated range.
                  Expect fee stoppage and amplified IL during volatility spikes.
                </span>
              </div>
            )}

            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-3.5">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase text-slate-400">
                  <span>Selected Venue Net Carry</span>
                  <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                </div>
                <div
                  className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
                    selectedPool.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  <AnimatedNumber
                    value={selectedPool.netPnlUsd}
                    formatter={(v) =>
                      `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`
                    }
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {selectedPool.netPnlPct >= 0 ? '+' : ''}
                  {selectedPool.netPnlPct.toFixed(2)}% over {horizonDays}d ({selectedPool.dex})
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-3.5">
                <div className="font-mono text-[10px] uppercase text-slate-400">
                  30d Realized Volatility
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-amber-400 tabular-nums">
                  <AnimatedNumber
                    value={data.volatility.annualizedVolPct}
                    formatter={(v) => `${v.toFixed(1)}%`}
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  Daily σ: {(data.volatility.dailySigma * 100).toFixed(2)}% · Max DD: -
                  {data.volatility.maxDrawdownPct.toFixed(1)}%
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-3.5">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase text-slate-400">
                  <span>95% Parametric VaR ({horizonDays}d)</span>
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-red-400 tabular-nums">
                  <AnimatedNumber
                    value={selectedPool.var95Usd}
                    formatter={(v) => `-$${v.toFixed(2)}`}
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  1.645σ × √{horizonDays}d on ${depositUsd.toLocaleString()}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-3.5">
                <div className="font-mono text-[10px] uppercase text-slate-400">
                  Concentration &amp; LP Flow
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold text-sky-400 tabular-nums">
                  <AnimatedNumber
                    value={selectedPool.concentrationMultiplier}
                    formatter={(v) => `${v.toFixed(2)}x`}
                  />
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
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
      <footer className="border-t border-slate-800 bg-[#0A0F1A] py-3">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-slate-400">
          <span>
            MARKOUT · Institutional Solana LP Risk &amp; Execution-Quality Workstation
          </span>
          <div className="flex items-center gap-4">
            <span className="text-sky-400 font-semibold">Data by Coingecko API</span>
            <span>·</span>
            <span className="text-emerald-400">Jupiter Swap V2</span>
            <span>·</span>
            <span>Solana Actions v2.1.3</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
