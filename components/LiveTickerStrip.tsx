'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { TickerItem } from '@/lib/coingecko';

interface Props {
  items: TickerItem[];
  activeMint: string;
  onSelectMint: (mint: string) => void;
}

function fmtSpot(price: number): string {
  if (price <= 0) return '$0.00';
  if (price < 0.0001) return `$${price.toFixed(8)}`;
  if (price < 1) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(2)}`;
}

export function LiveTickerStrip({ items, activeMint, onSelectMint }: Props) {
  const prevPricesRef = useRef<Record<string, number>>({});
  const [flashes, setFlashes] = useState<Record<string, 'up' | 'down'>>({});

  useEffect(() => {
    const nextFlashes: Record<string, 'up' | 'down'> = {};
    for (const item of items) {
      const prev = prevPricesRef.current[item.mint];
      if (prev !== undefined && prev > 0 && item.priceUsd !== prev) {
        nextFlashes[item.mint] = item.priceUsd > prev ? 'up' : 'down';
      }
      prevPricesRef.current[item.mint] = item.priceUsd;
    }

    if (Object.keys(nextFlashes).length > 0) {
      const startTimer = setTimeout(() => setFlashes(nextFlashes), 0);
      const clearTimer = setTimeout(() => setFlashes({}), 1200);
      return () => {
        clearTimeout(startTimer);
        clearTimeout(clearTimer);
      };
    }
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="border-b border-slate-800/80 bg-[#070B12]">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 overflow-x-auto px-4 py-1.5">
        <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] uppercase tracking-wider text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
          <span>Spot Feed</span>
        </div>

        <div className="flex items-center gap-2">
          {items.map((item) => {
            const flash = flashes[item.mint];
            const isSelected = item.mint === activeMint;
            const isPos = item.change24hPct >= 0;
            const clickable = item.symbol !== 'SOL';

            return (
              <button
                key={item.mint}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onSelectMint(item.mint)}
                className={`inline-flex items-center gap-2 rounded border px-2.5 py-1 font-mono text-[11px] tabular-nums transition-all duration-300 shrink-0 ${
                  flash === 'up'
                    ? 'border-emerald-400/60 bg-emerald-500/20'
                    : flash === 'down'
                    ? 'border-red-400/60 bg-red-500/20'
                    : isSelected
                    ? 'border-sky-500/50 bg-sky-500/10'
                    : 'border-slate-800/80 bg-[#0A0F1A] hover:border-slate-700'
                } ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <span className="font-semibold text-slate-200">{item.symbol}</span>
                {item.category === 'XSTOCK' && (
                  <span className="rounded bg-amber-500/15 px-1 text-[9px] text-amber-400">
                    xStock
                  </span>
                )}
                <span className="text-slate-100">{fmtSpot(item.priceUsd)}</span>
                <span className={isPos ? 'text-emerald-400' : 'text-red-400'}>
                  {isPos ? '+' : ''}
                  {item.change24hPct.toFixed(2)}%
                </span>
              </button>
            );
          })}
        </div>

        <span className="hidden lg:inline font-mono text-[10px] text-slate-500 shrink-0">
          Data by CoinGecko API
        </span>
      </div>
    </div>
  );
}
