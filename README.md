# Markout

[![Track](https://img.shields.io/badge/CoinGecko%20%C3%97%20Superteam%20Long%20Tail%20Solana%20Hackathon-Trading%20%26%20Financial%20Markets-F59E0B?style=for-the-badge)](#)
[![Live App](https://img.shields.io/badge/Live%20App-markout--gamma.vercel.app-10B981?style=for-the-badge)](https://markout-gamma.vercel.app)
[![Demo Video](https://img.shields.io/badge/Watch%203--Min%20Demo-YouTube-FF0000?style=for-the-badge&logo=youtube)](https://youtu.be/nhzt_48IN7Y)
[![Solana Blink](https://img.shields.io/badge/Solana%20Blink-actions.json%20v2.1.3-38BDF8?style=for-the-badge)](https://markout-gamma.vercel.app/actions.json)

*A quantitative Solana LP risk planner and wallet execution-quality desk that replaces headline APYs with post-deposit diluted yield, exact AMM Impermanent Loss, 30-day realized volatility, 95% VaR, and per-trade markout in bps.*

**[Live App](https://markout-gamma.vercel.app)** | **[▶ Watch 3-Min Demo Video](https://youtu.be/nhzt_48IN7Y)** | **[Solana Blink (`actions.json`)](https://markout-gamma.vercel.app/actions.json)**

[![Watch 3-Minute Live Demo](https://img.youtube.com/vi/nhzt_48IN7Y/maxresdefault.jpg)](https://youtu.be/nhzt_48IN7Y)

**[▶ Watch 3-Minute Live Demo](https://youtu.be/nhzt_48IN7Y)**

---

## Navigation & Routes

| Route | Purpose | Key Features |
| :--- | :--- | :--- |
| **`/`** | **Compact Landing Page** | Live Hero Widget pulling JUP spot price, average markout (bps), Jupiter Swap V2 price impact, and top-venue 14d net carry from `/api/market/ticker`, `/api/lp/analyze`, `/api/wallet/audit`, and `/api/jupiter/quote`, plus the `01 → 03` walkthrough (**Trade Execution → CoinGecko Reference Price → Markout Delta**). |
| **`/app`** | **Preloaded Markout Workspace** | No wallet required. Includes 2 one-click sample presets (**JUP · $5K · 14d · ±15%** and **NVDAx · $25K · 30d · ±15%**) and an adversarial **Try to Break It: BONK $250K · ±5%** button that triggers live adverse-execution / out-of-range warnings in rose (`#F43F5E`). |
| **`/proof`** | **Wallet-Free Verifier** | Read-only health check verifying Solana RPC status (`getSlot`, `getBlockHeight`, latency), CoinGecko Spot Reference Feed (`/api/market/ticker`), and live endpoint availability (`/api/market/ticker`, `/api/lp/analyze`, `/api/wallet/audit`, `/api/jupiter/quote`, `/api/actions/size`) with `"Data by CoinGecko API"` attribution. |
| **`/actions.json`** | **Solana Actions / Blinks Manifest** | CORS-compliant Solana Actions v2.1.3 manifest routing risk-sized swaps to `/api/actions/size`. |

---

## Why People Would Use This Next Week (Usefulness & Real-World Fit)

Most Solana LP dashboards surface raw 24-hour fee APRs while hiding diluted post-deposit yield, concentrated CLMM Impermanent Loss, dust-pool distortion, and execution slippage. **Markout** gives active Solana LPs, market makers, and tokenized-stock traders deterministic TypeScript risk math (`lib/lp-math.ts`) over live CoinGecko Onchain pools, 30-day OHLCV volatility, wallet trade fills, and Jupiter Swap V2 quotes—with zero mocks.

### Cache TTL Notes
- **Live CoinGecko Pro & Onchain Data:** Cross-DEX pool discovery, 30-day daily OHLCV log-return volatility, LP liquidity events, wallet trades, and live spot prices.
- **Server-Side Key Proxying:** `COINGECKO_API_KEY` and `JUPITER_API_KEY` remain strictly server-side in `lib/coingecko.ts` and `app/api/*`.
- **Server TTL Caching:** `lib/cache.ts` enforces 45s TTL caching across CoinGecko endpoints for responsive interactive simulations.
- **Input Validation & Institutional Depth Gating:** Validates SPL mints via `@solana/web3.js` `PublicKey` and gates pools under `$100,000` reserve depth or `> 25%` post-deposit share.
- **Solana Actions & Blinks v2.1.3:** Full CORS-compliant `/actions.json` and `/api/actions/size` for risk-sized swap execution.

---

## 60-Second Judge Verification Guide (Live Production First)

Verify the live deployment at **[https://markout-gamma.vercel.app](https://markout-gamma.vercel.app)**:

1. **Inspect Live Markout on `/`:**
   - Check the live Hero Widget (`JUP` spot reference, average markout in bps, Jupiter V2 price impact, and 14d net carry) and the `01 → 03` execution pipeline.
2. **Cross-DEX LP Carry & Adversarial Stress Test on `/app` (No Wallet Required):**
   - Click the **JUP · $5K · 14d · ±15%** or **NVDAx · $25K · 30d · ±15%** quick preset, then click **Try to Break It: BONK $250K · ±5%** to trigger live out-of-range / adverse-execution warnings in rose (`#F43F5E`).
3. **Wallet-Free Feed Proof on `/proof`:**
   - Verify live Solana RPC (`getSlot`, `getBlockHeight`, latency), CoinGecko Spot Reference prices, and all `/api/*` endpoints.
4. **Verify `/actions.json` & Primary Live API Route via `curl`:**
   ```bash
   curl -s https://markout-gamma.vercel.app/actions.json
   curl -s "https://markout-gamma.vercel.app/api/lp/analyze?tokenAddress=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN&depositUsd=5000&horizonDays=14&rangePct=15"
   ```

---

## CoinGecko Data at Work (Architecture & Endpoints)

```mermaid
flowchart LR
    U["Quant Desk UI / Wallet Adapter / Blink"] -->|"GET /api/lp/analyze, /api/wallet/audit, /api/jupiter/quote"| API["Next.js Server Proxy + 45s TTL Cache (lib/lp-math.ts)"]
    API -->|"Pools, 30d OHLCV, Liquidity Events, Trades, Spot"| CG["CoinGecko Pro & Onchain API"]
    API -->|"Size Impact & Signable Tx"| JUP["Jupiter Swap V2 (/swap/v2/order)"]
    U -->|"Sign VersionedTransaction"| RPC["Solana Mainnet RPC"]
```

| Endpoint | Purpose in App | Cache TTL |
| :--- | :--- | :--- |
| `/onchain/networks/solana/tokens/{address}/pools` | Cross-DEX pool discovery (Raydium, Orca, Meteora) and reserve/volume data | 45s |
| `/onchain/networks/solana/pools/{address}/ohlcv/day?limit=30` | 30-day daily candles for realized log-return volatility ($\sigma$), drawdown, and swing | 45s |
| `/onchain/networks/solana/pools/{address}/liquidity_events?limit=20` | Recent LP add/remove flow telemetry | 45s |
| `/onchain/networks/solana/wallets/{address}/trades` | Per-wallet historical DEX trade fills for execution markout auditing | 45s |
| `/onchain/networks/solana/pools/{address}/trades` | Live active trader discovery and pool-flow fallback | 45s |
| `/onchain/simple/networks/solana/token_price/{addresses}` | Live spot reference prices for **Markout vs. Live Spot (bps)** | 45s |

**Data by Coingecko API**

---

## Solana Integration

- **Crypto & Tokenized Stocks (xStocks):** Supports native SPL crypto (`JUP`, `BONK`), tokenized equities (`NVDAx`, `TSLAx`), and custom SPL mints validated with `@solana/web3.js` `PublicKey`.
- **Jupiter Swap V2 (`/swap/v2/order`):** Computes live position-size price impact, multi-hop routes, and signable `VersionedTransaction` payloads via `@solana/wallet-adapter-react`.
- **Solana Actions & Blinks v2.1.3:** Exposes `/actions.json` and `/api/actions/size` with `Access-Control-Allow-Origin: *`, `X-Action-Version: 2.1.3`, and `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`.

---

## Screenshots

| Cross-DEX LP Risk Desk (`JUP`) | LP Payoff Curve (-40% to +40%) |
| :---: | :---: |
| ![Markout Cross-DEX LP Risk Desk](docs/screenshots/markout-desk.png) | ![Markout LP Payoff Curve](docs/screenshots/markout-payoff-curve.png) |

| Tokenized Stock LP Analysis (`NVDAx`) | Wallet Execution-Quality Audit |
| :---: | :---: |
| ![Markout Tokenized Stock Analysis](docs/screenshots/markout-tokenized-stock.png) | ![Markout Execution Audit](docs/screenshots/markout-execution-audit.png) |

---

## Post-Hackathon Roadmap

- **Active LP Position Tracking:** Index connected wallet Orca/Raydium/Meteora NFT positions to compute live realized fee carry vs. Impermanent Loss.
- **Out-of-Range & Volatility Alerts:** Push notifications when spot price approaches a CLMM position's lower/upper tick boundary or 30d realized $\sigma$ spikes.
- **Multi-Leg Rebalance Blinks:** Generate one-click Solana Blinks to close out-of-range positions and re-center liquidity.

## Cache TTL Notes

Cache behavior in code: CoinGecko API reads use a 45-second in-process TTL by default; the live ticker uses 20 seconds. LP analysis and wallet audit do not set explicit Vercel edge-cache headers. Jupiter quotes use a separate 30-second in-process cache.

## Run Locally (Reproducible Setup)

~~~bash
git clone https://github.com/JimmyOgb/markout.git
cd markout
cp .env.example .env.local
npm install
npm run dev
~~~

| Environment variable | Purpose |
| --- | --- |
| COINGECKO_API_KEY | Server-side CoinGecko Pro authentication |
| JUPITER_API_KEY | Server-side Jupiter Swap V2 authentication |
