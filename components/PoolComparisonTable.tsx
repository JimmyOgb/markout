'use client';

import React from 'react';
import type { AnalyzedPool, RiskBadge } from '@/lib/lp-math';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import { AlertTriangle, CheckCircle2, Layers, TrendingDown } from 'lucide-react';

interface Props {
  pools: AnalyzedPool[];
  selectedPoolAddress: string | null;
  onSelectPool: (poolAddress: string) => void;
}

function fmtUsd(n: number): string {
  if (!Number.isFinite(n)) return '$0.00';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(2)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtSignedUsd(n: number): string {
  const prefix = n > 0 ? '+' : '';
  return `${prefix}${fmtUsd(n)}`;
}

function BadgePill({ badge }: { badge: RiskBadge }) {
  switch (badge) {
    case 'POSITIVE NET CARRY':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-400">
          <CheckCircle2 className="h-2.5 w-2.5" />
          POSITIVE CARRY
        </span>
      );
    case 'IL DRAG WARNING':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-red-400">
          <TrendingDown className="h-2.5 w-2.5" />
          IL DRAG
        </span>
      );
    case 'CONCENTRATED RANGE RISK':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-400">
          <AlertTriangle className="h-2.5 w-2.5" />
          RANGE RISK
        </span>
      );
    case 'THIN POOL DEPTH':
      return (
        <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-400">
          <Layers className="h-2.5 w-2.5" />
          THIN DEPTH
        </span>
      );
  }
}

export function PoolComparisonTable({
  pools,
  selectedPoolAddress,
  onSelectPool,
}: Props) {
  return (
    <section className="rounded-lg border border-slate-800 bg-[#0D131F]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
            Cross-DEX LP Risk &amp; Carry Matrix (Raydium · Orca · Meteora)
          </h2>
          <span className="rounded bg-slate-800/80 px-2 py-0.5 font-mono text-[10px] text-slate-400">
            {pools.length} VENUES RANKED BY NET CARRY
          </span>
        </div>
        <span className="font-mono text-[11px] text-sky-400">
          Data by Coingecko API
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-800/80 bg-[#0A0F1A] font-mono text-[10px] uppercase tracking-wider text-slate-400">
              <th className="px-4 py-2.5">Pool / DEX</th>
              <th className="px-3 py-2.5 text-right">TVL (Reserve)</th>
              <th className="px-3 py-2.5 text-right">24h Vol</th>
              <th className="px-3 py-2.5 text-right">Fee Tier</th>
              <th className="px-3 py-2.5 text-right">Gross Fees</th>
              <th className="px-3 py-2.5 text-right">Est. IL</th>
              <th className="px-3 py-2.5 text-right">Net PnL</th>
              <th className="px-3 py-2.5 text-right">95% VaR</th>
              <th className="px-3 py-2.5 text-right">BE Daily Vol</th>
              <th className="px-4 py-2.5">Risk Signals</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-mono text-xs tabular-nums">
            {pools.map((pool) => {
              const isSelected = pool.poolAddress === selectedPoolAddress;
              const isPositive = pool.netPnlUsd >= 0;

              return (
                <tr
                  key={pool.poolAddress}
                  onClick={() => onSelectPool(pool.poolAddress)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-sky-500/10 hover:bg-sky-500/15'
                      : 'hover:bg-slate-800/40'
                  }`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-sky-400' : 'bg-slate-600'
                        }`}
                      />
                      <div>
                        <div className="font-semibold text-slate-100">
                          {pool.poolName}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span className="uppercase text-sky-400">{pool.dex}</span>
                          <span>·</span>
                          <span>
                            {pool.poolAddress.slice(0, 4)}…{pool.poolAddress.slice(-4)}
                          </span>
                          <span>·</span>
                          <span>Share {pool.positionShareOfPoolPct.toFixed(3)}%</span>
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3 text-right text-slate-200">
                    {fmtUsd(pool.reserveUsd)}
                  </td>
                  <td className="px-3 py-3 text-right text-slate-200">
                    {fmtUsd(pool.volume24hUsd)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-slate-200">{pool.feeTierLabel}</span>
                    <span className="ml-1 text-[10px] text-slate-500">
                      {pool.feeInferred ? '(est)' : '(pool)'}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right text-emerald-400">
                    <div>
                      +<AnimatedNumber value={pool.grossFeeUsd} formatter={fmtUsd} />
                    </div>
                    <div className="text-[10px] text-emerald-500/80">
                      +{pool.grossFeePct.toFixed(2)}%
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right text-red-400">
                    <div>
                      <AnimatedNumber value={pool.estimatedIlUsd} formatter={fmtUsd} />
                    </div>
                    <div className="text-[10px] text-red-500/80">
                      {pool.estimatedIlPct.toFixed(2)}%
                    </div>
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-semibold ${
                      isPositive ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    <div>
                      <AnimatedNumber value={pool.netPnlUsd} formatter={fmtSignedUsd} />
                    </div>
                    <div className="text-[10px] opacity-80">
                      {pool.netPnlPct > 0 ? '+' : ''}
                      {pool.netPnlPct.toFixed(2)}%
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right text-amber-400">
                    {fmtUsd(pool.var95Usd)}
                  </td>
                  <td className="px-3 py-3 text-right text-slate-300">
                    {fmtUsd(pool.breakEvenDailyVolumeUsd)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {pool.riskBadges.map((b) => (
                        <BadgePill key={b} badge={b} />
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
