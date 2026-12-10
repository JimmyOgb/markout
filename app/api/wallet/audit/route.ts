import { NextRequest, NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import {
  fetchPoolTrades,
  fetchTokenPrices,
  fetchWalletTrades,
  type CgTradeRaw,
} from '@/lib/coingecko';
import { SOL_MINT, USDC_MINT } from '@/lib/constants';

export interface AuditedTrade {
  txHash: string;
  timestamp: string;
  kind: string;
  dex: string;
  poolAddress: string;
  traderAddress: string;
  baseMint: string;
  volumeUsd: number;
  executionPriceUsd: number;
  referencePriceUsd: number;
  markoutBps: number;
  slippageCostUsd: number;
}

const STABLE_MINTS = new Set([
  USDC_MINT,
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB', // USD1
]);

function pickTargetToken(trade: CgTradeRaw['attributes']): {
  mint: string;
  execPrice: number;
} {
  const fromMint = trade.from_token_address;
  const toMint = trade.to_token_address;
  const fromPrice = Number(trade.price_from_in_usd ?? 0);
  const toPrice = Number(trade.price_to_in_usd ?? 0);

  // Prefer the non-stable, non-SOL side so markout measures the target token execution
  if (!STABLE_MINTS.has(toMint) && toMint !== SOL_MINT && toPrice > 0) {
    return { mint: toMint, execPrice: toPrice };
  }
  if (!STABLE_MINTS.has(fromMint) && fromMint !== SOL_MINT && fromPrice > 0) {
    return { mint: fromMint, execPrice: fromPrice };
  }
  if (toPrice > 0) {
    return { mint: toMint, execPrice: toPrice };
  }
  return { mint: fromMint, execPrice: fromPrice };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const walletAddress = searchParams.get('walletAddress')?.trim() ?? '';
    const poolAddress = searchParams.get('poolAddress')?.trim() ?? '';

    if (!walletAddress && !poolAddress) {
      return NextResponse.json(
        { error: 'walletAddress or poolAddress is required' },
        { status: 400 }
      );
    }

    if (walletAddress) {
      try {
        new PublicKey(walletAddress);
      } catch {
        return NextResponse.json({ error: 'Invalid Solana walletAddress' }, { status: 400 });
      }
    }

    if (poolAddress) {
      try {
        new PublicKey(poolAddress);
      } catch {
        return NextResponse.json({ error: 'Invalid Solana poolAddress' }, { status: 400 });
      }
    }

    let source: 'wallet_trades' | 'pool_flow_fallback' = 'wallet_trades';
    let rawTrades: CgTradeRaw[] = [];

    if (walletAddress) {
      rawTrades = await fetchWalletTrades(walletAddress).catch(() => []);
    }

    if (rawTrades.length === 0 && poolAddress) {
      source = 'pool_flow_fallback';
      rawTrades = await fetchPoolTrades(poolAddress);
    }

    const sliced = rawTrades.slice(0, 25);
    const mints = sliced.map((t) => pickTargetToken(t.attributes).mint);
    const prices = await fetchTokenPrices(mints);

    const trades: AuditedTrade[] = [];
    for (const item of sliced) {
      const a = item.attributes;
      const { mint, execPrice } = pickTargetToken(a);
      const refPrice = prices[mint] ?? 0;
      const volumeUsd = Number(a.volume_in_usd ?? 0);

      if (execPrice <= 0 || refPrice <= 0 || volumeUsd <= 0) continue;

      // Positive markoutBps = unfavorable slippage/impact relative to current reference price
      const rawDiff = (execPrice - refPrice) / refPrice;
      const signedDiff = a.kind === 'sell' ? -rawDiff : rawDiff;
      const markoutBps = signedDiff * 10_000;
      const slippageCostUsd = volumeUsd * Math.max(0, signedDiff);

      trades.push({
        txHash: a.tx_hash,
        timestamp: a.block_timestamp,
        kind: a.kind,
        dex: a.pool_dex ?? 'solana-dex',
        poolAddress: a.pool_address ?? poolAddress,
        traderAddress: a.tx_from_address,
        baseMint: mint,
        volumeUsd,
        executionPriceUsd: execPrice,
        referencePriceUsd: refPrice,
        markoutBps: Number(markoutBps.toFixed(2)),
        slippageCostUsd: Number(slippageCostUsd.toFixed(4)),
      });
    }

    const totalAuditedVolumeUsd = trades.reduce((acc, t) => acc + t.volumeUsd, 0);
    const hiddenSlippageUsd = trades.reduce((acc, t) => acc + t.slippageCostUsd, 0);
    const avgMarkoutBps =
      trades.length > 0
        ? trades.reduce((acc, t) => acc + Math.abs(t.markoutBps), 0) / trades.length
        : 0;

    return NextResponse.json({
      walletAddress: walletAddress || null,
      poolAddress: poolAddress || null,
      source,
      tradeCount: trades.length,
      totalAuditedVolumeUsd,
      avgMarkoutBps: Number(avgMarkoutBps.toFixed(2)),
      hiddenSlippageUsd: Number(hiddenSlippageUsd.toFixed(2)),
      trades,
      attribution: 'Data by CoinGecko API',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to audit wallet execution';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
