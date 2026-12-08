import { getOrFetch } from './cache';

const COINGECKO_BASE = 'https://pro-api.coingecko.com/api/v3';
const CACHE_TTL_MS = 45_000; // 45s server-side cache (30-60s policy)

function getHeaders(): HeadersInit {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    throw new Error('COINGECKO_API_KEY is not configured');
  }
  return {
    'x-cg-pro-api-key': apiKey,
    accept: 'application/json',
  };
}

async function cgFetch<T>(path: string, ttlMs = CACHE_TTL_MS): Promise<T> {
  const url = `${COINGECKO_BASE}${path}`;
  const { data } = await getOrFetch<T>(`cg:${path}`, ttlMs, async () => {
    const res = await fetch(url, {
      headers: getHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`CoinGecko API ${res.status} on ${path}: ${text.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  });
  return data;
}

export interface CgPoolRaw {
  id: string;
  type: string;
  attributes: {
    address: string;
    name: string;
    pool_created_at: string | null;
    base_token_price_usd: string | null;
    quote_token_price_usd: string | null;
    token_price_usd: string | null;
    reserve_in_usd: string | null;
    volume_usd?: {
      m5?: string;
      h1?: string;
      h6?: string;
      h24?: string;
    };
    price_change_percentage?: {
      h24?: string;
    };
    transactions?: {
      h24?: {
        buys?: number;
        sells?: number;
        buyers?: number;
        sellers?: number;
      };
    };
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

export interface CgTradeRaw {
  id: string;
  type: string;
  attributes: {
    pool_address?: string;
    pool_dex?: string;
    block_number: number;
    block_timestamp: string;
    tx_hash: string;
    tx_from_address: string;
    kind: 'buy' | 'sell' | string;
    from_token_address: string;
    to_token_address: string;
    from_token_amount: string;
    to_token_amount: string;
    price_from_in_usd: string;
    price_to_in_usd: string;
    volume_in_usd: string;
    is_anomalous?: boolean;
  };
}

export async function fetchTokenPools(tokenAddress: string): Promise<CgPoolRaw[]> {
  const res = await cgFetch<{ data: CgPoolRaw[] }>(
    `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools`
  );
  return res.data ?? [];
}

export async function fetchPoolOhlcv(poolAddress: string, limit = 30): Promise<number[][]> {
  const res = await cgFetch<{
    data?: { attributes?: { ohlcv_list?: number[][] } };
  }>(`/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/day?limit=${limit}`);
  return res.data?.attributes?.ohlcv_list ?? [];
}

export async function fetchPoolLiquidityEvents(
  poolAddress: string,
  limit = 20
): Promise<{ events: unknown[]; supported: boolean; note?: string }> {
  const path = `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/liquidity_events?limit=${limit}`;
  const { data } = await getOrFetch(
    `cg:${path}`,
    CACHE_TTL_MS,
    async () => {
      const res = await fetch(`${COINGECKO_BASE}${path}`, {
        headers: getHeaders(),
        cache: 'no-store',
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        return {
          events: [],
          supported: false,
          note: body.includes('not tracked')
            ? 'Liquidity events are not tracked for this Solana DEX by CoinGecko'
            : `Liquidity events unavailable (HTTP ${res.status})`,
        };
      }
      const json = (await res.json()) as { data?: unknown[] };
      return { events: json.data ?? [], supported: true };
    }
  );
  return data;
}

export async function fetchPoolTrades(poolAddress: string): Promise<CgTradeRaw[]> {
  const res = await cgFetch<{ data: CgTradeRaw[] }>(
    `/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades`
  );
  return res.data ?? [];
}

export async function fetchWalletTrades(walletAddress: string): Promise<CgTradeRaw[]> {
  const res = await cgFetch<{ data: CgTradeRaw[] }>(
    `/onchain/networks/solana/wallets/${encodeURIComponent(walletAddress)}/trades`
  );
  return res.data ?? [];
}

export async function fetchTokenPrices(addresses: string[]): Promise<Record<string, number>> {
  const unique = Array.from(new Set(addresses.filter(Boolean)));
  if (unique.length === 0) return {};
  const joined = unique.map((a) => encodeURIComponent(a)).join(',');
  const res = await cgFetch<{
    data?: { attributes?: { token_prices?: Record<string, string | null> } };
  }>(`/onchain/simple/networks/solana/token_price/${joined}`);

  const raw = res.data?.attributes?.token_prices ?? {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const parsed = v ? Number(v) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      out[k] = parsed;
    }
  }
  return out;
}

export interface TickerItem {
  symbol: string;
  mint: string;
  category: 'CRYPTO' | 'XSTOCK';
  priceUsd: number;
  change24hPct: number;
}

export async function fetchMarketTicker(
  tokens: { symbol: string; mint: string; category: 'CRYPTO' | 'XSTOCK' }[]
): Promise<TickerItem[]> {
  const joined = tokens.map((t) => encodeURIComponent(t.mint)).join(',');
  const res = await cgFetch<{
    data?: {
      attributes?: {
        token_prices?: Record<string, string | null>;
        h24_price_change_percentage?: Record<string, string | null>;
      };
    };
  }>(
    `/onchain/simple/networks/solana/token_price/${joined}?include_24hr_price_change=true`,
    20_000
  );

  const prices = res.data?.attributes?.token_prices ?? {};
  const changes = res.data?.attributes?.h24_price_change_percentage ?? {};

  return tokens.map((t) => ({
    symbol: t.symbol,
    mint: t.mint,
    category: t.category,
    priceUsd: Number(prices[t.mint] ?? 0) || 0,
    change24hPct: Number(changes[t.mint] ?? 0) || 0,
  }));
}

export interface OnchainTokenSnapshot {
  mint: string;
  priceUsd: number;
  reserveUsd: number;
  change24hPct: number;
}

export async function fetchOnchainTokenSnapshot(
  mint: string
): Promise<OnchainTokenSnapshot> {
  const encoded = encodeURIComponent(mint);
  const res = await cgFetch<{
    data?: {
      attributes?: {
        token_prices?: Record<string, string | null>;
        total_reserve_in_usd?: Record<string, string | null>;
        h24_price_change_percentage?: Record<string, string | null>;
      };
    };
  }>(
    `/onchain/simple/networks/solana/token_price/${encoded}?include_total_reserve_in_usd=true&include_24hr_price_change=true`,
    30_000
  );

  const attrs = res.data?.attributes;
  return {
    mint,
    priceUsd: Number(attrs?.token_prices?.[mint] ?? 0) || 0,
    reserveUsd: Number(attrs?.total_reserve_in_usd?.[mint] ?? 0) || 0,
    change24hPct: Number(attrs?.h24_price_change_percentage?.[mint] ?? 0) || 0,
  };
}

export interface CgRwaAsset {
  id: string;
  symbol: string;
  name: string;
  asset_type: string;
  web_slug?: string;
  last_updated?: string;
}

export interface CgRwaMarketItem {
  id: string;
  symbol: string;
  name: string;
  asset_type: string;
  tokenized_market_data?: {
    current_price?: number;
    market_cap?: number;
    total_volume?: number;
    high_24h?: number;
    low_24h?: number;
    price_change_percentage_24h?: number;
    last_updated?: string;
  };
}

export async function fetchRwaAsset(rwaId: string): Promise<CgRwaAsset> {
  return cgFetch<CgRwaAsset>(`/rwas/${encodeURIComponent(rwaId)}`, 45_000);
}

export async function fetchRwaMarkets(perPage = 25): Promise<CgRwaMarketItem[]> {
  return cgFetch<CgRwaMarketItem[]>(`/rwas/markets?per_page=${perPage}`, 45_000);
}
