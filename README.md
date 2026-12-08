# VDA Ledger

[![CI](https://github.com/SreeramaYeshwanthGowd/vda-ledger/actions/workflows/ci.yml/badge.svg)](https://github.com/SreeramaYeshwanthGowd/vda-ledger/actions/workflows/ci.yml) ![Solana mainnet proof](https://img.shields.io/badge/Solana-mainnet%20proof-14F195) ![Coingecko API](https://img.shields.io/badge/data-Coingecko%20API-8CC351) ![License: MIT](https://img.shields.io/badge/license-MIT-blue)

**Demo video (2:57):** [youtu.be/WLoSezkii3Y](https://youtu.be/WLoSezkii3Y)

Crypto tax for Indian Solana users. Paste a wallet (or connect one), pick a financial year, and it tells you roughly what you owe and gives you the Schedule VDA lines for your ITR.

**Live:** https://vda-ledger.vercel.app. No wallet needed; try one of the sample buttons. Or send a wallet address to [@vdaledger_bot](https://t.me/vdaledger_bot) on Telegram.

**Try in a minute:** click "Try a busy memecoin trader" on the [start page](https://vda-ledger.vercel.app) · see the Solana Action on [/blink](https://vda-ledger.vercel.app/blink) · check a real mainnet proof with "Try a sample proof" on [/verify](https://vda-ledger.vercel.app/verify), or its record on Solana by transaction ("A Solana transaction", then "Try a sample record") · run it yourself with [the steps below](#running-it), with or without a Coingecko key.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Consumer Apps track). All of it was written during the hackathon, starting 2 December 2026: see [Built during the hackathon](#built-during-the-hackathon-from-2-dec-2026).

## For judges: where each criterion lives

| Criterion | Where to look (about a minute each) |
|---|---|
| Usefulness | One specific user: an Indian trader on Jupiter, Raydium or Pump who has to file Schedule VDA. Click "Try a busy memecoin trader" on the [live app](https://vda-ledger.vercel.app) and read the answer line. |
| Coingecko data at work | [How Coingecko API is used](#how-coingecko-api-is-used): eight endpoints, every price and every swap; "Powered by Coingecko API" next to every figure. [Checking the numbers](#checking-the-numbers) shows the chain cross-check. |
| Execution | [Running it](#running-it): `VDA_FIXTURES=1` runs with no key and no network. 314 tests, and a CI run (type check, lint, tests, build, fixture report) shown by the badge above. |
| Solana integration | [How Solana is used](#how-solana-is-used): the Action at [/blink](https://vda-ledger.vercel.app/blink), the Memo "Record on Solana" transaction, wallet-signed proofs, and [/verify](https://vda-ledger.vercel.app/verify) ("Try a sample proof"). |
| Design and demo | The [2:57 video](https://youtu.be/WLoSezkii3Y) and the screenshots below. Made for someone new to crypto: see the "for people new to crypto" entry in the build log. |

## Why

India taxes crypto in a blunt way: 30% on every gain (plus 4% cess), every token-to-token swap counts as a sale, and losses can't be set off against anything, not even gains on the same coin. Indian exchanges give you a tax statement. If you trade on Jupiter, Raydium or Pump, nobody does, and you end up pricing hundreds of swaps in rupees by hand, or guessing.

This does that work for you. It reads every swap the wallet made, values each at its execution price, converts it to rupees at that day's rate, matches costs first-in-first-out and applies the rules.

**Why not KoinX or Koinly?** They also read Solana wallets and produce Schedule VDA ([KoinX's own comparison](https://www.koinx.com/blog/koinx-vs-koinly)), and they cover exchanges, which this doesn't. VDA Ledger is the quick, no-account check for someone who trades on Solana apps: paste an address and the answer is there in seconds, with no sign-up or upload. It says how much of the tax rests on an estimated purchase price, re-reads broken swaps from the chain, and gives you a wallet-signed proof of the file and a blink you can share.

![The answer for the busy sample wallet on 5 December: about ₹5,70,449 owed even though its swaps lost over ₹33.7 lakh overall, split into certain, estimated and ₹0-cost parts](docs/screenshots/2-answer.jpg)

## What you get

The results page goes from the answer down to the evidence, roughly the way a C4 diagram zooms in:

1. **The answer.** "You owe about ₹X", split into the part that's certain, the part based on estimated purchase prices, and the part that counts untraceable tokens at ₹0 cost. It says plainly when you lost money overall and still owe: the busy sample lost ₹33,70,411 on its swaps this year (as of 5 December, 12:20 PM IST) and owes ₹5,70,449, because each gain is taxed on its own. During the year it also shows the next advance-tax instalment, with a box for what you've already paid ("₹4,27,837 still to pay by 15 Dec 2026" when nothing has been), and what selling everything you still hold would add to the bill: today's Coingecko prices for the wallet's live balances (read from Solana), matched against your oldest unsold purchases, with anything that has no visible purchase costed the same way as in the answer. Its lines (small balances grouped on one, each with its token's logo) add up exactly to its totals, and a holding that is large next to its token's pool liquidity is flagged "may not sell at this price".
   You can type what you paid as a total (the default: what most people remember) or per token; a per-token figure over 100 times the sale value is asked about before it's used.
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
| `/coins/usd-coin/market_chart/range?vs_currency=inr` | USDC's rupee price, daily, used as the USD→INR rate (a USDC depeg would show up in it). |
| `/coins/{solana,tether}/market_chart/range?vs_currency=inr` | SOL and USDT in rupees, for estimates. |
| `/onchain/networks/solana/tokens/{address}/ohlcv/day` | Daily candles for other tokens, for estimates: the low prices a sale with nothing else to go on, the close a transfer in when its hour has no candle. |
| `/onchain/networks/solana/tokens/{address}/ohlcv/hour` | Hourly candles, to price a transfer in at the hour it arrived (at most 12 calls a report, 1,000 hours each). |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Token symbols, logos, pool reserves (for the thin-market flag), 30 tokens a call. |
| `/onchain/simple/networks/solana/token_price/{addresses}` | Today's price of everything the wallet still holds, for "if you sold everything today". |

Raw trades need some cleaning before they're usable (`src/lib/normalize.ts`). A few things I ran into:

- The same trade occasionally shows up twice under different ids. They're de-duplicated on pool, tokens and amounts.
- A Jupiter route like SOL → USDC → BONK, or one split across two pools, comes back as several trades. I net each transaction, so the result is the swap the wallet actually made (SOL → BONK).
- Now and then the price on one side is way off: $11.80 of SOL buying "$153" of a memecoin. If the two sides differ by more than 3x, the swap is valued from the SOL/USDC/USDT side and marked "price checked".

Following Coingecko's [attribution guide](https://brand.coingecko.com/resources/attribution-guide), every figure is credited "Powered by Coingecko API" (the line the guide lists for on-chain data as well as prices; most of what this app reads is on-chain), linked to the Coingecko API page, next to the data: under the answer, the breakdown table and the "if you sold today" panel, in every page footer, on the result card image (so the credit travels with blinks, Telegram and X previews), in the blink's result text, in the Telegram bot's caption, and at the end of the detailed CSV. The line lives in one place, `src/lib/credit.ts`.

## How Solana is used

- **Blink.** `https://vda-ledger.vercel.app/tax` is a Solana Action. In a blink-aware wallet or on X it renders as a card: connect, pick the year, and the card turns into your tax for that year, with a button to the full report. Checking signs nothing and needs no SOL. To try it without a blink-aware wallet, [vda-ledger.vercel.app/blink](https://vda-ledger.vercel.app/blink) draws the same card straight from the action's API, and has a sample-wallet button. The result card's image is signed, so a hand-edited URL can't make it show a different number. Finished blink results are kept for 10 minutes (in Upstash when it's set up, so every server instance sees them), which is what lets "Check again" and "Record on Solana" answer at once. The routes are in `src/app/api/actions/tax/`, and they use the same code as the website, so both give the same number.
- **Record on Solana, from the blink.** The result card's second button is a transaction action. `/api/actions/tax/record` answers with an unsigned transaction: one Memo instruction, `vda-ledger:v1:fy=<year>:sha256=<SHA-256 of the ITR file>`, paid and signed by your wallet (a network fee of about 0.000005 SOL; no other funds move). Your wallet shows it and you decide; the server never signs or sends anything. On `/blink` it needs the wallet you connected there (a sample or pasted address can't sign), and the page checks the transaction before passing it on: paid by that wallet, exactly one memo, a VDA Ledger record. The transaction's `links.next` is a `post` callback (`/api/actions/tax/recorded`): once the wallet has sent it, the client posts the signature there, and the server reads the transaction back from Solana (for about 10 s) before it says "Recorded on Solana". Only then is the record listed on `/stats`, and the completed card names `/verify?tx=<signature>` in its text, so it's there in any blink client. If Solana doesn't have it yet, the card says "Sent, waiting for Solana to confirm" and offers Check again. `/verify?tx=` also waits for a just-sent transaction (up to 20 s, "Sent, confirming…") instead of calling it not verified. The memo names the ITR file of the result on the card, and the card's buttons carry that report's "as of" time and the file's SHA-256: "See every swap and download for ITR" rebuilds the report as it stood then (later swaps left out) and says whether the ITR file on screen is that one. It stops being that file if you type a price or pick Business income, and a token whose estimate rests on a daily price still moving on the day of the record can come out a little different later. A result whose prices didn't all load is never recorded or kept: its card offers Check again instead of Record on Solana.
- **Check a record by its transaction.** `/verify` has a second mode, "A Solana transaction": paste the signature, optionally the wallet that should have signed it, and drop the ITR file. It reads the memo over RPC and checks, in this order, that the transaction succeeded, that it carries a VDA Ledger memo, that the expected wallet signed it, that the file's sales (its "Date of Transfer" column) fall in the memo's financial year, and that the file's SHA-256 is the one in the memo, and gives the first thing that's wrong. "Try a sample record" runs it on the mainnet record below.

  <img src="docs/screenshots/4-blink.jpg" alt="The blink preview: the Solana Action's card after 'FY 2026-27 so far' with the sample wallet" width="640">

- **Where people already are.** Blink clients only unfurl actions that are verified in Dialect's Actions Registry ([Solana docs](https://solana.com/docs/advanced/actions)), so until this one is listed there, a link on X shows as a plain link. The same result also travels three other ways:
  - "Share on X" posts a link whose preview is the result card, signed by the server, so the number can't be edited.
  - [@vdaledger_bot](https://t.me/vdaledger_bot) on Telegram answers a pasted wallet address with the card, the breakdown and a link to the full report (`src/app/api/telegram/route.ts`). It runs the same pipeline as the site and the blink.
  - "Open in Phantom / Solflare" deep links, with a QR code on desktop, open the site inside the wallet app on a phone, with the wallet connected.
- **Wallets.** Phantom, Solflare, Backpack and others are picked up through the Wallet Standard. You can also just paste an address, and combine up to three wallets you own (say, your main wallet and a trading-bot wallet). A buy in one is matched to a sell in another, and tokens moved between them aren't counted as new purchases.
- **Proof of ownership.** A wallet address doesn't say who owns it, which matters when you hand a report to a CA. You can sign a message (`solana:signMessage`) that names the wallets, the year and the SHA-256 of both CSVs. With more than one wallet, each of them signs, and `/verify` names any that didn't. You can also write that hash to mainnet in a Memo transaction (`solana:signAndSendTransaction`, under 0.0001 SOL), which gives it a timestamp. `/verify` checks the signature in the browser and reads the memo back over RPC. A real one on mainnet, the sample record: [this memo](https://solscan.io/tx/3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F), confirmed on 3 Dec 2026 at 5:43:15 PM IST and signed by the demo wallet `jtnssjAfm5HjzARL5LgEPE1oMZeJ9zABq1Hk7svhEmB`, records `vda-ledger:v1:fy=2026-27:sha256=2aa1c149bd0abdcf196160e6c1e4f34d8282d322602cfd046bc0c88ff896fa4b`, the hash of that wallet's report. Its proof and CSV are in `public/sample/`, and "Try a sample proof" on `/verify` checks them.
- **On-chain evidence.** Every sale in the table links to its transaction. Where the price feed's version of a swap looks broken, the swap is rebuilt from the transaction's actual balance changes (see "Checking the numbers").

## Tokens with no visible purchase

This was the hardest part. A lot of what people sell came into the wallet some other way: bought on an exchange and sent over, or held before the history starts. Counting those at ₹0 cost is legally the safe reading, but it can easily double the bill, so the app estimates them:

- **Transfers in:** for a token that's sold beyond what the swap history shows being bought, each transfer of it into the wallet becomes its own purchase lot, dated on arrival and priced at the market in the hour it arrived (the close of that hour's Coingecko candle; one `ohlcv/hour` call covers 1,000 hours of a token's arrivals, at most 12 such calls a report, biggest sales first; an arrival past that bound, a listed coin, or an hour in which nothing traded keeps that day's close), and joins the token's swap purchases in time order for FIFO. A token whose sales are all covered by its swap purchases is matched to those alone: its transfers in aren't looked up (that would mean a price history for every such token, on every report).
- **No transfer record** (native SOL, for example): the cost is the *lowest price* between the wallet's first activity and the sale: the lowest of Coingecko's daily candles' lows (each day's low, from the same candles, so no extra call; for SOL, USDC and USDT, which have no onchain candles here, the lowest of their daily prices). It's the most cautious price in the history the app can see, and the purchase date can't land after the sale.

Both are estimates, not a floor: a token bought for less before it reached the wallet (on an exchange, or before the wallet's first activity) has a bigger real gain, so its real price should be typed in.

The strict figure, with those tokens at ₹0 cost, is always shown next to the estimate, and a price you type in replaces the estimate for that token, with the date you bought it if you add one (the ITR asks for a purchase date; without one that cell is left blank rather than guessed). On the busy sample wallet (FY 2026-27, 1,342 swaps up to 5 December, read at 12:20 PM IST) the strict figure is ₹11,07,009 and the estimated one ₹5,70,449. The wallet still trades, so both keep moving.

## Checking the numbers

- **Against the chain:** `scripts/check-against-chain.mjs` takes random swaps from a wallet's last 30 days (transactions with a single trade, so a multi-hop route can't blur the comparison) and compares Coingecko's amounts with the wallet's actual balance changes in each transaction, read over Solana RPC. On the busy sample (5 December, 50 swaps from 5 November to 5 December) the token amounts matched the chain exactly, 50 of 50. The SOL amounts didn't: the wallet always came out worse in SOL than the trade itself, by a median 3.26% (1.07% to 38.36%). The swap amounts are right; the app that built these transactions adds SOL transfers of its own around the swap: about 1% of the trade (in 46 of the 50) and a flat 0.005 SOL (in 48) to other addresses, a trading fee and a tip for fast inclusion by the look of them, which is why the smallest trades show the biggest gaps. Of the 0.852 SOL gap on 42.709 SOL traded, those two come to 0.670 SOL, an exchange's own fees and rent for new token accounts to 0.032 SOL, and 0.150 SOL isn't traced to a transfer by the script. Network fees, priority fees included, are added back before comparing, so none of it is network fees. The tax uses the feed's trade amounts, so these fees aren't counted as a cost, as Indian law says; the swaps rebuilt from the chain (next point) use the wallet's actual balance changes, fees included. Run it yourself with `node --env-file=.env.local scripts/check-against-chain.mjs [wallet] [count] [days] [seed]`; it prints this split.
- **Broken routes:** sometimes Coingecko's feed misses one leg of a multi-hop route. In one real case, 31.8M ZINU went out for 3.93 SOL, but the feed showed 450 USDC being sold as well. Transactions like that (several tokens on one side, or sides that disagree by more than 3x) are read again from Solana itself, and what actually left and arrived in the wallet replaces the feed's version. On the busy wallet that's 176 swaps (as of 5 December, 12:20 PM IST), the count in the report's note; they're marked "checked on-chain" on 183 rows of the table, because a swap with several tokens on one side gets a row for each pair. This uses Helius's parsed-transactions API, 100 per call (`HELIUS_API_KEY`); without the key the report still works, just without this check.
- **On real data:** across the busy wallet's 4,723 Schedule VDA lines (as of 5 December, 12:20 PM IST), no purchase date falls after its sale, and the ITR file's total (₹18,28,363) matches the screen's taxable gains. The website, the blink and the share card give the same figure for it (₹5,70,449).
- **Golden fixtures:** before code was written or changed, sample inputs and their expected outputs were worked out by hand from the law, the ITR form and the Solana Actions spec (`src/lib/golden/`, each case with its working), then tested. Where the code disagreed, the code was fixed; the 24 bugs this found are listed in [docs/judging/golden-bugs.md](docs/judging/golden-bugs.md), from a sale split over three lots losing ₹1 to rounding, to the blink saying "Recorded on Solana" before Solana had the transaction.
- **Tests:** 314 (`npm test`): the tax engine, the ITR file, advance tax, trade cleaning, the estimates, the breakdown table, the proof and memo code, Record on Solana and its checks, every API route, the Telegram replies, the usage counts, the settings, the blink's 15-second budget, the rate limit and the "if you sold today" totals. `.github/workflows/ci.yml` runs the type check, lint, tests, a build and a fixture-mode report on every push.

## The rules it applies

- Each swap is a transfer of the token you gave up. The sale value is what you received, in rupees.
- What you received becomes a new holding at that same value.
- Costs are matched first-in-first-out, per token, across all the wallets you enter.
- Income per line is `max(0, sale value − cost)`. Losses are listed with ₹0 income and never subtracted.
- A sale matched to two or more purchase lots gives one line per lot, each with "nil in case of loss", because the form takes one purchase date per line. That is the cautious reading, and it can only raise the tax. Whether such a sale is one transfer is an open question: if your CA nets the lots within one sale instead, the answer shows that figure too ("If your CA nets lots within one sale: …") whenever it differs.
- Tax = 30% of total income + 4% cess. No surcharge; from ₹50 lakh of gains the answer says one may apply.
- Financial years run 1 April to 31 March, Indian time, starting with FY 2022-23, the first year of the 30% rule.

That's section 115BBH of the Income-tax Act 1961, which carries over into the 2025 Act from April 2026. It isn't tax advice; get your CA to look at the return.

## Limits

- **What's covered.** Swaps in Solana trading apps, as Coingecko's wallet-trades feed lists them. Not covered yet: exchange trades, tokens sent out of the wallet (to other people, or to an exchange and sold there: those tokens' purchases stay in the queue, so a later sale here can be matched to them), staking rewards, airdrops as income, NFT sales, SOL spent on network fees, and the surcharge on very high incomes. The app says the same under every report.
- **Speed.** A wallet's first look reads every swap from Coingecko, all its 30-day windows at once. On a freshly started local production build (5 December) the busy sample's answer (2,162 swaps read) was on screen after 13 s and the casual one's after 9 s. Repeat runs take a few seconds, because what was read is cached in the server's memory (up to 500 responses, the oldest making room).
- **The blink waits at most 15 seconds.** Wallets spin while a blink works, so a press answers within 15 s, with the figure or a "Still reading this wallet's swaps" card that shows no figure and offers Check again. The report keeps running after that answer (Next's `after()`), but only until Vercel stops the function, 60 s after the press (`maxDuration` in `src/app/api/actions/tax/route.ts`). The busy sample's first press on a fresh local server answered with the figure in 8.7 s to 10.5 s (three runs, 5 December); a finished result is kept 10 minutes, so pressing again or "Record on Solana" answers in under a second. A wallet that needs longer than 60 s gets the "still reading" card: what was read stays cached on that server instance, so a later press is quicker if it reaches the same instance, but on a fresh one it starts over. The 15 s include looking up a kept result (at most 2 s of them), and "Record on Solana" keeps a report it had to start running after it answers, as the check does. Each Coingecko attempt gives up after 15 s and is retried, and all attempts of one call end within 45 s; each Helius call gives up after 20 s and is retried, and the whole chain check stops at 25 s (swaps it couldn't check are named under the report, "Run the report again to retry"); a usage-count call to Upstash is dropped after 3 s; so a hung connection can't hold a run on its own. Reading the swaps and then checking the chain one after the other can still, in the worst case, take longer than Vercel's 60 s for one request. Solana RPC calls (what the wallet holds now, proof lookups, the blockhash for signing) also give up after 15 s but aren't retried: you see an error and can try again. The website splits the work into two requests, so it has more room. The Telegram bot replies within 45 s: with the answer, or with "send the address again in a minute" and no figure.
- **Per instance.** Rate limits (30 requests an hour per network, for each API route; on the blink routes 30 an hour per wallet and 300 per network, since a blink client may send every user's press from one address), the response cache and the blink's in-progress runs live in each server instance's memory, so on Vercel they apply per instance, not across all of them. Finished blink results are shared through Upstash when it's set up.
- **Listing on /stats** is opt-in: a result is listed only when its owner ticks the box under the share buttons (a POST). The box doesn't prove ownership, so anyone could list any wallet's public figure; it's the same figure anyone can already work out from the address.
- **Usage counts** need Upstash Redis (`KV_REST_API_URL`, `KV_REST_API_TOKEN`); without it `/stats` says counting is off.

## Built during the hackathon (from 2 Dec 2026)

This isn't an existing project. The first commit is the create-next-app scaffold, on 2 December 2026, and everything after it was built for Long Tail; `git log --reverse` shows the whole history, and pull requests #1 to #22 are the work merged since the first version.

<details>
<summary>Day-by-day build log (2 to 6 December)</summary>

- **2 Dec, first version:** the tax engine (FIFO lots, rupee pricing, 30% + cess, Schedule VDA CSV); the Coingecko wallet-trades client, with duplicate removal and multi-hop netting; market estimates for tokens with no visible purchase; wallet connect and the signed ownership proof; the memo record on Solana and `/verify`; the ITR-format CSV; the report UI.
- **2 Dec, PRs #1 to #18:** multi-wallet reports where every wallet signs; the Solana Action (blink) and its `/blink` preview; steadier estimates (retries, a few prices at a time, failures reported); valuing swaps by the stablecoin side; rebuilding broken swaps from the chain (Helius); signed share cards for X; Open in Phantom or Solflare, with a QR code; the Telegram bot, with `/stats` and group support; the `/stats` usage page.
- **3 Dec, PRs #19 to #22:** a real mainnet sample proof that `/verify` checks; number formatting and fixes from a review round; "if you sold everything today" from live Solana balances and Coingecko prices; the demo script.
- **4 Dec, final polish:** settings left empty after copying `.env.example` no longer break a local run (the rate limit was 0); one financial-year check across the website, blink, share card and bot; the Coingecko credit as its attribution guide asks, on every screen, card, blink and bot reply; the setup steps below, checked with the dev server and a production build.
- **4 Dec, for people new to crypto:** a first-time-user walkthrough in a real browser, then fixes for whatever tripped it up: a card that says what's happening while a wallet loads, and for how long; address mistakes (an Ethereum address, a `.sol` name, a transaction ID) named on the box before anything is fetched; no dead ends (an empty year offers the year before, sample wallets lead to a real signed report); plain words instead of "Tx", "slot" and "swap(s)"; a layout that fits a phone.
- **4 Dec, speed:** the report pipeline runs its independent calls side by side, so the busy sample's first full report went from about 25 s to 12 s; the blink answers within 15 s, with the figure or an honest "still reading" card and a Check again button.
- **4 Dec, review round:** after a strict review of the production build: the "lost money overall, still owes tax" line under the answer and in the blink and bot; certain/estimated/₹0-cost parts that add up to the headline; a breakdown table that fits a phone; Schedule VDA under capital gains or business income, with purchase dates for prices you type; the bot reads years written as 2025-2026, FY25-26 or AY 2026-27; `/api/solana` rate-limited like the other routes; `scripts/check-against-chain.mjs` to re-run the chain check; this Limits section and new screenshots.
- **4 Dec, second review round:** the form folds into one line once a report is in, so the answer comes first; an Apply button next to each typed price; no alarming ceiling figure while prices load; a timeout on every Coingecko, Helius and Solana RPC call; the share card says what it shows when your page differs; the chain check now says where the SOL-side difference goes, and claims that went further than the data (an estimate that "never" understates the tax) are corrected. Then, from a final judge round: "if you sold everything today" adds up line by line and costs held tokens the way the report costs sold ones; the unknown-cost box and the data notes fold into one line each.
- **5 Dec, judge-polish round:** after a review by five AI judges (Claude) ([docs/judging/round-0/](docs/judging/round-0/)), example first: hand-worked golden fixtures for the whole project (tax engine, ITR file, advance tax, trade cleaning, Actions routes, proofs, bot, usage counts) and the 11 bugs they found fixed ([golden-bugs.md](docs/judging/golden-bugs.md)); what you paid typed as a total (default) or per token, with a question when a per-token figure looks like a total; the sample wallets on a phone's first screen; an unpriced swap still uses up the purchases of the token given up; `/api/estimate` refuses date ranges no report asks for; a result listed on `/stats` only when its owner ticks the box; a bounded Coingecko cache, one call per path at a time and a 45 s deadline per call; a Telegram reply within 45 s; "advance tax already paid" and a surcharge note; `/verify` checks the memo's year and shows the memo; screen-reader names for the answer and the breakdown table; token logos and a thin-market flag; a faster first report (every 30-day window at once) and blink results kept 10 minutes; a fixture mode that runs with no key and no network, and a CI workflow; **Record on Solana** from the blink, signed in your own wallet, and `/verify` by transaction. One item was declined: adding transfer-in lots for every sold token (see "Tokens with no visible purchase").
- **5 Dec, judge round 1:** after a review by six AI judges (Claude) ([docs/judging/round-1/](docs/judging/round-1/)), example first again: the blink's record names the file its card was worked out from (the card carries the report's "as of" time and SHA-256, and the full report rebuilds that file) and is never made from a result whose prices failed; "Recorded on Solana" only once Solana has the transaction (a `links.next` callback that lists it on `/stats`), and `/verify?tx=` waits for a just-sent one; deadlines on the blink's store lookup, the chain check and the usage counts; the per-sale reading next to the per-lot answer; "Powered by Coingecko API"; clearer answer wording (no "₹0 certain", which figure to file, the tax change next to Apply, a thin-market share); the holdings cap named; a shorter unknown-cost box and technical details folded on a phone; `engines` and `.nvmrc`; a per-wallet blink rate limit; a float-rounding fix; and a 7-scene demo script. 13 more golden bugs (GB-12 to GB-24). Then estimates from finer Coingecko data: a sale with nothing else to go on is costed at the lowest daily candle low (not close), and a transfer in at the close of the hour it arrived (GB-25, GB-26).

</details>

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
  trader -- "signs proof, records on Solana" --> wallet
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
  web & blink -- "sign, send memo" --> wallet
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
| Solana Action | `/api/actions/tax`, `/api/actions/tax/record`, `/api/actions/tax/recorded`, `/actions.json` |
| Report pipeline | `src/lib/report-data.ts` |
| Usage page | `/stats`, `src/lib/stats.ts` |

The tax engine runs in the browser on purpose, so when you type a purchase price (and press Apply or Enter) everything recalculates at once, without another API call.

```
src/lib/tax.ts         the tax engine: FIFO, INR, 30% + cess, CSV exports
src/lib/normalize.ts   Coingecko trades -> swaps (dedupe, netting, price check)
src/lib/tree.ts        token > sale > lot rows for the breakdown table
src/lib/coingecko.ts   API client: 30-day windows, paging, retries, cache
src/lib/credit.ts      the "Powered by Coingecko API" line and link, used everywhere
src/lib/env.ts         settings, with empty values treated as not set
src/lib/proof.ts       signed-message proof
src/lib/anchor.ts      memo format and checks
src/lib/wallet.ts      Wallet Standard connect, sign, memo transaction
src/lib/memo-tx.ts     the unsigned memo transaction (website and Record on Solana)
src/lib/blink.ts       the blink's 15-second budget and its answer cards
src/lib/blink-client.ts  the /blink page's rules: who can sign, what the action answered, what may go to the wallet
src/lib/share-text.ts  the words of a shared result (post, shared page)
src/lib/golden/        hand-worked golden fixtures and their tests
src/app/api/*          report, estimate and Solana RPC routes
src/components/*       UI
scripts/check-against-chain.mjs   Coingecko's swap amounts vs. the wallet's balance changes on Solana
```

The UI uses [Astryx](https://github.com/meta/astryx), Meta's open source design system.

## Running it

You need Node 22.12 or newer (the test runner needs it; `package.json` says so in `engines`, and `.nvmrc` picks Node 24 LTS for `nvm use`) and a Coingecko API key on the Analyst plan or higher, because the wallet endpoints need it. Long Tail hackathon builders can get Analyst access until 31 December 2026.

```bash
git clone https://github.com/SreeramaYeshwanthGowd/vda-ledger.git
cd vda-ledger
npm install
cp .env.example .env.local   # on Windows: copy .env.example .env.local
# open .env.local and set COINGECKO_API_KEY=<your key>; the rest can stay empty
npm run dev                  # http://localhost:3000
```

Open http://localhost:3000 and click "Try a casual trader" or "Try a busy memecoin trader" (about 1,300 swaps this financial year). A wallet's first run takes several seconds while every swap is read and priced (13 s for the busy one on a fresh production build on 5 December; `npm run dev` is slower the first time, while it compiles); repeat runs take a few seconds. If the key is missing, the page says `COINGECKO_API_KEY is not set`.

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

Demo video (2:57): [youtu.be/WLoSezkii3Y](https://youtu.be/WLoSezkii3Y). Its script is in [docs/demo-script.md](docs/demo-script.md).
