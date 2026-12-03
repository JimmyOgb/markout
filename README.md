# MARKOUT — Solana LP Risk Planner & Execution-Quality Desk

[![Live App](https://img.shields.io/badge/Live%20Terminal-markout--gamma.vercel.app-10B981?style=for-the-badge)](https://markout-gamma.vercel.app)
[![Solana Blink](https://img.shields.io/badge/Solana%20Actions-v2.1.3%20Blink-38BDF8?style=for-the-badge)](https://markout-gamma.vercel.app/actions.json)
[![CoinGecko API](https://img.shields.io/badge/Data%20by-CoinGecko%20Pro%20%26%20Onchain%20API-8DC63F?style=for-the-badge)](https://www.coingecko.com/en/api)
[![Jupiter V2](https://img.shields.io/badge/Execution-Jupiter%20Swap%20V2-F59E0B?style=for-the-badge)](https://station.jup.ag/)
[![Next.js](https://img.shields.io/badge/Next.js-16%20App%20Router-000000?style=for-the-badge&logo=nextdotjs)](https://nextjs.org/)

**An institutional-grade position sizing, cross-DEX LP risk simulation, and wallet execution-quality workstation for Solana crypto tokens and tokenized equities (xStocks) — powered by live CoinGecko Pro/Onchain API and Jupiter Swap V2.**

- **Live Production Terminal:** [https://markout-gamma.vercel.app](https://markout-gamma.vercel.app)
- **Live Solana Blink Manifest:** [https://markout-gamma.vercel.app/actions.json](https://markout-gamma.vercel.app/actions.json)
- **Track:** CoinGecko × Superteam Long Tail Solana Hackathon — **Trading & Financial Markets**

![Markout Cross-DEX LP Risk Desk](docs/screenshots/markout-desk.png)

---

## 1. The Problem: Why Headline LP APYs Mislead Capital Allocators

Most Solana LP dashboards surface raw 24-hour fee APRs without modeling the three risks that actually determine whether a liquidity provider makes or loses money:
1. **Impermanent Loss vs. Fee Carry:** High-volume pools often experience realized volatility that exceeds fee accrual, resulting in negative net carry.
2. **Concentrated Liquidity Range Risk & Dust-Pool Distortion:** Narrow CLMM ranges (`±5%`, `±15%`) amplify IL and stop earning fees when price swings out of range. Meanwhile, dust pools (`<$10,000` TVL) with artificial volume-to-TVL ratios routinely top naive rankings.
3. **Hidden Execution Slippage (Markout):** Entering or rebalancing a position without checking pool share and execution markout against live spot leaks basis points on every swap.

**Markout** solves all three with deterministic TypeScript math over live on-chain CoinGecko and Jupiter V2 telemetry — **zero mocks, zero hardcoded APYs, zero simulated wallets.**

---

## 2. Quantitative Methodology (Verifiable Equations)

Every metric in `lib/lp-math.ts` is computed deterministically from live CoinGecko Onchain responses:

| Metric | Exact Formula / Rule |
| :--- | :--- |
| **Gross Fee Yield ($)** | $\text{GrossFees} = (\text{Volume}_{24h} \times \text{FeeTier} \times \text{HorizonDays}) \times \frac{\text{DepositUSD}}{\text{ReserveUSD} + \text{DepositUSD}}$ |
| **AMM Impermanent Loss** | $IL(r) = \frac{2\sqrt{r}}{1 + r} - 1$, where $r = P_{\text{end}} / P_{\text{start}}$ |
| **Concentration Multiplier** | $M_{\text{conc}} = \min\!\left(25,\; \frac{1}{1 - \sqrt{1 - p}}\right)$ for symmetric range $[1-p, 1+p]$ ($1.0\times$ for Full Range) |
| **Effective Concentrated IL** | $IL_{\text{eff}} = \min\!\left(0.95,\; |IL(r)| \cdot \sqrt{M_{\text{conc}}}\right)$ using $\max(\text{1}\sigma\text{ horizon move},\; \text{30d scaled ratio})$ |
| **Net Expected PnL ($)** | $\text{NetPnL} = \text{GrossFees} - |\text{EstimatedIL}|$ |
| **Break-Even Daily Volume** | $\text{BEVol}_{24h} = \frac{|\text{EstimatedIL}|}{\text{FeeTier} \times \text{HorizonDays} \times (\text{DepositUSD}/(\text{ReserveUSD}+\text{DepositUSD}))}$ |
| **30d Realized Volatility ($\sigma$)** | $\sigma_{\text{daily}} = \text{stddev}\!\left(\ln\frac{C_t}{C_{t-1}}\right)$, $\quad \sigma_{\text{ann}} = \sigma_{\text{daily}} \cdot \sqrt{365}$ |
| **95% Parametric VaR ($)** | $\text{VaR}_{95} = \text{DepositUSD} \times 1.645 \times \sigma_{\text{daily}} \times \sqrt{\text{HorizonDays}}$ |
| **Out-of-Range Warning** | Triggered when `rangePct < 100` and $\frac{\text{30d High-Low Swing \%}}{2} > \text{rangePct}$ |
| **Institutional Depth Gate** | Pools with $\text{ReserveUSD} < \$100{,}000$ or post-deposit share $>25\%$ are flagged `THIN POOL DEPTH` and ranked below institutional-depth pools (`>= $100,000`) |
| **Markout vs. Live Spot (bps)** | Signed execution price variance between on-chain trade fill price and CoinGecko live spot reference price |

---

## 3. 60-Second Judge Verification Guide

Verify the live deployment at **[https://markout-gamma.vercel.app](https://markout-gamma.vercel.app)**:

1. **Cross-DEX Crypto Analysis (`JUP`):**
   - Load the homepage (`$5,000`, `14 Days`, `±15%`). Inspect the **Cross-DEX LP Risk & Carry Matrix** comparing Raydium, Orca, Meteora, and Solana venues ranked by Net Risk-Adjusted Carry with institutional-depth gating (`>= $10K` TVL).
2. **Tokenized Equity Coverage (`NVDAx` / `TSLAx`):**
   - Click **`NVDAx`** in the Asset Universe strip. Observe live Solana tokenized stock pools, 30-day realized volatility, 95% VaR, and Out-of-Range warnings when narrowing range width to `±5%`.
3. **Interactive Payoff Curve & 30d OHLCV:**
   - Click any pool row to dynamically recompute the **LP Payoff Curve (-40% to +40% price shock)** and toggle to **30-Day Realized Volatility & OHLCV**.
4. **Live Wallet Execution-Quality Audit:**
   - Click **`Audit Active Pool Flow`** (or paste any Solana wallet) in the **Wallet Execution-Quality & Markout Audit** panel to inspect real on-chain trades, audited USD volume, **Markout vs. Live Spot (bps)**, and hidden slippage ($).
5. **Live API & Solana Blink Smoke Checks:**
   ```bash
   curl -s "https://markout-gamma.vercel.app/api/lp/analyze?tokenAddress=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN&depositUsd=5000&horizonDays=14&rangePct=15"
   curl -s "https://markout-gamma.vercel.app/api/jupiter/quote?inputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&outputMint=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN&amount=5000000000"
   curl -i -X OPTIONS "https://markout-gamma.vercel.app/api/actions/size"
   ```

---

## 4. System Architecture

```mermaid
flowchart LR
  subgraph External["Live Market & Execution APIs"]
    CG["CoinGecko Pro & Onchain API\n(Pools, 30d OHLCV, Trades, Spot)"]
    JUP["Jupiter Swap V2 API\n(/swap/v2/order)"]
  end

  subgraph Server["Next.js App Router API Proxy (45s TTL Cache)"]
    LP["/api/lp/analyze\nlib/lp-math.ts"]
    WA["/api/wallet/audit\nMarkout vs. Spot"]
    JQ["/api/jupiter/quote\nSize Impact & Order"]
    BL["/actions.json & /api/actions/size\nSolana Actions v2.1.3"]
  end

  subgraph Client["Institutional Terminal UI"]
    UI1["Cross-DEX Carry Matrix"]
    UI2["Recharts Payoff & OHLCV"]
    UI3["Execution Audit & Wallet Adapter"]
  end

  CG --> LP
  CG --> WA
  JUP --> JQ
  JUP --> BL
  LP --> UI1
  LP --> UI2
  WA --> UI3
  JQ --> UI3
```

---

## 5. How CoinGecko API is Used

All CoinGecko requests are proxied server-side via `lib/coingecko.ts` with 45-second TTL caching (`lib/cache.ts`), and `"Data by Coingecko API"` is displayed on the header, Cross-DEX Pool Comparison Table, Recharts Payoff/OHLCV Chart, Wallet Execution-Quality Desk, and footer.

| CoinGecko Endpoint | Purpose in Markout |
| :--- | :--- |
| `/onchain/networks/solana/tokens/{address}/pools` | Cross-DEX pool discovery (Raydium, Orca, Meteora, etc.): reserve USD, 24h volume, fee tier inference, base/quote prices |
| `/onchain/networks/solana/pools/{address}/ohlcv/day?limit=30` | 30-day daily candles for realized log-return volatility ($\sigma$), max drawdown, and price swing |
| `/onchain/networks/solana/pools/{address}/liquidity_events?limit=20` | Recent LP add/remove flow telemetry (gracefully handled when a Solana DEX is untracked) |
| `/onchain/networks/solana/wallets/{address}/trades` | Per-wallet historical DEX trade fills for execution markout auditing |
| `/onchain/networks/solana/pools/{address}/trades` | Live active trader discovery and graceful pool-flow fallback for empty wallets |
| `/onchain/simple/networks/solana/token_price/{addresses}` | Live spot reference prices to compute **Markout vs. Live Spot (bps)** and hidden slippage ($) |

---

## 6. How Solana is Used

- **Crypto & Tokenized Stocks (xStocks):** Supports native SPL crypto (`JUP`, `BONK`), tokenized equities (`NVDAx`, `TSLAx`), and any custom Solana SPL mint validated via `@solana/web3.js` `PublicKey`.
- **Jupiter Swap V2 (`/swap/v2/order`):** Computes live position-size price impact, multi-hop route plan, and signable `VersionedTransaction` for connected Solana wallets (`@solana/wallet-adapter-react`).
- **Solana Actions / Blinks v2.1.3:** Exposes `/actions.json` and `/api/actions/size` with full CORS headers (`X-Action-Version: 2.1.3`, `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`) so any trader can execute a risk-sized swap directly via a Solana Blink.

---

## 7. Product Screenshots

### LP Payoff Curve (-40% to +40% Price Shock)
![Markout LP Payoff Curve](docs/screenshots/markout-payoff-curve.png)

### Tokenized Stock LP Risk Analysis (`NVDAx` xStock)
![Markout Tokenized Stock Analysis](docs/screenshots/markout-tokenized-stock.png)

### Wallet Execution-Quality Audit & Jupiter V2 Desk
![Markout Execution Audit](docs/screenshots/markout-execution-audit.png)

---

## 8. Local Setup

```bash
git clone https://github.com/JimmyOgb/markout.git
cd markout
cp .env.example .env.local
# Add your COINGECKO_API_KEY and JUPITER_API_KEY to .env.local
npm install --legacy-peer-deps
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

*Built from scratch in December 2026 for the CoinGecko × Superteam Long Tail Solana Hackathon (Trading & Financial Markets track).*
