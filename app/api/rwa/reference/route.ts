import { NextRequest, NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import {
  fetchOnchainTokenSnapshot,
  fetchRwaAsset,
  fetchRwaMarkets,
} from '@/lib/coingecko';
import { TOKEN_PRESETS } from '@/lib/constants';

const MIN_RESERVE_USD = 100_000;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const defaultXstock = TOKEN_PRESETS.find((t) => t.category === 'XSTOCK')!;
    const requestedMint = searchParams.get('mint')?.trim() || defaultXstock.mint;
    const presetMatch = TOKEN_PRESETS.find((t) => t.mint === requestedMint);
    const requestedRwaId =
      searchParams.get('rwaId')?.trim() || presetMatch?.rwaId || 'nvidia';

    try {
      new PublicKey(requestedMint);
    } catch {
      return NextResponse.json({ error: 'Invalid Solana mint' }, { status: 400 });
    }

    const [onchain, rwaMeta, rwaMarkets] = await Promise.all([
      fetchOnchainTokenSnapshot(requestedMint),
      fetchRwaAsset(requestedRwaId).catch(() => null),
      fetchRwaMarkets(30).catch(() => []),
    ]);

    let activeMint = requestedMint;
    let activeSymbol = presetMatch?.symbol ?? rwaMeta?.symbol?.toUpperCase() ?? 'RWA';
    let activeName = presetMatch?.name ?? rwaMeta?.name ?? 'Tokenized Stock';
    let activeRwaId = requestedRwaId;
    let activeOnchain = onchain;
    let fallbackUsed = false;

    // Fallback cleanly to another live Solana xStock if the pool is thin or price missing
    if (activeOnchain.priceUsd <= 0 || activeOnchain.reserveUsd < MIN_RESERVE_USD) {
      const altXstocks = TOKEN_PRESETS.filter(
        (t) => t.category === 'XSTOCK' && t.mint !== requestedMint
      );
      for (const alt of altXstocks) {
        const altSnap = await fetchOnchainTokenSnapshot(alt.mint).catch(() => null);
        if (altSnap && altSnap.priceUsd > 0 && altSnap.reserveUsd >= MIN_RESERVE_USD) {
          activeMint = alt.mint;
          activeSymbol = alt.symbol;
          activeName = alt.name;
          activeRwaId = alt.rwaId ?? activeRwaId;
          activeOnchain = altSnap;
          fallbackUsed = true;
          break;
        }
      }
    }

    const marketMatch = rwaMarkets.find(
      (m) =>
        m.id === activeRwaId ||
        m.symbol?.toLowerCase() === activeSymbol.replace(/x$/i, '').toLowerCase()
    );

    const rwaRefPriceUsd = Number(
      marketMatch?.tokenized_market_data?.current_price ?? 0
    );
    const spreadBps =
      rwaRefPriceUsd > 0 && activeOnchain.priceUsd > 0
        ? ((activeOnchain.priceUsd - rwaRefPriceUsd) / rwaRefPriceUsd) * 10_000
        : 0;

    return NextResponse.json({
      mint: activeMint,
      symbol: activeSymbol,
      name: activeName,
      rwaId: activeRwaId,
      assetType: rwaMeta?.asset_type ?? marketMatch?.asset_type ?? 'stock',
      onchainPriceUsd: activeOnchain.priceUsd,
      onchainReserveUsd: activeOnchain.reserveUsd,
      onchainChange24hPct: activeOnchain.change24hPct,
      rwaRefPriceUsd,
      rwaMarketCapUsd: Number(marketMatch?.tokenized_market_data?.market_cap ?? 0),
      rwaVolume24hUsd: Number(marketMatch?.tokenized_market_data?.total_volume ?? 0),
      spreadBps: Number(spreadBps.toFixed(2)),
      fallbackUsed,
      lastUpdated:
        marketMatch?.tokenized_market_data?.last_updated ??
        rwaMeta?.last_updated ??
        new Date().toISOString(),
      attribution: 'Data by CoinGecko API',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to fetch RWA reference data';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
