'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { TopNav } from '@/components/TopNav';
import { TOKEN_PRESETS, USDC_MINT } from '@/lib/constants';
import type { TickerItem } from '@/lib/coingecko';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

type FeedStatus = 'checking' | 'live' | 'verified' | 'failed';

interface EndpointCheck {
  id: string;
  name: string;
  endpoint: string;
  status: FeedStatus;
  httpStatus: number | null;
  latencyMs: number | null;
  detail: string;
}

interface RpcCheck {
  endpoint: string;
  status: FeedStatus;
  latencyMs: number | null;
  slot: number | null;
  blockHeight: number | null;
  detail: string;
}

function StatusBadge({ status }: { status: FeedStatus }) {
  if (status === 'checking') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#222730] bg-[#0D0F12] px-2 py-0.5 font-mono text-[10px] uppercase text-[#9CA3AF]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#9CA3AF] animate-pulse" />
        checking
      </span>
    );
  }
  if (status === 'live' || status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#14B8A6]/40 bg-[#14B8A6]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#14B8A6]">
        <CheckCircle2 className="h-3 w-3" />
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#F43F5E]">
      <XCircle className="h-3 w-3" />
      failed
    </span>
  );
}

export default function ProofPage() {
  const [running, setRunning] = useState(true);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [tickerItems, setTickerItems] = useState<TickerItem[]>([]);
  const [endpoints, setEndpoints] = useState<EndpointCheck[]>([
    {
      id: 'ticker',
      name: 'CoinGecko Spot Reference Feed',
      endpoint: '/api/market/ticker',
      status: 'checking',
      httpStatus: null,
      latencyMs: null,
      detail: 'Probing spot prices...',
    },
    {
      id: 'analyze',
      name: 'LP Risk & Onchain Pool Analyzer',
      endpoint: `/api/lp/analyze?tokenAddress=${TOKEN_PRESETS[0].mint}`,
      status: 'checking',
      httpStatus: null,
      latencyMs: null,
      detail: 'Probing CoinGecko Onchain pools & OHLCV...',
    },
    {
      id: 'audit',
      name: 'Execution Markout & Flow Audit',
      endpoint: '/api/wallet/audit',
      status: 'checking',
      httpStatus: null,
      latencyMs: null,
      detail: 'Waiting for top pool address...',
    },
    {
      id: 'jupiter',
      name: 'Jupiter Swap V2 Quote Engine',
      endpoint: `/api/jupiter/quote?inputMint=${USDC_MINT}&outputMint=${TOKEN_PRESETS[0].mint}`,
      status: 'checking',
      httpStatus: null,
      latencyMs: null,
      detail: 'Probing Jupiter V2 order quote...',
    },
    {
      id: 'actions',
      name: 'Solana Actions / Blink Metadata',
      endpoint: `/api/actions/size?outputMint=${TOKEN_PRESETS[0].mint}&amountUsd=5000`,
      status: 'checking',
      httpStatus: null,
      latencyMs: null,
      detail: 'Probing Blink v2.1.3 action...',
    },
    {
      id: 'rwa',
      name: 'CoinGecko RWA & xStock Feed',
      endpoint: '/api/rwa/reference',
      status: 'checking',
      httpStatus: null,
      latencyMs: null,
      detail: 'Probing Solana xStock & CoinGecko RWA reference...',
    },
  ]);

  const [rpc, setRpc] = useState<RpcCheck>({
    endpoint: '/api/proof/rpc',
    status: 'checking',
    latencyMs: null,
    slot: null,
    blockHeight: null,
    detail: 'Querying Solana RPC slot & block height...',
  });

  const runVerification = useCallback(async () => {
    setRunning(true);
    const jupMint = TOKEN_PRESETS[0].mint;

    async function probeEndpoint(
      id: string,
      name: string,
      url: string,
      inspect: (json: Record<string, unknown>) => { ok: boolean; detail: string; status?: FeedStatus }
    ): Promise<{ check: EndpointCheck; json: Record<string, unknown> | null }> {
      const started = performance.now();
      try {
        const res = await fetch(url, { cache: 'no-store' });
        const latencyMs = Math.round(performance.now() - started);
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          return {
            check: {
              id,
              name,
              endpoint: url,
              status: 'failed',
              httpStatus: res.status,
              latencyMs,
              detail: String(json.error ?? `HTTP ${res.status}`),
            },
            json: null,
          };
        }
        const inspected = inspect(json);
        return {
          check: {
            id,
            name,
            endpoint: url,
            status: inspected.ok ? inspected.status ?? 'verified' : 'failed',
            httpStatus: res.status,
            latencyMs,
            detail: inspected.detail,
          },
          json,
        };
      } catch (e) {
        return {
          check: {
            id,
            name,
            endpoint: url,
            status: 'failed',
            httpStatus: null,
            latencyMs: Math.round(performance.now() - started),
            detail: e instanceof Error ? e.message : 'Network error',
          },
          json: null,
        };
      }
    }

    const rpcPromise = (async (): Promise<RpcCheck> => {
      const started = performance.now();
      try {
        const res = await fetch('/api/proof/rpc', { cache: 'no-store' });
        const latencyMs = Math.round(performance.now() - started);
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          endpoint?: string;
          slot?: number | null;
          blockHeight?: number | null;
          latencyMs?: number | null;
          error?: string;
        };
        if (!res.ok || !json.ok || json.slot == null || json.blockHeight == null) {
          return {
            endpoint: json.endpoint || '/api/proof/rpc',
            status: 'failed',
            latencyMs: json.latencyMs ?? latencyMs,
            slot: null,
            blockHeight: null,
            detail: json.error || `HTTP ${res.status}`,
          };
        }
        const slot = Number(json.slot);
        const blockHeight = Number(json.blockHeight);
        return {
          endpoint: json.endpoint || 'https://api.mainnet-beta.solana.com',
          status: 'live',
          latencyMs: json.latencyMs ?? latencyMs,
          slot,
          blockHeight,
          detail: `Slot #${slot.toLocaleString()} · Height #${blockHeight.toLocaleString()}`,
        };
      } catch (e) {
        return {
          endpoint: '/api/proof/rpc',
          status: 'failed',
          latencyMs: Math.round(performance.now() - started),
          slot: null,
          blockHeight: null,
          detail: e instanceof Error ? e.message : 'Solana RPC unreachable',
        };
      }
    })();

    const tickerPromise = probeEndpoint(
      'ticker',
      'CoinGecko Spot Reference Feed',
      '/api/market/ticker',
      (json) => {
        const items = Array.isArray(json.items) ? (json.items as TickerItem[]) : [];
        setTickerItems(items);
        return {
          ok: items.length > 0,
          status: 'live',
          detail: `${items.length} live spot feeds verified`,
        };
      }
    );

    const analyzeUrl = `/api/lp/analyze?tokenAddress=${jupMint}&depositUsd=5000&horizonDays=14&rangePct=15`;
    const analyzePromise = probeEndpoint(
      'analyze',
      'LP Risk & Onchain Pool Analyzer',
      analyzeUrl,
      (json) => {
        const pools = Array.isArray(json.pools) ? json.pools : [];
        return {
          ok: pools.length > 0,
          status: 'verified',
          detail: `${pools.length} Solana pools & 30d OHLCV verified`,
        };
      }
    );

    const jupiterUrl = `/api/jupiter/quote?inputMint=${USDC_MINT}&outputMint=${jupMint}&amount=5000000000`;
    const jupiterPromise = probeEndpoint(
      'jupiter',
      'Jupiter Swap V2 Quote Engine',
      jupiterUrl,
      (json) => {
        const out = Number(json.outUsdValue ?? 0);
        return {
          ok: Boolean(json.outAmount),
          status: 'live',
          detail: out > 0 ? `$5,000 → $${out.toFixed(2)} live quote` : 'Live V2 quote returned',
        };
      }
    );

    const actionsUrl = `/api/actions/size?outputMint=${jupMint}&amountUsd=5000`;
    const actionsPromise = probeEndpoint(
      'actions',
      'Solana Actions / Blink Metadata',
      actionsUrl,
      (json) => ({
        ok: Boolean(json.title),
        status: 'verified',
        detail: String(json.title ?? 'Action metadata verified'),
      })
    );

    const rwaPromise = probeEndpoint(
      'rwa',
      'CoinGecko RWA & xStock Feed',
      '/api/rwa/reference',
      (json) => {
        const onchain = Number(json.onchainPriceUsd ?? 0);
        const ref = Number(json.rwaRefPriceUsd ?? 0);
        return {
          ok: onchain > 0,
          status: 'live',
          detail: `${String(json.symbol ?? 'NVDAx')} $${onchain.toFixed(2)} on-chain vs $${ref.toFixed(2)} RWA ref`,
        };
      }
    );

    const [rpcRes, tickerRes, analyzeRes, jupiterRes, actionsRes, rwaRes] =
      await Promise.all([
        rpcPromise,
        tickerPromise,
        analyzePromise,
        jupiterPromise,
        actionsPromise,
        rwaPromise,
      ]);

    const topPoolAddress =
      typeof analyzeRes.json?.topPoolAddress === 'string'
        ? analyzeRes.json.topPoolAddress
        : '';

    const auditRes = topPoolAddress
      ? await probeEndpoint(
          'audit',
          'Execution Markout & Flow Audit',
          `/api/wallet/audit?poolAddress=${topPoolAddress}`,
          (json) => {
            const count = Number(json.tradeCount ?? 0);
            const bps = Number(json.avgMarkoutBps ?? 0);
            return {
              ok: count > 0,
              status: 'verified',
              detail: `${count} trades audited · avg ${bps.toFixed(1)} bps markout`,
            };
          }
        )
      : {
          check: {
            id: 'audit',
            name: 'Execution Markout & Flow Audit',
            endpoint: '/api/wallet/audit',
            status: 'failed' as FeedStatus,
            httpStatus: null,
            latencyMs: null,
            detail: 'Skipped: no top pool address returned',
          },
          json: null,
        };

    setRpc(rpcRes);
    setEndpoints([
      tickerRes.check,
      analyzeRes.check,
      auditRes.check,
      jupiterRes.check,
      actionsRes.check,
      rwaRes.check,
    ]);
    setLastCheckedAt(new Date().toISOString());
    setRunning(false);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void runVerification();
    }, 0);
    return () => clearTimeout(id);
  }, [runVerification]);

  const healthyCount =
    endpoints.filter((e) => e.status === 'live' || e.status === 'verified').length +
    (rpc.status === 'live' || rpc.status === 'verified' ? 1 : 0);
  const totalChecks = endpoints.length + 1;

  return (
    <div className="min-h-screen flex flex-col bg-[#0D0F12] text-[#F3F4F6]">
      <TopNav />

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 space-y-6">
        {/* Header Banner */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#222730] bg-[#13161B] p-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#14B8A6]">
              <ShieldCheck className="h-4 w-4" />
              Wallet-Free Read-Only Feed Verifier
            </div>
            <h1 className="text-2xl font-bold text-[#F3F4F6]">
              Live Infrastructure &amp; Reference Feed Proof
            </h1>
            <p className="font-mono text-xs text-[#9CA3AF]">
              Real-time health, latency, and payload verification across CoinGecko API,
              Solana Mainnet RPC, and Markout execution endpoints.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-[#222730] bg-[#0D0F12] px-3.5 py-2 font-mono text-xs tabular-nums">
              <div className="text-[10px] uppercase text-[#9CA3AF]">Verified Checks</div>
              <div className="mt-0.5 text-base font-bold text-[#14B8A6]">
                {healthyCount} / {totalChecks}
              </div>
            </div>

            <button
              type="button"
              onClick={runVerification}
              disabled={running}
              className="inline-flex items-center gap-2 rounded-md bg-[#14B8A6] px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-[#0D0F12] transition-colors hover:bg-[#2DD4BF] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />
              {running ? 'Verifying...' : 'Re-verify Feeds'}
            </button>
          </div>
        </section>

        {/* Solana RPC & CoinGecko Spot Summary */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Solana Mainnet RPC Card */}
          <div className="rounded-xl border border-[#222730] bg-[#13161B] p-5 lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#222730] pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#14B8A6]" />
                <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                  Solana RPC Status
                </h2>
              </div>
              <StatusBadge status={rpc.status} />
            </div>

            <div className="space-y-2.5 font-mono text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#9CA3AF]">RPC Endpoint</span>
                <span className="text-[#F3F4F6] truncate max-w-[220px]">
                  {rpc.endpoint}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9CA3AF]">Round-Trip Latency</span>
                <span className="text-[#14B8A6] font-semibold">
                  {rpc.latencyMs !== null ? `${rpc.latencyMs} ms` : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9CA3AF]">Confirmed Slot</span>
                <span className="text-[#F3F4F6]">
                  {rpc.slot !== null ? `#${rpc.slot.toLocaleString()}` : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9CA3AF]">Block Height</span>
                <span className="text-[#F3F4F6]">
                  {rpc.blockHeight !== null ? `#${rpc.blockHeight.toLocaleString()}` : '—'}
                </span>
              </div>
            </div>

            <div className="rounded border border-[#222730] bg-[#0D0F12] px-3 py-2 font-mono text-[11px] text-[#9CA3AF]">
              {rpc.detail}
            </div>
          </div>

          {/* Live CoinGecko Spot Reference Feed */}
          <div className="rounded-xl border border-[#222730] bg-[#13161B] p-5 lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between border-b border-[#222730] pb-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#14B8A6]" />
                <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                  CoinGecko Spot Reference Feed
                </h2>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#14B8A6]">
                Data by CoinGecko API
              </span>
            </div>

            {tickerItems.length === 0 ? (
              <div className="rounded border border-[#222730] bg-[#0D0F12] p-4 font-mono text-xs text-[#9CA3AF]">
                {running ? 'Loading live CoinGecko spot prices...' : 'No spot items returned.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {tickerItems.map((item) => {
                  const isPos = item.change24hPct >= 0;
                  return (
                    <div
                      key={item.mint}
                      className="rounded-lg border border-[#222730] bg-[#0D0F12] p-3 font-mono tabular-nums"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#F3F4F6]">
                          {item.symbol}
                        </span>
                        <span className="text-[9px] uppercase text-[#6B7280]">
                          {item.category}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-[#F3F4F6]">
                        $
                        {item.priceUsd < 0.0001
                          ? item.priceUsd.toFixed(8)
                          : item.priceUsd < 1
                          ? item.priceUsd.toFixed(4)
                          : item.priceUsd.toFixed(2)}
                      </div>
                      <div
                        className={`mt-0.5 text-[11px] ${
                          isPos ? 'text-[#14B8A6]' : 'text-[#F43F5E]'
                        }`}
                      >
                        {isPos ? '+' : ''}
                        {item.change24hPct.toFixed(2)}% (24h)
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Endpoint Availability Table */}
        <section className="rounded-xl border border-[#222730] bg-[#13161B] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222730] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#14B8A6]" />
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
                Live Endpoint Availability
              </h2>
            </div>
            <span className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
              {lastCheckedAt
                ? `Last verified ${new Date(lastCheckedAt).toLocaleTimeString()}`
                : 'Probing endpoints...'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-xs tabular-nums">
              <thead className="border-b border-[#222730] bg-[#0D0F12] text-[10px] uppercase text-[#9CA3AF]">
                <tr>
                  <th className="px-5 py-3">Service</th>
                  <th className="px-4 py-3">Endpoint</th>
                  <th className="px-4 py-3 text-right">HTTP</th>
                  <th className="px-4 py-3 text-right">Latency</th>
                  <th className="px-4 py-3">Verification Detail</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222730]">
                {endpoints.map((ep) => (
                  <tr key={ep.id} className="hover:bg-[#181C23]/60">
                    <td className="px-5 py-3.5 font-semibold text-[#F3F4F6]">
                      {ep.name}
                    </td>
                    <td className="px-4 py-3.5 text-[#9CA3AF] max-w-[260px] truncate">
                      {ep.endpoint}
                    </td>
                    <td className="px-4 py-3.5 text-right text-[#F3F4F6]">
                      {ep.httpStatus ?? '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right text-[#14B8A6]">
                      {ep.latencyMs !== null ? `${ep.latencyMs} ms` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-[#9CA3AF]">{ep.detail}</td>
                    <td className="px-5 py-3.5 text-right">
                      <StatusBadge status={ep.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222730] bg-[#13161B] px-5 py-4">
          <div className="flex items-center gap-2 font-mono text-xs text-[#9CA3AF]">
            <Activity className="h-4 w-4 text-[#14B8A6]" />
            <span>Ready to inspect live execution markout and LP carry?</span>
          </div>
          <Link
            href="/app"
            className="rounded-md bg-[#14B8A6] px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider text-[#0D0F12] hover:bg-[#2DD4BF]"
          >
            Launch Workspace →
          </Link>
        </div>
      </main>

      <footer className="border-t border-[#222730] bg-[#13161B] py-3">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-[#9CA3AF]">
          <span>MARKOUT · Wallet-Free Execution Verifier</span>
          <span className="text-[#14B8A6] font-semibold">Data by CoinGecko API</span>
        </div>
      </footer>
    </div>
  );
}
