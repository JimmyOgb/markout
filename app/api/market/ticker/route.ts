import { NextResponse } from 'next/server';
import { fetchMarketTicker } from '@/lib/coingecko';
import { SOL_MINT, TOKEN_PRESETS } from '@/lib/constants';

export async function GET() {
  try {
    const tokens = [
      { symbol: 'SOL', mint: SOL_MINT, category: 'CRYPTO' as const },
      ...TOKEN_PRESETS.map((t) => ({
        symbol: t.symbol,
        mint: t.mint,
        category: t.category,
      })),
    ];

    const items = await fetchMarketTicker(tokens);
    return NextResponse.json({
      items,
      attribution: 'Data by Coingecko API',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load market ticker';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
