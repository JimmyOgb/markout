import { NextRequest, NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import { ACTION_HEADERS } from '@/app/actions.json/route';
import { TOKEN_PRESETS, USDC_MINT } from '@/lib/constants';

const JUPITER_V2_URL = 'https://api.jup.ag/swap/v2/order';

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: ACTION_HEADERS });
}

export async function GET(req: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const baseHref = `${origin}/api/actions/size`;

  return NextResponse.json(
    {
      type: 'action',
      icon: `${origin}/favicon.ico`,
      title: 'Markout — Risk-Sized Solana Swap',
      description:
        'Execute a position-sized swap via Jupiter Swap V2 with live Markout LP & slippage telemetry.',
      label: 'Execute Risk-Sized Swap',
      links: {
        actions: [
          {
            type: 'transaction',
            label: 'Swap $100 USDC → JUP',
            href: `${baseHref}?outputMint=${TOKEN_PRESETS[0].mint}&amountUsd=100`,
          },
          {
            type: 'transaction',
            label: 'Swap $500 USDC → NVDAx',
            href: `${baseHref}?outputMint=${TOKEN_PRESETS[2].mint}&amountUsd=500`,
          },
          {
            type: 'transaction',
            label: 'Custom Risk-Sized Swap',
            href: `${baseHref}?outputMint={outputMint}&amountUsd={amountUsd}`,
            parameters: [
              {
                name: 'outputMint',
                label: 'Target Solana Mint (Crypto or xStock)',
                required: true,
                type: 'select',
                options: TOKEN_PRESETS.map((t) => ({
                  label: `${t.symbol} (${t.name})`,
                  value: t.mint,
                })),
              },
              {
                name: 'amountUsd',
                label: 'USDC Amount',
                required: true,
                type: 'number',
              },
            ],
          },
        ],
      },
    },
    { status: 200, headers: ACTION_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.JUPITER_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { message: 'JUPITER_API_KEY is not configured' },
        { status: 500, headers: ACTION_HEADERS }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { account?: string };
    const account = body.account?.trim() ?? '';
    if (!account) {
      return NextResponse.json(
        { message: 'Missing account public key in request body' },
        { status: 400, headers: ACTION_HEADERS }
      );
    }

    try {
      new PublicKey(account);
    } catch {
      return NextResponse.json(
        { message: 'Invalid Solana account public key' },
        { status: 400, headers: ACTION_HEADERS }
      );
    }

    const { searchParams } = new URL(req.url);
    const outputMint = searchParams.get('outputMint')?.trim() || TOKEN_PRESETS[0].mint;
    const amountUsd = Math.max(1, Number(searchParams.get('amountUsd') ?? 100) || 100);
    const amountBaseUnits = Math.round(amountUsd * 1_000_000).toString();

    const params = new URLSearchParams({
      inputMint: USDC_MINT,
      outputMint,
      amount: amountBaseUnits,
      taker: account,
    });

    const res = await fetch(`${JUPITER_V2_URL}?${params.toString()}`, {
      headers: {
        'x-api-key': apiKey,
        accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return NextResponse.json(
        { message: `Jupiter V2 order failed (${res.status}): ${errText.slice(0, 140)}` },
        { status: 400, headers: ACTION_HEADERS }
      );
    }

    const order = (await res.json()) as {
      transaction?: string;
      priceImpactPct?: string;
      outUsdValue?: number;
    };

    if (!order.transaction) {
      return NextResponse.json(
        { message: 'Jupiter V2 did not return a signable transaction for this account/balance' },
        { status: 400, headers: ACTION_HEADERS }
      );
    }

    return NextResponse.json(
      {
        type: 'transaction',
        transaction: order.transaction,
        message: `Markout Risk-Sized Swap: $${amountUsd} USDC (Price Impact: ${Number(order.priceImpactPct ?? 0).toFixed(4)}%)`,
      },
      { status: 200, headers: ACTION_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Action execution failed';
    return NextResponse.json({ message }, { status: 500, headers: ACTION_HEADERS });
  }
}
