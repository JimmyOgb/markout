'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileJson,
  Plus,
  Trash2,
} from 'lucide-react';

export type DecisionAction = 'ROUTE' | 'SIZE DOWN' | 'SKIP';

export interface DecisionLogEntry {
  id: string;
  timestamp: string;
  asset: string;
  mint: string;
  sizeUsd: number;
  refPriceUsd: number;
  jupiterImpactBps: number;
  estimatedDragUsd: number;
  verdict: DecisionAction;
  venue: string;
}

interface Props {
  entries: DecisionLogEntry[];
  onLogCurrent: () => void;
  onClear: () => void;
  canLog: boolean;
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function verdictBadgeClass(verdict: DecisionAction): string {
  switch (verdict) {
    case 'ROUTE':
      return 'border-[#14B8A6]/40 bg-[#14B8A6]/15 text-[#14B8A6]';
    case 'SIZE DOWN':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-400';
    case 'SKIP':
      return 'border-[#F43F5E]/40 bg-[#F43F5E]/15 text-[#F43F5E]';
  }
}

export function DecisionLog({
  entries,
  onLogCurrent,
  onClear,
  canLog,
}: Props) {
  const [collapsed, setCollapsed] = useState(false);

  function exportCsv() {
    const header = [
      'timestamp',
      'asset',
      'mint',
      'size_usd',
      'coingecko_ref_price_usd',
      'jupiter_impact_bps',
      'estimated_drag_usd',
      'verdict',
      'venue',
    ].join(',');
    const rows = entries.map((e) =>
      [
        e.timestamp,
        e.asset,
        e.mint,
        e.sizeUsd,
        e.refPriceUsd,
        e.jupiterImpactBps,
        e.estimatedDragUsd,
        e.verdict,
        `"${e.venue.replace(/"/g, '""')}"`,
      ].join(',')
    );
    downloadFile(
      `markout-decision-log-${new Date().toISOString().slice(0, 10)}.csv`,
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8;'
    );
  }

  function exportJson() {
    downloadFile(
      `markout-decision-log-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(entries, null, 2),
      'application/json'
    );
  }

  return (
    <section className="rounded-lg border border-[#222730] bg-[#13161B]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222730] px-4 py-3">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-2 text-left"
        >
          <ClipboardCheck className="h-4 w-4 text-[#14B8A6]" />
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
            Execution Decision Log
          </h2>
          <span className="rounded bg-[#0D0F12] border border-[#222730] px-2 py-0.5 font-mono text-[10px] text-[#9CA3AF] tabular-nums">
            {entries.length} {entries.length === 1 ? 'ENTRY' : 'ENTRIES'} · LOCALSTORAGE
          </span>
          {collapsed ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF]" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-[#9CA3AF]" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onLogCurrent}
            disabled={!canLog}
            className="inline-flex items-center gap-1.5 rounded border border-[#14B8A6]/40 bg-[#14B8A6]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#14B8A6] hover:bg-[#14B8A6]/25 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            Log Decision
          </button>

          <button
            type="button"
            onClick={exportCsv}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[#222730] bg-[#0D0F12] px-2.5 py-1 font-mono text-[11px] text-[#F3F4F6] hover:border-[#14B8A6]/50 disabled:opacity-40"
          >
            <Download className="h-3 w-3 text-[#14B8A6]" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={exportJson}
            disabled={entries.length === 0}
            className="inline-flex items-center gap-1.5 rounded border border-[#222730] bg-[#0D0F12] px-2.5 py-1 font-mono text-[11px] text-[#F3F4F6] hover:border-[#14B8A6]/50 disabled:opacity-40"
          >
            <FileJson className="h-3 w-3 text-[#14B8A6]" />
            Export JSON
          </button>

          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              title="Clear decision log"
              className="inline-flex items-center gap-1 rounded border border-[#222730] bg-[#0D0F12] px-2 py-1 font-mono text-[11px] text-[#9CA3AF] hover:border-[#F43F5E]/50 hover:text-[#F43F5E]"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="p-3">
          {entries.length === 0 ? (
            <div className="rounded border border-dashed border-[#222730] bg-[#0D0F12] px-4 py-4 text-center font-mono text-xs text-[#9CA3AF]">
              No evaluations logged yet. Click{' '}
              <span className="text-[#14B8A6] font-semibold">Log Decision</span>{' '}
              to record the active live markout evaluation.
            </div>
          ) : (
            <div className="max-h-[220px] overflow-auto rounded border border-[#222730]">
              <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                <thead className="sticky top-0 bg-[#0D0F12] text-[10px] uppercase text-[#9CA3AF]">
                  <tr className="border-b border-[#222730]">
                    <th className="px-3 py-2">Timestamp</th>
                    <th className="px-3 py-2">Asset</th>
                    <th className="px-3 py-2 text-right">Size</th>
                    <th className="px-3 py-2 text-right">CoinGecko Ref</th>
                    <th className="px-3 py-2 text-right">Jupiter Impact</th>
                    <th className="px-3 py-2 text-right">Est. Drag</th>
                    <th className="px-3 py-2">Venue</th>
                    <th className="px-3 py-2 text-right">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222730]">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#181C23]/60">
                      <td className="px-3 py-2 text-[#9CA3AF]">
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="px-3 py-2 font-semibold text-[#F3F4F6]">
                        {entry.asset}
                      </td>
                      <td className="px-3 py-2 text-right text-[#F3F4F6]">
                        ${entry.sizeUsd.toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right text-[#9CA3AF]">
                        {entry.refPriceUsd > 0
                          ? entry.refPriceUsd < 0.01
                            ? `$${entry.refPriceUsd.toExponential(2)}`
                            : `$${entry.refPriceUsd.toFixed(4)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-amber-400">
                        {entry.jupiterImpactBps.toFixed(1)} bps
                      </td>
                      <td className="px-3 py-2 text-right text-[#F43F5E]">
                        ${entry.estimatedDragUsd.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-[#9CA3AF] uppercase">
                        {entry.venue}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${verdictBadgeClass(
                            entry.verdict
                          )}`}
                        >
                          {entry.verdict}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
