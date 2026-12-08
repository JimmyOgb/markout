export interface TokenPreset {
  symbol: string;
  name: string;
  mint: string;
  category: 'CRYPTO' | 'XSTOCK';
  decimals: number;
  rwaId?: string;
}

export const TOKEN_PRESETS: TokenPreset[] = [
  {
    symbol: 'JUP',
    name: 'Jupiter',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    category: 'CRYPTO',
    decimals: 6,
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    category: 'CRYPTO',
    decimals: 5,
  },
  {
    symbol: 'NVDAx',
    name: 'NVIDIA xStock',
    mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    category: 'XSTOCK',
    decimals: 8,
    rwaId: 'nvidia',
  },
  {
    symbol: 'TSLAx',
    name: 'Tesla xStock',
    mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4kodwrHuuA5DE',
    category: 'XSTOCK',
    decimals: 8,
    rwaId: 'tesla',
  },
];

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const SOL_MINT = 'So11111111111111111111111111111111111111112';

export const HORIZON_OPTIONS = [7, 14, 30] as const;
export const RANGE_OPTIONS = [
  { value: 5, label: '±5%' },
  { value: 15, label: '±15%' },
  { value: 50, label: '±50%' },
  { value: 100, label: 'Full Range' },
] as const;
