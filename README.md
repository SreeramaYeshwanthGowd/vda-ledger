# VDA Ledger

**India crypto tax for Solana wallets.** Connect a wallet, pick a financial year, and see what you owe: every swap priced in rupees at the moment it happened, India's 30% rule applied, and a Schedule VDA table ready for your ITR.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Consumer Apps track), 1–15 December 2026. Everything here was built from 1 December 2026.

## The problem

India taxes every crypto transfer at a flat 30% (plus 4% cess), and a token-to-token swap on a DEX counts as a sale. Losses can't be set off, not even against gains on the same coin. Indian exchanges hand you a tax statement, but nobody does that for on-chain trading. A Solana user with a few hundred Jupiter swaps has to price each one in rupees at the exact time, match costs first-in-first-out, and fill in one Schedule VDA line per sale. Most people guess, or skip it.

VDA Ledger does it in seconds, in plain language. The page zooms in the way a [C4 diagram](https://c4model.com) does:

| Level | Shows | For |
|---|---|---|
| 1. Your answer | "You owe about ₹X", how much of it is certain and how much depends on unknown purchase prices, the next advance-tax date, and why losses don't count | Everyone |
| 2. Where the number comes from | A tree table: each token rolls up its sales; each sale rolls up the purchase lots it used; each sale links to its Solana transaction | The curious, and CAs |
| 3. Your Schedule VDA | CSV download, print/PDF, and a wallet-signed ownership proof that `/verify` checks | Filing |

Other details:

- **Unknown costs, handled honestly:** tokens bought outside the history (for example on an exchange) count as ₹0 cost, the safe assumption, and the headline says how much of the tax comes from that. Type what you paid and everything recalculates.
- **Try it without a wallet:** two sample buttons load real public wallets.

## How Coingecko API is used

Coingecko data drives every number in the report. All calls are made server-side, so the API key never reaches the browser.

| Endpoint | What it does in VDA Ledger |
|---|---|
| `GET /onchain/networks/solana/wallets/{address}/trades` | Every DEX swap the wallet made, with the USD price of both tokens at execution. Read in 30-day windows, 8 in parallel, with cursor paging, up to 3 years before the chosen year so purchase costs are known. |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Token symbols. |
| `GET /coins/usd-coin/market_chart/range?vs_currency=inr` | The USD to INR rate for each day, used to price every swap in rupees. |

Raw trades are cleaned before any tax is worked out (`src/lib/normalize.ts`):

1. **De-duplicate:** a trade listed twice under different ids, with the same pool, tokens and amounts, is counted once.
2. **Net each transaction:** a Jupiter route (SOL → USDC → BONK), or one split across several pools, becomes the swap the wallet really made (SOL → BONK). A token is never "sold before it was bought" inside one transaction.
3. **Check prices:** if the two sides of a swap differ in USD value by more than 3x, one price is wrong. We value it by the SOL/USDC/USDT side, and mark it "price checked". Trades Coingecko flags as anomalous are marked "unusual price".

Data is credited with "Data by Coingecko API" wherever it is shown.

## How Solana is used

- **Wallet connection** through the Wallet Standard: Phantom, Solflare, Backpack and others are detected automatically. Pasting an address works too, and up to three wallets can be combined, with costs matched across all of them.
- **Message signing** (`solana:signMessage`): the user signs a message naming the wallet, the financial year and the SHA-256 of the exact Schedule VDA CSV. The `/verify` page checks the ed25519 signature in the browser, so anyone can confirm ownership without trusting this site.
- **On-chain evidence:** every sale links to its transaction on Solscan, and every token to its mint.

## Accuracy benchmark

We checked Coingecko's swap data against the chain itself. For 50 random single-swap transactions from real wallets, we read each transaction from Solana's public RPC and compared the wallet's actual balance changes:

| Check | Result |
|---|---|
| Non-SOL token amounts vs on-chain balance change | **50 / 50 exact** (within 0.5%) |
| SOL amounts | In all 50, the wallet paid slightly more SOL than the pool trade: median **2.5%**. That's trading-bot fees, priority fees and tips. |

Indian law allows no deduction except the cost of acquisition, so leaving those fees out, as Coingecko's pool-level amounts do, is the correct treatment. An independent review on a 2,100-swap wallet found three data issues: duplicate rows, split routes, and mispriced received tokens. Fixing them removed ₹1.88 lakh of false income, taking the tax from ₹12,48,451 to ₹10,60,162. Unit tests now cover each case.

## Architecture (C4 model)

### Level 1: System context

```mermaid
C4Context
  title VDA Ledger: system context
  Person(user, "Crypto user in India", "Trades on Solana DEXes, files an ITR")
  Person(ca, "Chartered accountant", "Prepares or reviews the return")
  System(vda, "VDA Ledger", "Works out India crypto tax for Solana wallets")
  System_Ext(cg, "Coingecko API", "Wallet trades, token data, USD/INR history")
  System_Ext(wallet, "Solana wallet", "Phantom, Solflare, Backpack")
  System_Ext(sol, "Solana / Solscan", "Transactions behind every sale")
  Rel(user, vda, "Pastes or connects wallet, reads tax, downloads Schedule VDA")
  Rel(vda, cg, "Reads trades and prices", "HTTPS")
  Rel(user, wallet, "Signs ownership proof")
  Rel(ca, vda, "Verifies proof + CSV on /verify")
  Rel(vda, sol, "Links each sale to its transaction")
```

### Level 2: Containers

```mermaid
C4Container
  title VDA Ledger: containers
  Person(user, "User")
  System_Boundary(app, "VDA Ledger (Next.js)") {
    Container(web, "Browser app", "React 19 + Astryx", "Form, results, tax engine, CSV export, signing, verify")
    Container(api, "Report API", "Next.js route handler", "Validates wallets, rate-limits, fetches and cleans trades")
  }
  System_Ext(cg, "Coingecko API")
  System_Ext(wallet, "Wallet extension", "Wallet Standard")
  Rel(user, web, "Uses", "HTTPS")
  Rel(web, api, "GET /api/report", "JSON")
  Rel(api, cg, "trades, tokens/multi, market_chart/range", "HTTPS + API key")
  Rel(web, wallet, "connect, signMessage")
```

### Level 3: Components

```mermaid
C4Component
  title VDA Ledger: components
  Container_Boundary(api, "Report API") {
    Component(route, "route.ts", "Route handler", "Input checks, per-IP limit, merges wallets")
    Component(client, "coingecko.ts", "Client", "30-day windows in parallel, cursor paging, retries, cache")
    Component(norm, "normalize.ts", "Pure", "De-dup, net per transaction, price check")
  }
  Container_Boundary(web, "Browser app") {
    Component(tax, "tax.ts", "Pure", "FIFO lots, INR pricing, 30% + cess, Schedule VDA CSV")
    Component(tree, "tree.ts", "Pure", "Token > sale > lot tree for the zoom table")
    Component(ui, "ReportApp / Results", "Astryx components", "Levels 1-3")
    Component(proof, "proof.ts + wallet.ts", "Wallet Standard + tweetnacl", "Sign and verify ownership")
  }
  Rel(route, client, "fetches")
  Rel(route, norm, "cleans trades")
  Rel(ui, tax, "computes report")
  Rel(ui, tree, "builds zoom table")
  Rel(ui, proof, "signs CSV hash")
```

The tax engine runs in the browser on purpose: when a user types a purchase price, the whole report recalculates instantly with no extra API calls.

## How the tax is worked out

1. Each swap is a transfer of the token given up. Its sale value is the rupee value of what was received (checked against what was given up, as above).
2. The token received becomes a new holding, with that same rupee value as its cost.
3. Sales are matched to holdings first in, first out, per token, across all the wallets entered.
4. Income per Schedule VDA line is `max(0, sale value − cost)`. Losses are reported as ₹0 and never subtracted.
5. Tax is 30% of total income, plus 4% health and education cess. Surcharge for very high incomes is not included. Advance tax instalments are shown once the year's tax reaches ₹10,000.

Financial years run from 1 April to 31 March in Indian time (IST). The rules come from section 115BBH of the Income-tax Act 1961, carried into the Income-tax Act 2025 from 1 April 2026.

**Not covered:** exchange trades, transfers, staking rewards, airdrops, NFT sales, fees and surcharge. This is not tax advice: check your return with a chartered accountant.

## Run it locally

Requirements: Node 20 or newer, and a Coingecko API key on the Analyst plan or above, because the wallet trades endpoint needs it. Hackathon builders can claim one free until 31 December 2026.

```bash
git clone <repo url>
cd vda-ledger
npm install
cp .env.example .env.local   # then put your key in COINGECKO_API_KEY
npm run dev                  # http://localhost:3000, then click "Try a casual trader"
```

Tests cover the tax engine, trade cleaning, the zoom tree and signature checks:

```bash
npm test
```

## Project layout

```
src/lib/tax.ts         Tax engine: FIFO, INR pricing, 30% + cess, Schedule VDA CSV (pure, unit-tested)
src/lib/normalize.ts   Coingecko trades -> swaps: de-dup, net per transaction, price check (unit-tested)
src/lib/tree.ts        Token > sale > lot tree for the results table (unit-tested)
src/lib/coingecko.ts   Server-side Coingecko client with parallel windows, paging, retries and caching
src/lib/proof.ts       Ownership proof: message format, SHA-256, ed25519 verification (unit-tested)
src/lib/wallet.ts      Wallet Standard connect and signMessage
src/app/api/report     API route: validates input, rate-limits, fetches and cleans data
src/components         Report form, results (levels 1-3), verify form, app frame, built with Astryx
```

UI built with [Astryx](https://github.com/meta/astryx), Meta's open source design system, using its form-two-column, dashboard-scorecard and table-tree patterns.

## Screenshots

_To be added._
