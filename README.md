# VDA Ledger

Crypto tax for Indian Solana users. Paste a wallet (or connect one), pick a financial year, and it tells you roughly what you owe and gives you the Schedule VDA lines for your ITR.

**Live:** https://vda-ledger.vercel.app. No wallet needed; try one of the sample buttons. Or send a wallet address to [@vdaledger_bot](https://t.me/vdaledger_bot) on Telegram.

**Try in a minute:** click "Try a busy memecoin trader" on the [start page](https://vda-ledger.vercel.app) · see the Solana Action on [/blink](https://vda-ledger.vercel.app/blink) · check a real mainnet proof with "Try a sample proof" on [/verify](https://vda-ledger.vercel.app/verify) · run it yourself with [the steps below](#running-it).

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Consumer Apps track). All of it was written during the hackathon, starting 2 December 2026: see [Built during the hackathon](#built-during-the-hackathon-from-2-dec-2026).

## Why

India taxes crypto in a blunt way: 30% on every gain (plus 4% cess), every token-to-token swap counts as a sale, and losses can't be set off against anything, not even gains on the same coin. Indian exchanges give you a tax statement. If you trade on Jupiter, Raydium or Pump, nobody does, and you end up pricing hundreds of swaps in rupees by hand, or guessing.

This does that work for you. It reads every swap the wallet made, values each at its execution price, converts it to rupees at that day's rate, matches costs first-in-first-out and applies the rules.

**Why not KoinX or Koinly?** They also read Solana wallets and produce Schedule VDA ([KoinX's own comparison](https://www.koinx.com/blog/koinx-vs-koinly)), and they cover exchanges, which this doesn't. VDA Ledger is the quick, no-account check for someone who trades on Solana apps: paste an address and the answer is there in seconds, with no sign-up or upload. It says how much of the tax rests on an estimated purchase price, re-reads broken swaps from the chain, and gives you a wallet-signed proof of the file and a blink you can share.

![The answer for the busy sample wallet: about ₹5,72,308 owed even though its swaps lost ₹32,99,883 overall, split into certain, estimated and ₹0-cost parts](docs/screenshots/2-answer.jpg)

## What you get

The results page goes from the answer down to the evidence, roughly the way a C4 diagram zooms in:

1. **The answer.** "You owe about ₹X", split into the part that's certain, the part based on estimated purchase prices, and the part that counts untraceable tokens at ₹0 cost. It says plainly when you lost money overall and still owe: the busy sample lost ₹32,99,883 on its swaps this year and owes ₹5,72,308, because each gain is taxed on its own. During the year it also shows the next advance-tax instalment, and what selling everything you still hold would add to the bill: today's Coingecko prices for the wallet's live balances (read from Solana), matched against your oldest unsold purchases, with anything that has no visible purchase costed the same way as in the answer. Its lines (small balances grouped on one) add up exactly to its totals.
2. **Where it comes from.** A table where each token expands into its sales, and each sale into the purchase lots it was matched against. Every sale links to its transaction on Solscan. On a phone it narrows to what was sold, for how much, and the taxable part.
3. **Schedule VDA.** A CSV in the ITR form's own layout (seven columns, DD/MM/YYYY dates, whole rupees), under capital gains or business income, a detailed CSV for your CA, and an optional wallet-signed proof.

| Where it comes from | Your Schedule VDA |
|---|---|
| ![Token, sale and purchase-lot breakdown with Solscan links](docs/screenshots/3-zoom.jpg) | ![Schedule VDA downloads and the wallet-signed proof](docs/screenshots/4-schedule-vda.jpg) |

There are two sample-wallet buttons on the start page, so you can try it without a wallet.

## How Coingecko API is used

Every price and exchange rate in the report comes from Coingecko, and so does the list of swaps itself. Two things come from Solana instead: the amounts of the swaps whose feed legs look broken (re-read from the transaction, see "Checking the numbers"), and the balances the wallet holds now. All Coingecko calls go through the server, so the key never reaches the browser.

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

Following Coingecko's [attribution guide](https://brand.coingecko.com/resources/attribution-guide), every figure is credited "Data provided by Coingecko", linked to the Coingecko API page, next to the data: under the answer, the breakdown table and the "if you sold today" panel, in every page footer, on the result card image (so the credit travels with blinks, Telegram and X previews), in the blink's result text, in the Telegram bot's caption, and at the end of the detailed CSV. The line lives in one place, `src/lib/credit.ts`.

## How Solana is used

- **Blink.** `https://vda-ledger.vercel.app/tax` is a Solana Action. In a blink-aware wallet or on X it renders as a card: connect, pick the year, and the card turns into your tax for that year, with a button to the full report. Nothing is signed and it needs no SOL. To try it without a blink-aware wallet, [vda-ledger.vercel.app/blink](https://vda-ledger.vercel.app/blink) draws the same card straight from the action's API, and has a sample-wallet button. The result card's image is signed, so a hand-edited URL can't make it show a different number. The result card also has **Record on Solana**: `/api/actions/tax/record` answers with an unsigned transaction, one Memo instruction `vda-ledger:v1:fy=<year>:sha256=<SHA-256 of the ITR file>` paid by your wallet, which your wallet shows you to sign (a network fee of about 0.000005 SOL); "Check by transaction" on `/verify` then checks the ITR file against it. The server never signs or sends anything. Finished blink results are kept for 10 minutes (in Upstash when it's set up, so every server instance sees them), which is what lets "Check again" and "Record on Solana" answer at once. The routes are in `src/app/api/actions/tax/`, and they use the same code as the website, so both give the same number.

  <img src="docs/screenshots/4-blink.jpg" alt="The blink preview: the Solana Action's card after 'FY 2026-27 so far' with the sample wallet" width="640">

- **Where people already are.** Blink clients only unfurl actions that are verified in Dialect's Actions Registry ([Solana docs](https://solana.com/docs/advanced/actions)), so until this one is listed there, a link on X shows as a plain link. The same result also travels three other ways:
  - "Share on X" posts a link whose preview is the result card, signed by the server, so the number can't be edited.
  - [@vdaledger_bot](https://t.me/vdaledger_bot) on Telegram answers a pasted wallet address with the card, the breakdown and a link to the full report (`src/app/api/telegram/route.ts`). It runs the same pipeline as the site and the blink.
  - "Open in Phantom / Solflare" deep links, with a QR code on desktop, open the site inside the wallet app on a phone, with the wallet connected.
- **Wallets.** Phantom, Solflare, Backpack and others are picked up through the Wallet Standard. You can also just paste an address, and combine up to three wallets you own (say, your main wallet and a trading-bot wallet). A buy in one is matched to a sell in another, and tokens moved between them aren't counted as new purchases.
- **Proof of ownership.** A wallet address doesn't say who owns it, which matters when you hand a report to a CA. You can sign a message (`solana:signMessage`) that names the wallets, the year and the SHA-256 of both CSVs. With more than one wallet, each of them signs, and `/verify` names any that didn't. You can also write that hash to mainnet in a Memo transaction (`solana:signAndSendTransaction`, under 0.0001 SOL), which gives it a timestamp. `/verify` checks the signature in the browser and reads the memo back over RPC. A real one on mainnet: [this memo](https://solscan.io/tx/3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F) records the hash of a report from a demo wallet. Its proof and CSV are in `public/sample/`, and "Try a sample proof" on `/verify` checks them.
- **On-chain evidence.** Every sale in the table links to its transaction. Where the price feed's version of a swap looks broken, the swap is rebuilt from the transaction's actual balance changes (see "Checking the numbers").

## Tokens with no visible purchase

This was the hardest part. A lot of what people sell came into the wallet some other way: bought on an exchange and sent over, or held before the history starts. Counting those at ₹0 cost is legally the safe reading, but it can easily double the bill, so the app estimates them:

- **Transfers in:** for a token that's sold beyond what the swap history shows being bought, each transfer of it into the wallet becomes its own purchase lot, dated on arrival and priced at that day's market price, and joins the token's swap purchases in time order for FIFO. A token whose sales are all covered by its swap purchases is matched to those alone: its transfers in aren't looked up (that would mean a price history for every such token, on every report).
- **No transfer record** (native SOL, for example): the cost is the *lowest* market price between the wallet's first activity and the sale, the most cautious price in the history the app can see, and the purchase date can't land after the sale.

Both are estimates, not a floor: a token bought for less before it reached the wallet (on an exchange, or before the wallet's first activity) has a bigger real gain, so its real price should be typed in.

The strict figure, with those tokens at ₹0 cost, is always shown next to the estimate, and a price you type in replaces the estimate for that token, with the date you bought it if you add one (the ITR asks for a purchase date; without one that cell is left blank rather than guessed). On the busy sample wallet (FY 2026-27, 1,332 swaps up to 4 December) the strict figure is ₹10,83,755 and the estimated one ₹5,72,308. The wallet still trades, so both keep moving.

## Checking the numbers

- **Against the chain:** `scripts/check-against-chain.mjs` takes random swaps from a wallet's last 30 days (transactions with a single trade, so a multi-hop route can't blur the comparison) and compares Coingecko's amounts with the wallet's actual balance changes in each transaction, read over Solana RPC. On the busy sample (4 December, 50 swaps) the token amounts matched the chain exactly, 50 of 50. The SOL amounts didn't: the wallet always came out worse in SOL than the trade itself, by a median 3.28% (1.07% to 35.32%). The swap amounts are right; the app that built these transactions adds SOL transfers of its own around the swap. In 48 of the 50 it sends about 1% of the trade and a flat 0.005 SOL to other addresses (a trading fee and a tip for fast inclusion, by the look of them), which is why the smallest trades show the biggest gaps: 0.005 SOL is a third of a 0.0146 SOL sale. Of the 0.865 SOL gap on 41.16 SOL traded, those two come to 0.66 SOL, an exchange's own fees and rent for new token accounts to 0.06 SOL, and 0.14 SOL isn't traced to a transfer by the script. Network fees, priority fees included, are added back before comparing, so none of it is network fees. The tax uses the feed's trade amounts, so these fees aren't counted as a cost, as Indian law says; the swaps rebuilt from the chain (next point) use the wallet's actual balance changes, fees included. Run it yourself with `node --env-file=.env.local scripts/check-against-chain.mjs [wallet] [count] [days] [seed]`; it prints this split.
- **Broken routes:** sometimes Coingecko's feed misses one leg of a multi-hop route. In one real case, 31.8M ZINU went out for 3.93 SOL, but the feed showed 450 USDC being sold as well. Transactions like that (several tokens on one side, or sides that disagree by more than 3x) are read again from Solana itself, and what actually left and arrived in the wallet replaces the feed's version. On the busy wallet that's 176 transactions (as of 4 December); they're marked "checked on-chain" in the table. This uses Helius's parsed-transactions API, 100 per call (`HELIUS_API_KEY`); without the key the report still works, just without this check.
- **On real data:** across the busy wallet's 4,707 Schedule VDA lines (as of 4 December), no purchase date falls after its sale, and the CSV total matches the screen. The website, the blink and the share card give the same figure for it (₹5,72,308).
- **Unit tests:** the tax engine, trade cleaning, the estimates, the breakdown table, the proof/memo code, the settings, the blink's 15-second budget, the rate limit and the "if you sold today" totals all have tests (`npm test`, 80 of them).

## The rules it applies

- Each swap is a transfer of the token you gave up. The sale value is what you received, in rupees.
- What you received becomes a new holding at that same value.
- Costs are matched first-in-first-out, per token, across all the wallets you enter.
- Income per line is `max(0, sale value − cost)`. Losses are listed with ₹0 income and never subtracted.
- Tax = 30% of total income + 4% cess. No surcharge.
- Financial years run 1 April to 31 March, Indian time, starting with FY 2022-23, the first year of the 30% rule.

That's section 115BBH of the Income-tax Act 1961, which carries over into the 2025 Act from April 2026. It isn't tax advice; get your CA to look at the return.

## Limits

- **What's covered.** Swaps in Solana trading apps, as Coingecko's wallet-trades feed lists them. Not covered yet: exchange trades, tokens sent out of the wallet (to other people, or to an exchange and sold there: those tokens' purchases stay in the queue, so a later sale here can be matched to them), staking rewards, airdrops as income, NFT sales, SOL spent on network fees, and the surcharge on very high incomes. The app says the same under every report.
- **Speed.** A wallet's first look reads every swap from Coingecko: 5 to 15 seconds for most wallets, up to about 30 for one with thousands of swaps. Repeat runs take a few seconds, because what was read is cached in the server's memory.
- **The blink waits at most 15 seconds.** Wallets spin while a blink works, so a press answers within 15 s, with the figure or a "Still reading this wallet's swaps" card that shows no figure and offers Check again. The report keeps running after that answer (Next's `after()`), but only until Vercel stops the function, 60 s after the press (`maxDuration` in `src/app/api/actions/tax/route.ts`). The busy sample takes 12 to 26 s cold, so it finishes within one press. A wallet that needs longer than 60 s can't: what was read stays cached on that server instance, so a later press is quicker if it reaches the same instance, but on a fresh one it starts over. Each Coingecko call gives up after 15 s and each Helius call after 20 s, and both are retried, so a hung connection can't hold a run on its own. Solana RPC calls (what the wallet holds now, proof lookups, the blockhash for signing) also give up after 15 s but aren't retried: you see an error and can try again. The website splits the work into two requests, so it has more room.
- **Per instance.** Rate limits (30 requests an hour per network, for each API route), the response cache and the blink's in-progress runs live in each server instance's memory, so on Vercel they apply per instance, not across all of them.
- **Usage counts** need Upstash Redis (`KV_REST_API_URL`, `KV_REST_API_TOKEN`); without it `/stats` says counting is off.

## Built during the hackathon (from 2 Dec 2026)

This isn't an existing project. The first commit is the create-next-app scaffold, on 2 December 2026, and everything after it was built for Long Tail; `git log --reverse` shows the whole history, and pull requests #1 to #22 are the work merged since the first version.

- **2 Dec, first version:** the tax engine (FIFO lots, rupee pricing, 30% + cess, Schedule VDA CSV); the Coingecko wallet-trades client, with duplicate removal and multi-hop netting; market estimates for tokens with no visible purchase; wallet connect and the signed ownership proof; the memo record on Solana and `/verify`; the ITR-format CSV; the report UI.
- **2 Dec, PRs #1 to #18:** multi-wallet reports where every wallet signs; the Solana Action (blink) and its `/blink` preview; steadier estimates (retries, a few prices at a time, failures reported); valuing swaps by the stablecoin side; rebuilding broken swaps from the chain (Helius); signed share cards for X; Open in Phantom or Solflare, with a QR code; the Telegram bot, with `/stats` and group support; the `/stats` usage page.
- **3 Dec, PRs #19 to #22:** a real mainnet sample proof that `/verify` checks; number formatting and fixes from a review round; "if you sold everything today" from live Solana balances and Coingecko prices; the demo script.
- **4 Dec, final polish:** settings left empty after copying `.env.example` no longer break a local run (the rate limit was 0); one financial-year check across the website, blink, share card and bot; the Coingecko credit as its attribution guide asks, on every screen, card, blink and bot reply; the setup steps below, checked with the dev server and a production build.
- **4 Dec, for people new to crypto:** a first-time-user walkthrough in a real browser, then fixes for whatever tripped it up: a card that says what's happening while a wallet loads, and for how long; address mistakes (an Ethereum address, a `.sol` name, a transaction ID) named on the box before anything is fetched; no dead ends (an empty year offers the year before, sample wallets lead to a real signed report); plain words instead of "Tx", "slot" and "swap(s)"; a layout that fits a phone.
- **4 Dec, speed:** the report pipeline runs its independent calls side by side, so the busy sample's first full report went from about 25 s to 12 s; the blink answers within 15 s, with the figure or an honest "still reading" card and a Check again button.
- **4 Dec, review round:** after a strict review of the production build: the "lost money overall, still owes tax" line under the answer and in the blink and bot; certain/estimated/₹0-cost parts that add up to the headline; a breakdown table that fits a phone; Schedule VDA under capital gains or business income, with purchase dates for prices you type; the bot reads years written as 2025-2026, FY25-26 or AY 2026-27; `/api/solana` rate-limited like the other routes; `scripts/check-against-chain.mjs` to re-run the chain check; this Limits section and new screenshots.
- **4 Dec, second review round:** the form folds into one line once a report is in, so the answer comes first; an Apply button next to each typed price; no alarming ceiling figure while prices load; a timeout on every Coingecko, Helius and Solana RPC call; the share card says what it shows when your page differs; the chain check now says where the SOL-side difference goes, and claims that went further than the data (an estimate that "never" understates the tax) are corrected. Then, from a final judge round: "if you sold everything today" adds up line by line and costs held tokens the way the report costs sold ones; the unknown-cost box and the data notes fold into one line each.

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
| API routes | `/api/report`, `/api/estimate`, `/api/holdings`, `/api/share`, `/api/solana`, `/api/stats/proof` |
| Telegram bot | `/api/telegram` |
| Solana Action | `/api/actions/tax`, `/api/actions/tax/record`, `/actions.json` |
| Report pipeline | `src/lib/report-data.ts` |
| Usage page | `/stats`, `src/lib/stats.ts` |

The tax engine runs in the browser on purpose, so when you type a purchase price (and press Apply or Enter) everything recalculates at once, without another API call.

```
src/lib/tax.ts         the tax engine: FIFO, INR, 30% + cess, CSV exports
src/lib/normalize.ts   Coingecko trades -> swaps (dedupe, netting, price check)
src/lib/tree.ts        token > sale > lot rows for the breakdown table
src/lib/coingecko.ts   API client: 30-day windows, paging, retries, cache
src/lib/credit.ts      the "Data provided by Coingecko" line and link, used everywhere
src/lib/env.ts         settings, with empty values treated as not set
src/lib/proof.ts       signed-message proof
src/lib/anchor.ts      memo format and checks
src/lib/wallet.ts      Wallet Standard connect, sign, memo transaction
src/lib/blink.ts       the blink's 15-second budget and its answer cards
src/app/api/*          report, estimate and Solana RPC routes
src/components/*       UI
scripts/check-against-chain.mjs   Coingecko's swap amounts vs. the wallet's balance changes on Solana
```

The UI uses [Astryx](https://github.com/meta/astryx), Meta's open source design system.

## Running it

You need Node 22.12 or newer (the test runner needs it; Node 24 LTS is a good choice) and a Coingecko API key on the Analyst plan or higher, because the wallet endpoints need it. Long Tail hackathon builders can get Analyst access until 31 December 2026.

```bash
git clone https://github.com/SreeramaYeshwanthGowd/vda-ledger.git
cd vda-ledger
npm install
cp .env.example .env.local   # on Windows: copy .env.example .env.local
# open .env.local and set COINGECKO_API_KEY=<your key>; the rest can stay empty
npm run dev                  # http://localhost:3000
```

Open http://localhost:3000 and click "Try a casual trader" or "Try a busy memecoin trader" (about 1,300 swaps this financial year). A wallet's first run takes 5 to 15 seconds while every swap is read and priced, up to about 30 for the busy one; repeat runs take a few seconds. If the key is missing, the page says `COINGECKO_API_KEY is not set`.

**No key yet?** Set `VDA_FIXTURES=1` in `.env.local` instead (or leave the key empty and run `VDA_FIXTURES=1 npm run dev`) and open http://localhost:3000/?wallet=8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV&fy=2026-27. That's a made-up wallet with five swaps in hand-made data shaped like Coingecko's responses (`src/lib/fixtures.ts`), not real or recorded data; nothing goes over the network. Its answer is ₹37,128 (₹63,648 counting its first USDC at ₹0 cost), worked out by hand in `src/lib/golden/fixture-mode.golden.test.ts`. Any other wallet shows no swaps in this mode.

Only the Coingecko key is required:

| Setting | What it adds |
|---|---|
| `COINGECKO_API_KEY` | Required. Analyst plan or above. |
| `HELIUS_API_KEY` | Re-reads swaps whose price-feed legs look broken from the Solana transaction itself ("checked on-chain"). Without it those swaps are used as the feed has them. |
| `SOLANA_RPC_URL` | Your own RPC for `/verify` and the memo transaction. Default: Helius when its key is set, else the public mainnet RPC. |
| `TELEGRAM_BOT_TOKEN` | The bot's webhook at `/api/telegram`. Point the bot's webhook there with `secret_token` set to `webhookSecret()` from `src/lib/telegram.ts`. |
| `RATE_LIMIT_PER_HOUR` | Requests per IP per hour, for each API route. Default 30. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis for the `/stats` usage page. Without them nothing is counted. `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` work too. |
| `CARD_SECRET` | Key for signing result cards and share links. Default: derived from `COINGECKO_API_KEY`. Set it if you'd rather the two differ. |
| `TELEGRAM_BOT_USERNAME` | The bot's username, for its share links. Default `vdaledger_bot`. |
| `COINGECKO_API_BASE` | Coingecko's API address. Default `https://pro-api.coingecko.com/api/v3`. |
| `VDA_FIXTURES` | `1` runs the app with no key and no network, on hand-made test data for one synthetic wallet (below). |

Tests and a production build:

```bash
npm test        # unit tests (vitest)
npm run build
npm start       # http://localhost:3000
node --env-file=.env.local scripts/check-against-chain.mjs   # Coingecko's amounts vs. Solana, 50 random swaps
```

A rough script for the demo video is in [docs/demo-script.md](docs/demo-script.md).
