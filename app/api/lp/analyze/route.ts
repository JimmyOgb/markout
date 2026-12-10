import { NextRequest, NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import {
  fetchPoolLiquidityEvents,
  fetchPoolOhlcv,
  fetchPoolTrades,
  fetchTokenPools,
  fetchTokenPrices,
} from '@/lib/coingecko';
import {
  analyzePool,
  buildPayoffCurve,
  computeVolatilityMetrics,
  sortPoolsByRiskAdjustedCarry,
} from '@/lib/lp-math';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const tokenAddress = searchParams.get('tokenAddress')?.trim() ?? '';
    const depositUsd = Math.max(10, Number(searchParams.get('depositUsd') ?? 5000) || 5000);
    const horizonDays = Math.max(1, Math.min(365, Number(searchParams.get('horizonDays') ?? 14) || 14));
    const rangePct = Math.max(1, Math.min(100, Number(searchParams.get('rangePct') ?? 15) || 15));

    if (!tokenAddress) {
      return NextResponse.json({ error: 'tokenAddress is required' }, { status: 400 });
    }

    try {
      new PublicKey(tokenAddress);
    } catch {
      return NextResponse.json({ error: 'Invalid Solana tokenAddress' }, { status: 400 });
    }

    const rawPools = await fetchTokenPools(tokenAddress);
    if (rawPools.length === 0) {
      return NextResponse.json(
        { error: 'No Solana liquidity pools found for this token on CoinGecko Onchain' },
        { status: 404 }
      );
    }

    // Sort raw pools by reserve USD descending to pick primary liquidity venue for OHLCV
    const sortedByReserve = [...rawPools].sort(
      (a, b) => Number(b.attributes.reserve_in_usd ?? 0) - Number(a.attributes.reserve_in_usd ?? 0)
    );
    const topPoolAddress = sortedByReserve[0].attributes.address;

    const [ohlcvList, liquidityEvents, recentTrades, tokenPrices] = await Promise.all([
      fetchPoolOhlcv(topPoolAddress, 30),
      fetchPoolLiquidityEvents(topPoolAddress, 20),
      fetchPoolTrades(topPoolAddress).catch(() => []),
      fetchTokenPrices([tokenAddress]).catch(() => ({} as Record<string, number>)),
    ]);

    const volatility = computeVolatilityMetrics(ohlcvList);

    const pools = sortPoolsByRiskAdjustedCarry(
      rawPools.map((p) => analyzePool(p, depositUsd, horizonDays, rangePct, volatility))
    );

    const bestPool = pools[0];
    const payoffCurve = buildPayoffCurve(depositUsd, bestPool.grossFeeUsd, rangePct);
    const referencePriceUsd =
      tokenPrices[tokenAddress] ?? bestPool.baseTokenPriceUsd ?? 0;

    // Pick top live pool per core Solana DEX (Raydium, Orca, Meteora) for side-by-side same-pair comparison
    const targetDexes = ['raydium', 'orca', 'meteora'] as const;
    const samePairVenues = targetDexes
      .map((dexKey) => {
        const matching = pools.filter((p) => p.dex.toLowerCase().includes(dexKey));
        if (matching.length === 0) return null;
        return matching.sort((a, b) => b.netPnlUsd - a.netPnlUsd)[0];
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const activeTraderAddress =
      recentTrades.find((t) => t.attributes?.tx_from_address)?.attributes.tx_from_address ?? null;

    return NextResponse.json({
      tokenAddress,
      depositUsd,
      horizonDays,
      rangePct,
      referencePriceUsd,
      topPoolAddress,
      activeTraderAddress,
      volatility,
      liquidityEvents,
      pools,
      samePairVenues,
      payoffCurve,
      attribution: 'Data by CoinGecko API',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to analyze LP positions';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
