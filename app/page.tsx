'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { TopNav } from '@/components/TopNav';
import { TOKEN_PRESETS, USDC_MINT } from '@/lib/constants';
import type { TickerItem } from '@/lib/coingecko';
import type { AnalyzedPool } from '@/lib/lp-math';
import type { AuditedTrade } from '@/app/api/wallet/audit/route';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

interface HeroSnapshot {
  spotPriceUsd: number | null;
  change24hPct: number | null;
  topPool: AnalyzedPool | null;
  avgMarkoutBps: number | null;
  hiddenSlippageUsd: number | null;
  auditedVolumeUsd: number | null;
  latestTrade: AuditedTrade | null;
  jupiterImpactPct: number | null;
  jupiterRoute: string | null;
  timestamp: string | null;
}

function fmtUsd(value: number | null, decimals = 4): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (value > 0 && value < 0.01) return `$${value.toExponential(2)}`;
  return `$${value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export default function LandingPage() {
  const [snapshot, setSnapshot] = useState<HeroSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const defaultToken = TOKEN_PRESETS[0]; // JUP

  const loadLiveSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tickerRes, analyzeRes, quoteRes] = await Promise.all([
        fetch('/api/market/ticker'),
        fetch(
          `/api/lp/analyze?tokenAddress=${defaultToken.mint}&depositUsd=5000&horizonDays=14&rangePct=15`
        ),
        fetch(
          `/api/jupiter/quote?inputMint=${USDC_MINT}&outputMint=${defaultToken.mint}&amount=5000000000`
        ),
      ]);

      const tickerJson = tickerRes.ok
        ? ((await tickerRes.json()) as { items?: TickerItem[] })
        : null;
      const analyzeJson = analyzeRes.ok
        ? ((await analyzeRes.json()) as {
            pools?: AnalyzedPool[];
            topPoolAddress?: string;
            timestamp?: string;
          })
        : null;
      const quoteJson = quoteRes.ok
        ? ((await quoteRes.json()) as {
            priceImpactPct?: string;
            priceImpact?: number;
            router?: string;
            routePlan?: Array<{ swapInfo?: { label?: string } }>;
          })
        : null;

      if (!analyzeJson?.pools?.length) {
        throw new Error('Live pool feed unavailable');
      }

      const topPool = analyzeJson.pools[0];
      const tickerMatch = tickerJson?.items?.find(
        (i) => i.mint === defaultToken.mint
      );

      let avgMarkoutBps: number | null = null;
      let hiddenSlippageUsd: number | null = null;
      let auditedVolumeUsd: number | null = null;
      let latestTrade: AuditedTrade | null = null;

      const auditRes = await fetch(
        `/api/wallet/audit?poolAddress=${topPool.poolAddress}`
      );
      if (auditRes.ok) {
        const auditJson = (await auditRes.json()) as {
          avgMarkoutBps?: number;
          hiddenSlippageUsd?: number;
          totalAuditedVolumeUsd?: number;
          trades?: AuditedTrade[];
        };
        avgMarkoutBps = auditJson.avgMarkoutBps ?? null;
        hiddenSlippageUsd = auditJson.hiddenSlippageUsd ?? null;
        auditedVolumeUsd = auditJson.totalAuditedVolumeUsd ?? null;
        latestTrade = auditJson.trades?.[0] ?? null;
      }

      const jupiterImpactPct = quoteJson
        ? Number(quoteJson.priceImpactPct ?? quoteJson.priceImpact ?? 0)
        : null;
      const jupiterRoute =
        quoteJson?.routePlan
          ?.map((r) => r.swapInfo?.label)
          .filter(Boolean)
          .join(' → ') ||
        quoteJson?.router ||
        null;

      setSnapshot({
        spotPriceUsd: tickerMatch?.priceUsd ?? latestTrade?.referencePriceUsd ?? null,
        change24hPct: tickerMatch?.change24hPct ?? null,
        topPool,
        avgMarkoutBps,
        hiddenSlippageUsd,
        auditedVolumeUsd,
        latestTrade,
        jupiterImpactPct,
        jupiterRoute,
        timestamp: analyzeJson.timestamp ?? new Date().toISOString(),
      });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Unable to load live execution snapshot'
      );
    } finally {
      setLoading(false);
    }
  }, [defaultToken.mint]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadLiveSnapshot();
    }, 0);
    return () => clearTimeout(id);
  }, [loadLiveSnapshot]);

  const markoutIsAdverse = (snapshot?.avgMarkoutBps ?? 0) > 30;
  const carryIsPositive = (snapshot?.topPool?.netPnlUsd ?? 0) >= 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#0D0F12] text-[#F3F4F6]">
      <TopNav />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-10 md:py-14 space-y-10">
        {/* Hero Section */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#14B8A6]/35 bg-[#14B8A6]/10 px-3.5 py-1 font-mono text-[11px] font-medium tracking-wider text-[#14B8A6]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6] animate-pulse" />
              SOLANA EXECUTION ANALYTICS · POWERED BY COINGECKO API
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-[#F3F4F6] sm:text-5xl leading-[1.1]">
              Measure Solana Execution Quality Against Live Markout
            </h1>

            <p className="max-w-xl text-sm sm:text-base text-[#9CA3AF] leading-relaxed">
              Audit DEX fill prices against real-time CoinGecko spot reference feeds,
              quantify hidden slippage in basis points, and stress-test concentrated LP
              carry before committing capital.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/app"
                className="inline-flex items-center gap-2 rounded-md bg-[#14B8A6] px-5 py-3 font-mono text-xs font-bold uppercase tracking-wider text-[#0D0F12] transition-colors hover:bg-[#2DD4BF]"
              >
                Inspect Live Markout — No Wallet
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/proof"
                className="inline-flex items-center gap-2 rounded-md border border-[#222730] bg-[#13161B] px-5 py-3 font-mono text-xs font-semibold text-[#F3F4F6] transition-colors hover:border-[#14B8A6]/60 hover:text-[#14B8A6]"
              >
                <ShieldCheck className="h-4 w-4 text-[#14B8A6]" />
                Verify Feed Proof →
              </Link>
            </div>
          </div>

          {/* Hero Live Widget */}
          <div className="rounded-xl border border-[#222730] bg-[#13161B] p-5 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[#222730] pb-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#14B8A6]" />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                  Live Markout Snapshot · {defaultToken.symbol}
                </span>
              </div>
              <button
                type="button"
                onClick={loadLiveSnapshot}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded border border-[#222730] bg-[#0D0F12] px-2 py-1 font-mono text-[10px] text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                Live
              </button>
            </div>

            {error ? (
              <div className="mt-4 rounded border border-[#F43F5E]/40 bg-[#F43F5E]/10 p-3 font-mono text-xs text-[#F43F5E]">
                {error}
              </div>
            ) : loading && !snapshot ? (
              <div className="mt-4 space-y-3 font-mono text-xs text-[#9CA3AF]">
                <div className="h-14 animate-pulse rounded bg-[#181C23]" />
                <div className="grid grid-cols-2 gap-3">
                  <div className="h-16 animate-pulse rounded bg-[#181C23]" />
                  <div className="h-16 animate-pulse rounded bg-[#181C23]" />
                </div>
                <div className="h-14 animate-pulse rounded bg-[#181C23]" />
              </div>
            ) : snapshot ? (
              <div className="mt-4 space-y-3 font-mono tabular-nums">
                <div className="flex items-center justify-between rounded-lg border border-[#222730] bg-[#0D0F12] px-3.5 py-2.5">
                  <div>
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      CoinGecko Spot Reference
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#F3F4F6]">
                      {fmtUsd(snapshot.spotPriceUsd, 4)}
                    </div>
                  </div>
                  {snapshot.change24hPct !== null && (
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold ${
                        snapshot.change24hPct >= 0
                          ? 'bg-[#14B8A6]/15 text-[#14B8A6]'
                          : 'bg-[#F43F5E]/15 text-[#F43F5E]'
                      }`}
                    >
                      {snapshot.change24hPct >= 0 ? (
                        <TrendingUp className="h-3.5 w-3.5" />
                      ) : (
                        <TrendingDown className="h-3.5 w-3.5" />
                      )}
                      {snapshot.change24hPct >= 0 ? '+' : ''}
                      {snapshot.change24hPct.toFixed(2)}%
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[#222730] bg-[#0D0F12] p-3">
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      Avg Markout vs. Spot
                    </div>
                    <div
                      className={`mt-1 text-lg font-bold ${
                        markoutIsAdverse ? 'text-[#F43F5E]' : 'text-[#14B8A6]'
                      }`}
                    >
                      {snapshot.avgMarkoutBps !== null
                        ? `${snapshot.avgMarkoutBps.toFixed(1)} bps`
                        : '—'}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#6B7280]">
                      {markoutIsAdverse ? 'Elevated toxic flow' : 'Tight execution'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#222730] bg-[#0D0F12] p-3">
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      Jupiter V2 Impact ($5K)
                    </div>
                    <div
                      className={`mt-1 text-lg font-bold ${
                        Math.abs(snapshot.jupiterImpactPct ?? 0) > 1
                          ? 'text-[#F43F5E]'
                          : 'text-[#14B8A6]'
                      }`}
                    >
                      {snapshot.jupiterImpactPct !== null
                        ? `${snapshot.jupiterImpactPct.toFixed(4)}%`
                        : '—'}
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-[#6B7280]">
                      {snapshot.jupiterRoute ?? 'Live route'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-[#222730] bg-[#0D0F12] px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-[#9CA3AF]">
                      Top Venue 14d Net Carry ({snapshot.topPool?.dex ?? 'CLMM'})
                    </div>
                    <div
                      className={`mt-0.5 font-bold ${
                        carryIsPositive ? 'text-[#14B8A6]' : 'text-[#F43F5E]'
                      }`}
                    >
                      {snapshot.topPool
                        ? `${carryIsPositive ? '+' : '-'}$${Math.abs(
                            snapshot.topPool.netPnlUsd
                          ).toFixed(2)} (${snapshot.topPool.netPnlPct.toFixed(2)}%)`
                        : '—'}
                    </div>
                  </div>
                  <Link
                    href="/app"
                    className="rounded border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-2.5 py-1 text-[11px] font-semibold text-[#14B8A6] hover:bg-[#14B8A6]/20"
                  >
                    Open in Desk →
                  </Link>
                </div>
              </div>
            ) : null}

            <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-[#6B7280]">
              <span>Data by CoinGecko API</span>
              <span>
                {snapshot?.timestamp
                  ? `Synced ${new Date(snapshot.timestamp).toLocaleTimeString()}`
                  : 'Mainnet live'}
              </span>
            </div>
          </div>
        </section>

        {/* Compact 3-Step Walkthrough (01 -> 03) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-widest text-[#9CA3AF]">
              Execution Markout Pipeline · 01 → 03
            </h2>
            <span className="font-mono text-[11px] text-[#14B8A6]">
              Live State Cards
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Step 01 */}
            <div className="rounded-xl border border-[#222730] bg-[#13161B] p-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="rounded border border-[#222730] bg-[#0D0F12] px-2 py-0.5 text-[#14B8A6] font-bold">
                  01
                </span>
                <span className="text-[10px] uppercase text-[#9CA3AF]">
                  Solana DEX Fill
                </span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#F3F4F6]">
                  Trade Execution
                </h3>
                <p className="mt-1 text-xs text-[#9CA3AF]">
                  Captures actual on-chain swap fill price and Jupiter V2 route impact.
                </p>
              </div>
              <div className="rounded-md border border-[#222730] bg-[#0D0F12] p-3 font-mono text-xs tabular-nums space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Latest Fill</span>
                  <span className="text-[#F3F4F6] font-semibold">
                    {snapshot?.latestTrade
                      ? fmtUsd(snapshot.latestTrade.executionPriceUsd, 4)
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6B7280]">Venue / Side</span>
                  <span className="text-[#9CA3AF] uppercase">
                    {snapshot?.latestTrade
                      ? `${snapshot.latestTrade.kind} · ${snapshot.latestTrade.dex}`
                      : 'Loading...'}
                  </span>
                </div>
              </div>
            </div>

            {/* Step 02 */}
            <div className="rounded-xl border border-[#222730] bg-[#13161B] p-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="rounded border border-[#222730] bg-[#0D0F12] px-2 py-0.5 text-[#14B8A6] font-bold">
                  02
                </span>
                <span className="text-[10px] uppercase text-[#9CA3AF]">
                  Reference Oracle
                </span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#F3F4F6]">
                  CoinGecko Reference Price
                </h3>
                <p className="mt-1 text-xs text-[#9CA3AF]">
                  Benchmarks every fill against live CoinGecko Onchain &amp; Spot USD feeds.
                </p>
              </div>
              <div className="rounded-md border border-[#222730] bg-[#0D0F12] p-3 font-mono text-xs tabular-nums space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Spot Benchmark</span>
                  <span className="text-[#14B8A6] font-semibold">
                    {fmtUsd(snapshot?.spotPriceUsd ?? null, 4)}
                  </span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6B7280]">Feed Status</span>
                  <span className="inline-flex items-center gap-1 text-[#14B8A6]">
                    <CheckCircle2 className="h-3 w-3" />
                    CoinGecko Live
                  </span>
                </div>
              </div>
            </div>

            {/* Step 03 */}
            <div className="rounded-xl border border-[#222730] bg-[#13161B] p-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="rounded border border-[#222730] bg-[#0D0F12] px-2 py-0.5 text-[#14B8A6] font-bold">
                  03
                </span>
                <span className="text-[10px] uppercase text-[#9CA3AF]">
                  Signed Spread
                </span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#F3F4F6]">
                  Markout Delta
                </h3>
                <p className="mt-1 text-xs text-[#9CA3AF]">
                  Flags favorable execution in teal and adverse toxic-flow slippage in rose.
                </p>
              </div>
              <div className="rounded-md border border-[#222730] bg-[#0D0F12] p-3 font-mono text-xs tabular-nums space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#9CA3AF]">Trade Markout</span>
                  <span
                    className={`font-semibold ${
                      (snapshot?.latestTrade?.markoutBps ?? 0) > 30
                        ? 'text-[#F43F5E]'
                        : 'text-[#14B8A6]'
                    }`}
                  >
                    {snapshot?.latestTrade
                      ? `${snapshot.latestTrade.markoutBps > 0 ? '+' : ''}${snapshot.latestTrade.markoutBps.toFixed(1)} bps`
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6B7280]">Hidden Slippage</span>
                  <span className="text-[#F43F5E]">
                    {snapshot?.hiddenSlippageUsd !== null &&
                    snapshot?.hiddenSlippageUsd !== undefined
                      ? `$${snapshot.hiddenSlippageUsd.toFixed(2)}`
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#222730] bg-[#13161B] py-3">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-[#9CA3AF]">
          <span>MARKOUT · High-Frequency Solana Execution Analytics</span>
          <div className="flex items-center gap-4">
            <span className="text-[#14B8A6] font-semibold">Data by CoinGecko API</span>
            <span>·</span>
            <Link href="/proof" className="hover:text-[#F3F4F6]">
              Feed Proof
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
