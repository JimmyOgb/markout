'use client';

import React, { useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PayoffPoint, VolatilityMetrics } from '@/lib/lp-math';

interface Props {
  payoffCurve: PayoffPoint[];
  volatility: VolatilityMetrics;
  selectedPoolName: string;
}

export function RiskCharts({ payoffCurve, volatility, selectedPoolName }: Props) {
  const [mode, setMode] = useState<'payoff' | 'ohlcv'>('payoff');

  return (
    <section className="rounded-lg border border-slate-800 bg-[#0D131F]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-md border border-slate-800 bg-[#080C14] p-0.5">
            <button
              type="button"
              onClick={() => setMode('payoff')}
              className={`rounded px-3 py-1 font-mono text-xs transition-colors ${
                mode === 'payoff'
                  ? 'bg-sky-500/20 text-sky-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              LP Payoff Curve (-40% to +40%)
            </button>
            <button
              type="button"
              onClick={() => setMode('ohlcv')}
              className={`rounded px-3 py-1 font-mono text-xs transition-colors ${
                mode === 'ohlcv'
                  ? 'bg-sky-500/20 text-sky-400'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              30-Day Realized Volatility &amp; OHLCV
            </button>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Venue: <strong className="text-slate-200">{selectedPoolName}</strong>
          </span>
        </div>

        <div className="flex items-center gap-4 font-mono text-[11px]">
          <span className="text-slate-400">
            30d Ann. Vol:{' '}
            <strong className="text-amber-400">
              {volatility.annualizedVolPct.toFixed(1)}%
            </strong>
          </span>
          <span className="text-slate-400">
            Max DD:{' '}
            <strong className="text-red-400">
              -{volatility.maxDrawdownPct.toFixed(1)}%
            </strong>
          </span>
          <span className="text-sky-400">Data by CoinGecko API</span>
        </div>
      </div>

      <div className="h-[320px] w-full p-4">
        {mode === 'payoff' ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={payoffCurve} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'monospace' }}
              />
              <YAxis
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'monospace' }}
                tickFormatter={(v) => `$${v}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#080C14',
                  borderColor: '#1E293B',
                  fontFamily: 'monospace',
                  fontSize: '12px',
                }}
                formatter={(value, name) => [`$${Number(value).toFixed(2)}`, String(name)]}
              />
              <ReferenceLine y={0} stroke="#475569" strokeDasharray="4 4" />
              <Area
                type="monotone"
                dataKey="feeYieldUsd"
                name="Gross Fee Yield ($)"
                stroke="#10B981"
                fill="#10B981"
                fillOpacity={0.14}
                strokeWidth={2}
                isAnimationActive={true}
                animationDuration={450}
              />
              <Area
                type="monotone"
                dataKey="ilUsd"
                name="Impermanent Loss ($)"
                stroke="#EF4444"
                fill="#EF4444"
                fillOpacity={0.14}
                strokeWidth={2}
                isAnimationActive={true}
                animationDuration={450}
              />
              <Line
                type="monotone"
                dataKey="netPnlUsd"
                name="Net Expected PnL ($)"
                stroke="#38BDF8"
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={true}
                animationDuration={450}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={volatility.candles}
              margin={{ top: 10, right: 16, left: 4, bottom: 0 }}
            >
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'monospace' }}
              />
              <YAxis
                yAxisId="price"
                stroke="#38BDF8"
                domain={['auto', 'auto']}
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'monospace' }}
                tickFormatter={(v) =>
                  Number(v) < 0.01 ? Number(v).toExponential(1) : `$${Number(v).toFixed(3)}`
                }
              />
              <YAxis
                yAxisId="vol"
                orientation="right"
                stroke="#64748B"
                tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'monospace' }}
                tickFormatter={(v) =>
                  v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${(v / 1_000).toFixed(0)}K`
                }
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#080C14',
                  borderColor: '#1E293B',
                  fontFamily: 'monospace',
                  fontSize: '12px',
                }}
              />
              <Bar
                yAxisId="vol"
                dataKey="volumeUsd"
                name="24h Volume ($)"
                fill="#1E293B"
                opacity={0.75}
                isAnimationActive={true}
                animationDuration={450}
              />
              <Line
                yAxisId="price"
                type="monotone"
                dataKey="close"
                name="Daily Close ($)"
                stroke="#38BDF8"
                strokeWidth={2}
                dot={false}
                isAnimationActive={true}
                animationDuration={450}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
