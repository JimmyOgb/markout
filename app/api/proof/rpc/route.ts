import { NextResponse } from 'next/server';

const FALLBACK_RPCS = [
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
];

function sanitizeRpcDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return 'Solana Mainnet RPC';
  }
}

async function rpcCall<T>(url: string, method: string): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params: [{ commitment: 'confirmed' }],
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${sanitizeRpcDisplay(url)}`);
  }

  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error || json.result === undefined) {
    throw new Error(json.error?.message || `Invalid RPC response from ${sanitizeRpcDisplay(url)}`);
  }

  return json.result;
}

export async function GET() {
  const configured =
    process.env.SOLANA_RPC_URL?.trim() ||
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
    '';

  const candidates = Array.from(
    new Set([configured, ...FALLBACK_RPCS].filter(Boolean))
  );

  let lastError = 'Solana RPC unreachable';
  for (const rpcUrl of candidates) {
    const started = Date.now();
    try {
      const [slot, blockHeight] = await Promise.all([
        rpcCall<number>(rpcUrl, 'getSlot'),
        rpcCall<number>(rpcUrl, 'getBlockHeight'),
      ]);
      const latencyMs = Date.now() - started;

      return NextResponse.json(
        {
          ok: true,
          endpoint: sanitizeRpcDisplay(rpcUrl),
          slot: Number(slot),
          blockHeight: Number(blockHeight),
          latencyMs,
        },
        {
          headers: { 'Cache-Control': 'no-store' },
        }
      );
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Solana RPC unreachable';
    }
  }

  return NextResponse.json(
    {
      ok: false,
      endpoint: sanitizeRpcDisplay(candidates[0] ?? FALLBACK_RPCS[0]),
      slot: null,
      blockHeight: null,
      latencyMs: null,
      error: lastError,
    },
    { status: 502, headers: { 'Cache-Control': 'no-store' } }
  );
}
