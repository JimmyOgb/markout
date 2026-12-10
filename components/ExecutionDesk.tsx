'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { VersionedTransaction } from '@solana/web3.js';
import type { AnalyzedPool } from '@/lib/lp-math';
import type { AuditedTrade } from '@/app/api/wallet/audit/route';
import { USDC_MINT } from '@/lib/constants';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import { Activity, ArrowRightLeft, Check, Copy, ExternalLink, Search, Zap } from 'lucide-react';

interface WalletAuditResponse {
  walletAddress: string | null;
  poolAddress: string | null;
  source: 'wallet_trades' | 'pool_flow_fallback';
  tradeCount: number;
  totalAuditedVolumeUsd: number;
  avgMarkoutBps: number;
  hiddenSlippageUsd: number;
  trades: AuditedTrade[];
  error?: string;
}

interface JupiterOrderResponse {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct?: string;
  priceImpact?: number;
  inUsdValue?: number;
  outUsdValue?: number;
  router?: string;
  slippageBps?: number;
  prioritizationFeeLamports?: number;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
  transaction?: string;
  error?: string;
}

export interface LiveExecutionMetrics {
  avgMarkoutBps: number | null;
  hiddenSlippageUsd: number | null;
  tradeCount: number | null;
  jupiterImpactPct: number | null;
  jupiterSlippageBps: number | null;
  jupiterRoute: string | null;
}

interface Props {
  tokenAddress: string;
  tokenSymbol: string;
  depositUsd: number;
  selectedPool: AnalyzedPool | null;
  activeTraderAddress: string | null;
  refreshTick: number;
  onLiveMetricsChange?: (metrics: LiveExecutionMetrics) => void;
}

export function ExecutionDesk({
  tokenAddress,
  tokenSymbol,
  depositUsd,
  selectedPool,
  activeTraderAddress,
  refreshTick,
  onLiveMetricsChange,
}: Props) {
  const { publicKey, sendTransaction } = useWallet();
  const { connection } = useConnection();

  const [walletInput, setWalletInput] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditData, setAuditData] = useState<WalletAuditResponse | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [newTxHashes, setNewTxHashes] = useState<Set<string>>(new Set());
  const seenTxHashesRef = useRef<Set<string>>(new Set());
  const [lastAuditAt, setLastAuditAt] = useState<number | null>(null);
  const [secondsAgo, setSecondsAgo] = useState<number>(0);

  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteData, setQuoteData] = useState<JupiterOrderResponse | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [copiedBlink, setCopiedBlink] = useState(false);

  useEffect(() => {
    if (!publicKey) return;
    const id = setTimeout(() => {
      setWalletInput(publicKey.toBase58());
    }, 0);
    return () => clearTimeout(id);
  }, [publicKey]);

  const runAudit = useCallback(
    async (addressToAudit?: string) => {
      const targetWallet = (addressToAudit ?? walletInput).trim();
      const poolAddr = selectedPool?.poolAddress ?? '';
      if (!targetWallet && !poolAddr) return;

      setAuditLoading(true);
      setAuditError(null);
      try {
        const params = new URLSearchParams();
        if (targetWallet) params.set('walletAddress', targetWallet);
        if (poolAddr) params.set('poolAddress', poolAddr);

        const res = await fetch(`/api/wallet/audit?${params.toString()}`);
        const json = (await res.json()) as WalletAuditResponse;
        if (!res.ok) {
          throw new Error(json.error || 'Audit failed');
        }
        const incomingHashes = json.trades.map((t) => t.txHash);
        if (seenTxHashesRef.current.size > 0) {
          const fresh = new Set<string>();
          for (const h of incomingHashes) {
            if (!seenTxHashesRef.current.has(h)) fresh.add(h);
          }
          if (fresh.size > 0) {
            setNewTxHashes(fresh);
            setTimeout(() => setNewTxHashes(new Set()), 2000);
          }
        }
        for (const h of incomingHashes) {
          seenTxHashesRef.current.add(h);
        }
        setAuditData(json);
        setLastAuditAt(Date.now());
        setSecondsAgo(0);
      } catch (e) {
        setAuditError(e instanceof Error ? e.message : 'Failed to audit wallet');
      } finally {
        setAuditLoading(false);
      }
    },
    [walletInput, selectedPool?.poolAddress]
  );

  // Auto-audit pool flow on initial load if no wallet is entered yet
  useEffect(() => {
    if (selectedPool?.poolAddress && !auditData && !walletInput) {
      const id = setTimeout(() => {
        void runAudit('');
      }, 0);
      return () => clearTimeout(id);
    }
  }, [selectedPool?.poolAddress, auditData, walletInput, runAudit]);

  // Live refresh on heartbeat tick
  useEffect(() => {
    if (refreshTick > 0 && (walletInput || selectedPool?.poolAddress)) {
      const id = setTimeout(() => {
        void runAudit();
      }, 0);
      return () => clearTimeout(id);
    }
  }, [refreshTick, walletInput, selectedPool?.poolAddress, runAudit]);

  // Live "Updated Xs ago" ticker
  useEffect(() => {
    if (!lastAuditAt) return;
    const id = setInterval(() => {
      setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastAuditAt) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [lastAuditAt]);

  // Fetch live Jupiter V2 quote whenever token, depositUsd, or refreshTick changes
  useEffect(() => {
    if (!tokenAddress || tokenAddress === USDC_MINT) return;
    let cancelled = false;
    const amountBase = Math.round(Math.max(10, depositUsd) * 1_000_000).toString();

    async function fetchQuote() {
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const params = new URLSearchParams({
          inputMint: USDC_MINT,
          outputMint: tokenAddress,
          amount: amountBase,
        });
        const res = await fetch(`/api/jupiter/quote?${params.toString()}`);
        const json = (await res.json()) as JupiterOrderResponse;
        if (!res.ok) throw new Error(json.error || 'Jupiter V2 quote failed');
        if (!cancelled) setQuoteData(json);
      } catch (e) {
        if (!cancelled) {
          setQuoteError(e instanceof Error ? e.message : 'Quote unavailable');
          setQuoteData(null);
        }
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    }

    fetchQuote();
    return () => {
      cancelled = true;
    };
  }, [tokenAddress, depositUsd, refreshTick]);

  async function handleExecuteSwap() {
    if (!publicKey) {
      setTxStatus('Connect a Solana wallet in the top bar to sign and execute.');
      return;
    }
    setTxStatus('Requesting Jupiter V2 transaction...');
    try {
      const amountBase = Math.round(Math.max(10, depositUsd) * 1_000_000).toString();
      const params = new URLSearchParams({
        inputMint: USDC_MINT,
        outputMint: tokenAddress,
        amount: amountBase,
        taker: publicKey.toBase58(),
      });
      const res = await fetch(`/api/jupiter/quote?${params.toString()}`);
      const json = (await res.json()) as JupiterOrderResponse;
      if (!res.ok || !json.transaction) {
        throw new Error(json.error || 'No signable transaction returned (check USDC balance)');
      }

      const txBuf = Buffer.from(json.transaction, 'base64');
      const tx = VersionedTransaction.deserialize(txBuf);
      const sig = await sendTransaction(tx, connection);
      setTxStatus(`Submitted: ${sig.slice(0, 8)}…${sig.slice(-6)}`);
    } catch (e) {
      setTxStatus(e instanceof Error ? e.message : 'Swap execution cancelled');
    }
  }

  function copyBlinkUrl() {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const blinkUrl = `${origin}/api/actions/size?outputMint=${tokenAddress}&amountUsd=${depositUsd}`;
    navigator.clipboard.writeText(blinkUrl);
    setCopiedBlink(true);
    setTimeout(() => setCopiedBlink(false), 2000);
  }

  const priceImpact = Number(quoteData?.priceImpactPct ?? quoteData?.priceImpact ?? 0);
  const routeLabels =
    quoteData?.routePlan
      ?.map((r) => r.swapInfo?.label)
      .filter(Boolean)
      .join(' → ') || quoteData?.router || 'Jupiter V2';

  useEffect(() => {
    onLiveMetricsChange?.({
      avgMarkoutBps: auditData?.avgMarkoutBps ?? null,
      hiddenSlippageUsd: auditData?.hiddenSlippageUsd ?? null,
      tradeCount: auditData?.tradeCount ?? null,
      jupiterImpactPct: quoteData ? Number(quoteData.priceImpactPct ?? quoteData.priceImpact ?? 0) : null,
      jupiterSlippageBps: quoteData?.slippageBps ?? null,
      jupiterRoute: quoteData ? routeLabels : null,
    });
  }, [auditData, quoteData, routeLabels, onLiveMetricsChange]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Wallet Execution-Quality & Hidden Slippage Audit */}
      <section className="rounded-lg border border-slate-800 bg-[#0D131F] lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-sky-400" />
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
              Wallet Execution-Quality &amp; Markout Audit
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {lastAuditAt && (
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                Updated {secondsAgo}s ago
              </span>
            )}
            <span className="font-mono text-[11px] text-sky-400">
              Data by CoinGecko API
            </span>
          </div>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <input
                type="text"
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                placeholder="Paste Solana wallet address to audit..."
                className="w-full rounded border border-slate-700 bg-[#080C14] px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => runAudit()}
              disabled={auditLoading}
              className="inline-flex items-center gap-1.5 rounded bg-sky-500 px-3 py-2 font-mono text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              {auditLoading ? 'Auditing...' : 'Audit Wallet'}
            </button>
            {activeTraderAddress && (
              <button
                type="button"
                onClick={() => {
                  setWalletInput(activeTraderAddress);
                  runAudit(activeTraderAddress);
                }}
                className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 font-mono text-xs text-emerald-400 hover:bg-emerald-500/20"
              >
                <Zap className="h-3.5 w-3.5" />
                Audit Active Pool Flow
              </button>
            )}
          </div>

          {auditError && (
            <div className="rounded border border-red-500/30 bg-red-500/10 px-3 py-2 font-mono text-xs text-red-400">
              {auditError}
            </div>
          )}

          {auditData && (
            <>
              {/* Elevated Headline KPI Card: Total Hidden Slippage Cost ($) */}
              <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#F43F5E]">
                      Total Hidden Slippage Cost ($)
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold text-[#F3F4F6] tabular-nums">
                      ${auditData.hiddenSlippageUsd.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-[#9CA3AF] tabular-nums space-y-0.5">
                    <div>
                      <span className="text-[#F3F4F6] font-semibold">
                        {auditData.tradeCount}
                      </span>{' '}
                      historical fills audited (
                      {auditData.source === 'wallet_trades' ? 'Wallet History' : 'Pool Flow'})
                    </div>
                    <div>
                      Assumptions: Fill price vs. live CoinGecko spot · Signed markout drag
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded border border-slate-800 bg-[#080C14] p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-400">
                    Audited Volume
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                    ${auditData.totalAuditedVolumeUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                    {auditData.tradeCount} trades ({auditData.source === 'wallet_trades' ? 'Wallet' : 'Pool Flow'})
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-[#080C14] p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-400">
                    Markout vs. Live Spot (bps)
                  </div>
                  <div
                    className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                      auditData.avgMarkoutBps > 50 ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    {auditData.avgMarkoutBps.toFixed(1)} bps
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                    vs. CoinGecko ref price
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-[#080C14] p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-400">
                    Avg Drag / Trade
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold text-red-400 tabular-nums">
                    ${auditData.tradeCount > 0 ? (auditData.hiddenSlippageUsd / auditData.tradeCount).toFixed(2) : '0.00'}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                    Per audited swap fill
                  </div>
                </div>
              </div>

              <div className="max-h-[240px] overflow-auto rounded border border-slate-800">
                <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                  <thead className="sticky top-0 bg-[#0A0F1A] text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Side / DEX</th>
                      <th className="px-2 py-2 text-right">Volume</th>
                      <th className="px-2 py-2 text-right">Exec Price</th>
                      <th className="px-2 py-2 text-right">Ref Price</th>
                      <th className="px-2 py-2 text-right">Markout vs. Spot</th>
                      <th className="px-3 py-2 text-right">Tx</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {auditData.trades.slice(0, 12).map((t) => (
                      <tr
                        key={t.txHash}
                        className={`transition-colors duration-500 ${
                          newTxHashes.has(t.txHash)
                            ? 'bg-emerald-500/20'
                            : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="px-3 py-2">
                          <span
                            className={`uppercase font-semibold ${
                              t.kind === 'buy' ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {t.kind}
                          </span>
                          <span className="ml-1.5 text-slate-400">{t.dex}</span>
                        </td>
                        <td className="px-2 py-2 text-right text-slate-200">
                          ${t.volumeUsd.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-right text-slate-300">
                          ${t.executionPriceUsd < 0.01 ? t.executionPriceUsd.toExponential(2) : t.executionPriceUsd.toFixed(4)}
                        </td>
                        <td className="px-2 py-2 text-right text-slate-400">
                          ${t.referencePriceUsd < 0.01 ? t.referencePriceUsd.toExponential(2) : t.referencePriceUsd.toFixed(4)}
                        </td>
                        <td
                          className={`px-2 py-2 text-right font-semibold ${
                            t.markoutBps > 30 ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {t.markoutBps > 0 ? '+' : ''}
                          {t.markoutBps.toFixed(1)} bps
                        </td>
                        <td className="px-3 py-2 text-right">
                          <a
                            href={`https://solscan.io/tx/${t.txHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                          >
                            {t.txHash.slice(0, 4)}…
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Right: Risk-Sized Position Impact & Jupiter V2 Execution */}
      <section className="rounded-lg border border-slate-800 bg-[#0D131F] lg:col-span-5">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-emerald-400" />
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
              Jupiter V2 Execution &amp; Size Impact
            </h2>
          </div>
          <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
            SOLANA BLINK v2.1.3
          </span>
        </div>

        <div className="p-4 space-y-4 font-mono text-xs">
          {/* Pool share sizing check */}
          <div className="rounded border border-slate-800 bg-[#080C14] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Target Allocation</span>
              <span className="font-semibold text-slate-100 tabular-nums">
                ${depositUsd.toLocaleString()} USDC → {tokenSymbol}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Position Share of Selected Pool</span>
              <span
                className={`font-semibold tabular-nums ${
                  (selectedPool?.positionShareOfPoolPct ?? 0) > 25
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {selectedPool ? `${selectedPool.positionShareOfPoolPct.toFixed(4)}%` : '—'}
              </span>
            </div>
          </div>

          {/* Live Jupiter V2 Quote */}
          <div className="rounded border border-slate-800 bg-[#080C14] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] uppercase text-slate-400">
              <span>Live Jupiter Swap V2 Quote</span>
              {quoteLoading && <span className="text-sky-400">Refreshing...</span>}
            </div>

            {quoteError ? (
              <div className="text-red-400">{quoteError}</div>
            ) : quoteData ? (
              <div className="space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Expected Output Value</span>
                  <AnimatedNumber
                    value={Number(quoteData.outUsdValue ?? 0)}
                    className="text-slate-100 font-semibold"
                    formatter={(v) =>
                      `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                    }
                  />
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Live Price Impact</span>
                  <span
                    className={`font-semibold ${
                      Math.abs(priceImpact) > 1 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {priceImpact.toFixed(4)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Route</span>
                  <span className="text-sky-400 text-right max-w-[200px] truncate">
                    {routeLabels}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Priority Fee</span>
                  <span className="text-slate-300">
                    {quoteData.prioritizationFeeLamports ?? 0} lamports
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-slate-500">Fetching live Jupiter V2 order...</div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleExecuteSwap}
              className="w-full rounded bg-emerald-500 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 hover:bg-emerald-400 transition-colors"
            >
              {publicKey
                ? `Execute $${depositUsd.toLocaleString()} Risk-Sized Swap`
                : 'Connect Wallet to Execute Swap'}
            </button>

            <button
              type="button"
              onClick={copyBlinkUrl}
              className="inline-flex w-full items-center justify-center gap-2 rounded border border-slate-700 bg-[#080C14] py-2 font-mono text-xs text-sky-400 hover:border-sky-500/50"
            >
              {copiedBlink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedBlink ? 'Copied Solana Blink URL!' : 'Copy Solana Action / Blink URL'}
            </button>
          </div>

          {txStatus && (
            <div className="rounded border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-300">
              {txStatus}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
