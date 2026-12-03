# VDA Ledger

Crypto tax for Indian Solana users. Paste a wallet (or connect one), pick a financial year, and it tells you roughly what you owe and gives you the Schedule VDA lines for your ITR.

**Live:** https://vda-ledger.vercel.app. No wallet needed; try one of the sample buttons. Or send a wallet address to [@vdaledger_bot](https://t.me/vdaledger_bot) on Telegram.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Consumer Apps track). All of it was written during the hackathon, starting 2 December 2026.

## Why

India taxes crypto in a blunt way: 30% on every gain (plus 4% cess), every token-to-token swap counts as a sale, and losses can't be set off against anything, not even gains on the same coin. Indian exchanges give you a tax statement. If you trade on Jupiter, Raydium or Pump, nobody does, and you end up pricing hundreds of swaps in rupees by hand, or guessing.

This does that work for you. It reads every swap the wallet made, values each at its execution price, converts it to rupees at that day's rate, matches costs first-in-first-out and applies the rules.

![Start page](docs/screenshots/1-start.jpg)

## What you get

The results page goes from the answer down to the evidence, roughly the way a C4 diagram zooms in:

1. **The answer.** "You owe about ₹X", split into the part that's certain, the part based on estimated purchase prices, and the part that counts untraceable tokens as free. During the year it also shows the next advance-tax instalment, and what selling everything you still hold would add to the bill: today's Coingecko prices for the wallet's live balances (read from Solana), matched against your oldest unsold purchases.
2. **Where it comes from.** A table where each token expands into its sales, and each sale into the purchase lots it was matched against. Every sale links to its transaction on Solscan.
3. **Schedule VDA.** A CSV in the ITR form's own layout (seven columns, DD/MM/YYYY dates, whole rupees), a detailed CSV for your CA, and an optional wallet-signed proof.

| | |
|---|---|
| ![The answer](docs/screenshots/2-answer.jpg) | ![Token, sale and lot breakdown](docs/screenshots/3-zoom.jpg) |
| ![Schedule VDA export and proof](docs/screenshots/4-schedule-vda.jpg) | |

There are two sample-wallet buttons on the start page, so you can try it without a wallet.

## How Coingecko API is used

Every number comes from Coingecko. All calls go through the server, so the key never reaches the browser.

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/wallets/{address}/trades` | Every DEX swap the wallet made, with USD prices for both sides at execution. Read in 30-day windows (the endpoint's limit), several in parallel. |
| `/onchain/networks/solana/wallets/{address}/transfers` | Tokens sent into the wallet, used to estimate what they cost (see below). |
| `/coins/usd-coin/market_chart/range?vs_currency=inr` | Daily USD→INR rate. |
| `/coins/{solana,tether}/market_chart/range?vs_currency=inr` | SOL and USDT in rupees, for estimates. |
| `/onchain/networks/solana/tokens/{address}/ohlcv/day` | Daily prices for other tokens, for estimates. |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Token symbols. |
| `/onchain/simple/networks/solana/token_price/{addresses}` | Today's price of everything the wallet still holds, for "if you sold everything today". |

Raw trades need some cleaning before they're usable (`src/lib/normalize.ts`). A few things I ran into:

- The same trade occasionally shows up twice under different ids. They're de-duplicated on pool, tokens and amounts.
- A Jupiter route like SOL → USDC → BONK, or one split across two pools, comes back as several trades. I net each transaction, so the result is the swap the wallet actually made (SOL → BONK).
- Now and then the price on one side is way off: $11.80 of SOL buying "$153" of a memecoin. If the two sides differ by more than 3x, the swap is valued from the SOL/USDC/USDT side and marked "price checked".

Data is credited as "Data by Coingecko API" wherever it's shown, and in the detailed CSV.

## How Solana is used

- **Blink.** `https://vda-ledger.vercel.app/tax` is a Solana Action. In a blink-aware wallet or on X it renders as a card: connect, pick the year, and the card turns into your tax for that year, with a button to the full report. Nothing is signed and it needs no SOL. To try it without a blink-aware wallet, [vda-ledger.vercel.app/blink](https://vda-ledger.vercel.app/blink) draws the same card straight from the action's API, and has a sample-wallet button. The result card's image is signed, so a hand-edited URL can't make it show a different number. The routes are in `src/app/api/actions/tax/`, and they use the same code as the website, so both give the same number.
- **Where people already are.** Blinks only unfurl on X for actions in Dialect's registry, and that's offline as of December 2026. So the same result also travels three other ways:
  - "Share on X" posts a link whose preview is the result card, signed by the server, so the number can't be edited.
  - [@vdaledger_bot](https://t.me/vdaledger_bot) on Telegram answers a pasted wallet address with the card, the breakdown and a link to the full report (`src/app/api/telegram/route.ts`). It runs the same pipeline as the site and the blink.
  - "Open in Phantom / Solflare" deep links, with a QR code on desktop, open the site inside the wallet app on a phone, with the wallet connected.
- **Wallets.** Phantom, Solflare, Backpack and others are picked up through the Wallet Standard. You can also just paste an address, and combine up to three wallets you own (say, your main wallet and a trading-bot wallet). A buy in one is matched to a sell in another, and tokens moved between them aren't counted as new purchases.
- **Proof of ownership.** A wallet address doesn't say who owns it, which matters when you hand a report to a CA. You can sign a message (`solana:signMessage`) that names the wallets, the year and the SHA-256 of both CSVs. With more than one wallet, each of them signs, and `/verify` names any that didn't. You can also write that hash to mainnet in a Memo transaction (`solana:signAndSendTransaction`, under 0.0001 SOL), which gives it a timestamp. `/verify` checks the signature in the browser and reads the memo back over RPC. A real one on mainnet: [this memo](https://solscan.io/tx/3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F) records the hash of a report from a demo wallet. Its proof and CSV are in `public/sample/`, and "Try a sample proof" on `/verify` checks them.
- **On-chain evidence.** Every sale in the table links to its transaction. Where the price feed's version of a swap looks broken, the swap is rebuilt from the transaction's actual balance changes (see "Checking the numbers").

## Tokens with no visible purchase

This was the hardest part. A lot of what people sell came into the wallet some other way: bought on an exchange and sent over, or held before the history starts. Counting those as free (₹0 cost) is legally the safe reading, but it can easily double the bill, so the app estimates them:

- **Transfers in:** each transfer into the wallet becomes its own purchase lot, dated on arrival and priced at that day's market price. FIFO matching uses those lots like any other.
- **No transfer record** (native SOL, for example): the cost is the *lowest* market price between the wallet's first activity and the sale. That can overstate your gain but never understate it, and the purchase date can't land after the sale.

The strict "counted as free" figure is always shown next to the estimate, and a price you type in replaces the estimate for that token. On the busy sample wallet (FY 2026-27, over 1,300 swaps by early December) the strict figure is over ₹10 lakh and the estimated one over ₹5.5 lakh. The wallet still trades, so both keep moving.

## Checking the numbers

- **Against the chain:** I took 50 random swaps and compared Coingecko's amounts with the wallet's actual balance changes from Solana RPC. All 50 token amounts matched exactly. On the SOL side the wallet always paid a bit more than the trade itself (median 2.5%). That's trading-bot fees, priority fees and tips, which Indian law doesn't let you deduct anyway.
- **Broken routes:** sometimes Coingecko's feed misses one leg of a multi-hop route. In one real case, 31.8M ZINU went out for 3.93 SOL, but the feed showed 450 USDC being sold as well. Transactions like that (several tokens on one side, or sides that disagree by more than 3x) are read again from Solana itself, and what actually left and arrived in the wallet replaces the feed's version. On the busy wallet that's 175 transactions; they're marked "checked on-chain" in the table. This uses Helius's parsed-transactions API, 100 per call (`HELIUS_API_KEY`); without the key the report still works, just without this check.
- **On real data:** across the busy wallet's 4,600+ Schedule VDA lines (as of 3 December), no purchase date falls after its sale, and the CSV total matches the screen.
- **Unit tests:** the tax engine, trade cleaning, the estimates, the breakdown table and the proof/memo code all have tests (`npm test`).

## The rules it applies

- Each swap is a transfer of the token you gave up. The sale value is what you received, in rupees.
- What you received becomes a new holding at that same value.
- Costs are matched first-in-first-out, per token, across all the wallets you enter.
- Income per line is `max(0, sale value − cost)`. Losses are listed with ₹0 income and never subtracted.
- Tax = 30% of total income + 4% cess. No surcharge.
- Financial years run 1 April to 31 March, Indian time.

That's section 115BBH of the Income-tax Act 1961, which carries over into the 2025 Act from April 2026. It isn't tax advice; get your CA to look at the return.

Not covered yet: exchange trades, staking rewards, airdrops as income, NFT sales, fees and surcharge.

## Architecture

Two levels of the C4 model: who uses it and what it talks to, then what's inside.

**Level 1: system context**

```mermaid
flowchart LR
  trader(["Trader in India<br/><i>person</i>"])
  ca(["CA<br/><i>person</i>"])
  vda["<b>VDA Ledger</b>"]
  cg["Coingecko API"]
  helius["Helius"]
  sol["Solana"]
  wallet["Wallet"]
  social["Telegram, X"]

  trader -- "checks tax" --> vda
  trader -- "signs proof" --> wallet
  wallet -- "memo tx" --> sol
  ca -- "verifies proof" --> vda
  vda -- "swaps, prices" --> cg
  vda -- "broken swaps" --> helius
  vda -- "reads memo" --> sol
  vda -- "bot, share cards" --> social

  classDef person fill:#1f3a68,stroke:#1f3a68,color:#fff
  classDef system fill:#f26b1d,stroke:#c2540f,color:#fff
  classDef ext fill:#6b7280,stroke:#4b5563,color:#fff
  class trader,ca person
  class vda system
  class cg,helius,sol,wallet,social ext
```

**Level 2: containers**

```mermaid
flowchart LR
  user(["Trader<br/><i>person</i>"])

  subgraph app["VDA Ledger · Next.js on Vercel"]
    direction LR
    subgraph entry[" "]
      direction TB
      web["<b>Website</b><br/>tax engine runs<br/>in the browser"]
      bot["<b>Telegram bot</b>"]
      blink["<b>Solana Action</b>"]
    end
    pipeline["<b>Report pipeline</b><br/>same code for<br/>all three"]
  end

  wallet["Wallet<br/>extension"]
  cg["Coingecko API"]
  helius["Helius"]
  rpc["Solana RPC"]
  redis["Upstash Redis<br/><i>/stats counts</i>"]

  user --> web & bot & blink
  web & bot & blink --> pipeline
  pipeline -- "swaps, prices" --> cg
  pipeline -- "broken routes" --> helius
  web -- "sign, send memo" --> wallet
  web -- "read memo" --> rpc
  pipeline -- "usage" --> redis

  classDef person fill:#1f3a68,stroke:#1f3a68,color:#fff
  classDef container fill:#f26b1d,stroke:#c2540f,color:#fff
  classDef ext fill:#6b7280,stroke:#4b5563,color:#fff
  class user person
  class web,bot,blink,pipeline container
  class cg,helius,rpc,redis,wallet ext
  style entry fill:none,stroke:none
```

| Container | Where |
|---|---|
| Website | `src/app/page.tsx`, `src/components/*` |
| API routes | `/api/report`, `/api/estimate`, `/api/share`, `/api/solana`, `/api/stats/proof` |
| Telegram bot | `/api/telegram` |
| Solana Action | `/api/actions/tax`, `/actions.json` |
| Report pipeline | `src/lib/report-data.ts` |
| Usage page | `/stats`, `src/lib/stats.ts` |

The tax engine runs in the browser on purpose, so when you type a purchase price everything recalculates instantly without another API call.

```
src/lib/tax.ts         the tax engine: FIFO, INR, 30% + cess, CSV exports
src/lib/normalize.ts   Coingecko trades -> swaps (dedupe, netting, price check)
src/lib/tree.ts        token > sale > lot rows for the breakdown table
src/lib/coingecko.ts   API client: 30-day windows, paging, retries, cache
src/lib/proof.ts       signed-message proof
src/lib/anchor.ts      memo format and checks
src/lib/wallet.ts      Wallet Standard connect, sign, memo transaction
src/app/api/*          report, estimate and Solana RPC routes
src/components/*       UI
```

The UI uses [Astryx](https://github.com/meta/astryx), Meta's open source design system.

## Running it

You need Node 20+ and a Coingecko key on the Analyst plan or higher, because the wallet endpoints need it. Hackathon builders get one free until 31 December.

```bash
git clone https://github.com/SreeramaYeshwanthGowd/vda-ledger.git
cd vda-ledger
npm install
cp .env.example .env.local   # add COINGECKO_API_KEY
npm run dev                  # http://localhost:3000
```

Then click "Try a busy memecoin trader". To run the tests:

```bash
npm test
```

A rough script for the demo video is in [docs/demo-script.md](docs/demo-script.md).
