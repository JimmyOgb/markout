import type { CgPoolRaw } from './coingecko';

export type RiskBadge =
  | 'POSITIVE NET CARRY'
  | 'IL DRAG WARNING'
  | 'CONCENTRATED RANGE RISK'
  | 'THIN POOL DEPTH';

export interface VolatilityMetrics {
  dailySigma: number;
  annualizedVolPct: number;
  maxDrawdownPct: number;
  priceReturnRatio: number;
  swingPct: number;
  startPrice: number;
  endPrice: number;
  high30d: number;
  low30d: number;
  candles: {
    date: string;
    timestamp: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volumeUsd: number;
    dailyReturnPct: number;
  }[];
}

export interface AnalyzedPool {
  poolAddress: string;
  poolName: string;
  dex: string;
  reserveUsd: number;
  volume24hUsd: number;
  baseTokenPriceUsd: number;
  quoteTokenPriceUsd: number;
  priceChange24hPct: number;
  txCount24h: number;
  feeRate: number;
  feeTierLabel: string;
  feeInferred: boolean;
  concentrationMultiplier: number;
  grossFeeUsd: number;
  grossFeePct: number;
  estimatedIlUsd: number;
  estimatedIlPct: number;
  netPnlUsd: number;
  netPnlPct: number;
  breakEvenDailyVolumeUsd: number;
  var95Usd: number;
  positionShareOfPoolPct: number;
  outOfRangeWarning: boolean;
  riskBadges: RiskBadge[];
}

export interface PayoffPoint {
  shockPct: number;
  label: string;
  priceRatio: number;
  feeYieldUsd: number;
  ilUsd: number;
  netPnlUsd: number;
}

/**
 * Infer realistic DEX fee tier from pool name metadata or DEX protocol.
 */
export function inferFeeTier(
  poolName: string,
  dexId: string
): { feeRate: number; feeTierLabel: string; feeInferred: boolean } {
  const pctMatch = poolName.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    if (Number.isFinite(pct) && pct > 0 && pct <= 5) {
      return {
        feeRate: pct / 100,
        feeTierLabel: `${pct.toFixed(2)}%`,
        feeInferred: false,
      };
    }
  }

  const dex = dexId.toLowerCase();
  const isStablePair = /usdc|usdt|pyusd|usd1/i.test(poolName) && /usdc|usdt|pyusd|usd1/i.test(poolName.split('/')[1] ?? '');

  if (dex.includes('orca')) {
    const rate = isStablePair ? 0.0001 : 0.0025;
    return { feeRate: rate, feeTierLabel: `${(rate * 100).toFixed(2)}%`, feeInferred: true };
  }
  if (dex.includes('meteora')) {
    const rate = isStablePair ? 0.0005 : 0.002;
    return { feeRate: rate, feeTierLabel: `${(rate * 100).toFixed(2)}%`, feeInferred: true };
  }
  if (dex.includes('raydium')) {
    const rate = 0.0025;
    return { feeRate: rate, feeTierLabel: '0.25%', feeInferred: true };
  }
  if (dex.includes('pumpswap') || dex.includes('byreal')) {
    const rate = 0.0025;
    return { feeRate: rate, feeTierLabel: '0.25%', feeInferred: true };
  }

  return { feeRate: 0.003, feeTierLabel: '0.30%', feeInferred: true };
}

/**
 * Exact constant-product AMM Impermanent Loss formula:
 * IL(r) = (2 * sqrt(r)) / (1 + r) - 1
 */
export function computeImpermanentLoss(priceRatio: number): number {
  if (!Number.isFinite(priceRatio) || priceRatio <= 0) return 0;
  return (2 * Math.sqrt(priceRatio)) / (1 + priceRatio) - 1;
}

/**
 * Concentrated liquidity capital efficiency multiplier for symmetric range [1-p, 1+p].
 */
export function computeConcentrationMultiplier(rangePct: number): number {
  if (rangePct >= 100) return 1;
  const p = Math.max(0.01, Math.min(0.99, rangePct / 100));
  const denom = 1 - Math.sqrt(1 - p);
  if (denom <= 0) return 1;
  return Math.min(25, 1 / denom);
}

/**
 * Compute real historical log-return volatility, max drawdown, and price return ratio from 30d OHLCV.
 */
export function computeVolatilityMetrics(ohlcvList: number[][]): VolatilityMetrics {
  const sorted = [...ohlcvList]
    .filter((c) => Array.isArray(c) && c.length >= 6 && Number(c[4]) > 0)
    .sort((a, b) => a[0] - b[0]);

  if (sorted.length === 0) {
    return {
      dailySigma: 0,
      annualizedVolPct: 0,
      maxDrawdownPct: 0,
      priceReturnRatio: 1,
      swingPct: 0,
      startPrice: 0,
      endPrice: 0,
      high30d: 0,
      low30d: 0,
      candles: [],
    };
  }

  const logReturns: number[] = [];
  let peak = sorted[0][2];
  let maxDrawdown = 0;
  let high30d = -Infinity;
  let low30d = Infinity;

  const candles = sorted.map((c, idx) => {
    const [ts, open, high, low, close, volumeUsd] = c;
    if (high > peak) peak = high;
    if (high > high30d) high30d = high;
    if (low < low30d) low30d = low;
    const dd = peak > 0 ? (peak - low) / peak : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;

    let dailyReturnPct = 0;
    if (idx > 0) {
      const prevClose = sorted[idx - 1][4];
      if (prevClose > 0 && close > 0) {
        const lr = Math.log(close / prevClose);
        logReturns.push(lr);
        dailyReturnPct = ((close - prevClose) / prevClose) * 100;
      }
    }

    const date = new Date(ts * 1000).toISOString().slice(5, 10);
    return {
      date,
      timestamp: ts,
      open,
      high,
      low,
      close,
      volumeUsd,
      dailyReturnPct: Number(dailyReturnPct.toFixed(2)),
    };
  });

  let dailySigma = 0;
  if (logReturns.length > 1) {
    const mean = logReturns.reduce((a, b) => a + b, 0) / logReturns.length;
    const variance =
      logReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (logReturns.length - 1);
    dailySigma = Math.sqrt(variance);
  }

  const startPrice = sorted[0][4];
  const endPrice = sorted[sorted.length - 1][4];
  const priceReturnRatio = startPrice > 0 ? endPrice / startPrice : 1;
  const swingPct = low30d > 0 ? ((high30d - low30d) / low30d) * 100 : 0;

  return {
    dailySigma,
    annualizedVolPct: dailySigma * Math.sqrt(365) * 100,
    maxDrawdownPct: maxDrawdown * 100,
    priceReturnRatio,
    swingPct,
    startPrice,
    endPrice,
    high30d: Number.isFinite(high30d) ? high30d : 0,
    low30d: Number.isFinite(low30d) ? low30d : 0,
    candles,
  };
}

export function analyzePool(
  raw: CgPoolRaw,
  depositUsd: number,
  horizonDays: number,
  rangePct: number,
  vol: VolatilityMetrics
): AnalyzedPool {
  const attrs = raw.attributes;
  const dex = raw.relationships?.dex?.data?.id ?? 'unknown';
  const reserveUsd = Math.max(0, Number(attrs.reserve_in_usd ?? 0));
  const volume24hUsd = Math.max(0, Number(attrs.volume_usd?.h24 ?? 0));
  const baseTokenPriceUsd = Number(attrs.base_token_price_usd ?? 0);
  const quoteTokenPriceUsd = Number(attrs.quote_token_price_usd ?? 0);
  const priceChange24hPct = Number(attrs.price_change_percentage?.h24 ?? 0);
  const tx24 = attrs.transactions?.h24;
  const txCount24h = (tx24?.buys ?? 0) + (tx24?.sells ?? 0);

  const { feeRate, feeTierLabel, feeInferred } = inferFeeTier(attrs.name, dex);
  const concentrationMultiplier = computeConcentrationMultiplier(rangePct);

  const postDepositReserveUsd = reserveUsd + depositUsd;
  const poolShare = postDepositReserveUsd > 0 ? depositUsd / postDepositReserveUsd : 0;
  const grossFeeUsd = volume24hUsd * feeRate * horizonDays * poolShare;
  const grossFeePct = depositUsd > 0 ? (grossFeeUsd / depositUsd) * 100 : 0;

  // Horizon-adjusted expected price ratio from realized daily sigma (1-sigma move)
  // combined with observed 30d historical ratio scaled to horizon
  const horizonSigmaMove = Math.exp(vol.dailySigma * Math.sqrt(horizonDays));
  const histRatioScaled =
    vol.priceReturnRatio > 0 ? Math.pow(vol.priceReturnRatio, horizonDays / 30) : 1;

  const baseIlFromSigma = Math.abs(computeImpermanentLoss(horizonSigmaMove));
  const baseIlFromHist = Math.abs(computeImpermanentLoss(histRatioScaled));
  const baseIlRate = Math.max(baseIlFromSigma, baseIlFromHist);

  // Concentrated liquidity amplifies IL up to 100% of the move
  const effectiveIlRate = Math.min(0.95, baseIlRate * Math.sqrt(concentrationMultiplier));
  const estimatedIlUsd = -depositUsd * effectiveIlRate;
  const estimatedIlPct = -effectiveIlRate * 100;

  const netPnlUsd = grossFeeUsd + estimatedIlUsd;
  const netPnlPct = depositUsd > 0 ? (netPnlUsd / depositUsd) * 100 : 0;

  const breakEvenDailyVolumeUsd =
    poolShare > 0 && feeRate > 0 && horizonDays > 0
      ? Math.abs(estimatedIlUsd) / (feeRate * horizonDays * poolShare)
      : 0;

  const var95Usd = depositUsd * 1.645 * vol.dailySigma * Math.sqrt(horizonDays);
  const positionShareOfPoolPct = poolShare * 100;

  const outOfRangeWarning = rangePct < 100 && vol.swingPct / 2 > rangePct;

  const riskBadges: RiskBadge[] = [];
  if (netPnlUsd >= 0) {
    riskBadges.push('POSITIVE NET CARRY');
  } else {
    riskBadges.push('IL DRAG WARNING');
  }
  if (outOfRangeWarning || rangePct <= 15) {
    riskBadges.push('CONCENTRATED RANGE RISK');
  }
  if (reserveUsd < 100_000 || positionShareOfPoolPct > 25) {
    riskBadges.push('THIN POOL DEPTH');
  }

  return {
    poolAddress: attrs.address,
    poolName: attrs.name,
    dex,
    reserveUsd,
    volume24hUsd,
    baseTokenPriceUsd,
    quoteTokenPriceUsd,
    priceChange24hPct,
    txCount24h,
    feeRate,
    feeTierLabel,
    feeInferred,
    concentrationMultiplier: Number(concentrationMultiplier.toFixed(2)),
    grossFeeUsd,
    grossFeePct,
    estimatedIlUsd,
    estimatedIlPct,
    netPnlUsd,
    netPnlPct,
    breakEvenDailyVolumeUsd,
    var95Usd,
    positionShareOfPoolPct,
    outOfRangeWarning,
    riskBadges,
  };
}

export function sortPoolsByRiskAdjustedCarry(pools: AnalyzedPool[]): AnalyzedPool[] {
  const depthTier = (reserveUsd: number): number => {
    if (reserveUsd >= 100_000) return 2;
    if (reserveUsd >= 10_000) return 1;
    return 0;
  };
  return [...pools].sort((a, b) => {
    const tierDiff = depthTier(b.reserveUsd) - depthTier(a.reserveUsd);
    if (tierDiff !== 0) return tierDiff;
    return b.netPnlUsd - a.netPnlUsd;
  });
}

export function buildPayoffCurve(
  depositUsd: number,
  grossFeeUsd: number,
  rangePct: number
): PayoffPoint[] {
  const mult = computeConcentrationMultiplier(rangePct);
  const points: PayoffPoint[] = [];

  for (let shockPct = -40; shockPct <= 40; shockPct += 4) {
    const priceRatio = 1 + shockPct / 100;
    const rawIl = computeImpermanentLoss(priceRatio);
    const effectiveIl = Math.max(-0.95, rawIl * Math.sqrt(mult));
    const ilUsd = depositUsd * effectiveIl;
    // Out-of-range positions stop earning fees beyond rangePct
    const inRange = rangePct >= 100 || Math.abs(shockPct) <= rangePct;
    const feeYieldUsd = inRange ? grossFeeUsd : grossFeeUsd * 0.35;
    const netPnlUsd = feeYieldUsd + ilUsd;

    points.push({
      shockPct,
      label: `${shockPct > 0 ? '+' : ''}${shockPct}%`,
      priceRatio: Number(priceRatio.toFixed(2)),
      feeYieldUsd: Number(feeYieldUsd.toFixed(2)),
      ilUsd: Number(ilUsd.toFixed(2)),
      netPnlUsd: Number(netPnlUsd.toFixed(2)),
    });
  }

  return points;
}
