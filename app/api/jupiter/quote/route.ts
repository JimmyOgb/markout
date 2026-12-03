import { NextRequest, NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import { getOrFetch } from '@/lib/cache';

const JUPITER_V2_URL = 'https://api.jup.ag/swap/v2/order';

export async function GET(req: NextRequest) {
  try {
    const apiKey = process.env.JUPITER_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'JUPITER_API_KEY is not configured' }, { status: 500 });
    }

    const { searchParams } = new URL(req.url);
    const inputMint = searchParams.get('inputMint')?.trim() ?? '';
    const outputMint = searchParams.get('outputMint')?.trim() ?? '';
    const amount = searchParams.get('amount')?.trim() ?? '';
    const taker = searchParams.get('taker')?.trim() ?? '';

    if (!inputMint || !outputMint || !amount) {
      return NextResponse.json(
        { error: 'inputMint, outputMint, and amount are required' },
        { status: 400 }
      );
    }

    try {
      new PublicKey(inputMint);
      new PublicKey(outputMint);
      if (taker) new PublicKey(taker);
    } catch {
      return NextResponse.json({ error: 'Invalid Solana public key parameter' }, { status: 400 });
    }

    const params = new URLSearchParams({ inputMint, outputMint, amount });
    if (taker) params.set('taker', taker);

    const cacheKey = `jup:${params.toString()}`;
    const { data, cached } = await getOrFetch(cacheKey, 30_000, async () => {
      const res = await fetch(`${JUPITER_V2_URL}?${params.toString()}`, {
        headers: {
          'x-api-key': apiKey,
          accept: 'application/json',
        },
        cache: 'no-store',
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Jupiter Swap V2 ${res.status}: ${text.slice(0, 200)}`);
      }
      return res.json();
    });

    return NextResponse.json({
      ...data,
      cached,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch Jupiter V2 quote';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
