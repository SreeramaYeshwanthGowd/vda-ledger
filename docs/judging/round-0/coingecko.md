## Coingecko data at work judge (Claude Fable 5.2)

Score: 8/10. That is top-five material on this criterion among ~90. A likely first-place entry would match this depth and also show Coingecko data doing a visible job on screen (a chart, a liquidity or risk signal); here it is nearly all plumbing behind rupee figures.

### Top issues that cost points

1. **Coingecko is fetched richly but shown thinly.** `/tokens/multi` is called for every mint, yet only `symbol` is kept (`src/lib/coingecko.ts:196-200`). The same response carries liquidity, logo and price fields that are discarded. In the browser, "If you sold everything you hold today" values one memecoin (Warren) at ₹2,18,768 out of ₹2,20,351 with no liquidity check. For a memecoin wallet that is the weakest number on the page.

2. **Rupee conversion is daily and uses USDC as a proxy, while the script says "at the moment it happened".** USD price is at execution (`src/lib/normalize.ts:124-125`). INR is the last daily USDC/INR point at or before the trade (`src/lib/coingecko.ts:140-148,230-232`; `src/lib/tax.ts:209-220,327`). The README (line 41) and the page ("at that day's dollar rate") say this accurately. `narration.txt:24` and `docs/demo-script.md:26` blur it. Intraday INR moves are small, but a judge who reads the code will notice.

3. **"Every number comes from Coingecko" overclaims** (`README.md:35`, `submission.md:27`, `narration.txt:70`). Amounts for 176 repaired swaps come from Helius (`README.md:83`; `src/lib/normalize.ts:134-149`). Holdings balances come from Solana RPC (`src/lib/report-data.ts:32`). "Every price" would be true.

4. **Estimates use daily closes only.** A transfer-in lot is priced at that day's close (`src/lib/coingecko.ts:155-166`; `src/lib/report-data.ts:157,179`), and "lowest price" is the lowest daily close (`src/lib/tax.ts:266-274`). A pump token can move 10x within a day, and ₹1,70,913 of the sample's ₹5,72,339 rests on these estimates.

5. **Resilience is per instance and has gaps.**
   - The cache is an in-memory `Map` that is wiped entirely once it passes 500 entries (`src/lib/coingecko.ts:31,68`), which a few busy wallets will reach.
   - Identical concurrent calls are not de-duplicated, and `Retry-After` is not read (`src/lib/coingecko.ts:59-62`).
   - `tokenUsdNow` has no per-batch catch, so one failed batch fails the whole holdings panel (`src/lib/coingecko.ts:214-225`), unlike `tokenSymbols` (`:201`).
   - `tokenUsdOn` is dead code (`src/lib/coingecko.ts:174`).

Nit: the credit reads "Coingecko" (`src/lib/credit.ts:5`). I believe the guide's approved line is spelled "CoinGecko" but did not open it to check; worth confirming.

### What would move it to 9-10

1. **Keep liquidity and logo from the `/tokens/multi` call you already make.** Flag holdings whose value exceeds a share of pool liquidity ("may not sell at this price") and show token logos in the table. No extra API calls. [buildable: cheap]
2. **Fix the wording.** Say "each swap priced in dollars at the second it happened, in rupees at that day's rate" and "every price comes from Coingecko" in the README, submission and narration. [buildable: cheap] and [user-only: re-record video]
3. **Price transfer-in lots from minute or hour candles at arrival time** for the top few estimated tokens by tax impact. This uses the same OHLCV endpoint with a different timeframe. [buildable: medium]
4. **Show a small price chart in the expanded token row** with buy and sell markers from the daily series already loaded. It makes the data visible in the three-minute demo. [buildable: medium]
5. **Add a token info or security signal for held tokens** (for example a "can't be sold / honeypot" flag next to the "15 tokens have no market price" line), if the Analyst plan exposes it. I did not check availability. [buildable: medium]
6. **Harden the client.** Add a per-batch catch in `tokenUsdNow`, evict oldest entries instead of clearing the cache, de-duplicate in-flight calls, and delete `tokenUsdOn`. [buildable: cheap]
7. **Take today's USD/INR from `/simple/price` in INR** for the sold-today panel. It currently uses the last daily point (`src/components/ReportApp.tsx:500`). [buildable: cheap]

### What is already strong

- **The data drives the product.** Without the wallet-trades endpoint there is no app. Seven endpoints are used, and the README table (lines 37-45) matches the code one-for-one (`src/lib/coingecko.ts:127,136,147,160,197,217`).
- **It treats the feed critically.** It de-duplicates trades (`src/lib/normalize.ts:98-108`), nets multi-hop routes (`:110-132`), re-values swaps whose sides disagree by more than 3x from the stablecoin or SOL side (`:167-184`), clamps stablecoins to $1 (`:156-162`), and surfaces Coingecko's `is_anomalous` flag to the user (`src/lib/report-data.ts:102-105`). `scripts/check-against-chain.mjs` audits the feed against chain data, with results published in `README.md:82`. Few entries will do this.
- **The client is sound.** The key stays server-side (`src/lib/coingecko.ts:1,47`). It reads 30-day windows with cursor paging, 8 at a time (`:96-123`), and sets cache lifetimes by data age: a day for closed windows, a minute for the current one (`:105`). Calls time out after 15 s and retry with backoff on 429 and 5xx (`:34,59`). Error messages are in plain words (`:21-28`) and tested (`src/lib/coingecko.test.ts`).
- **Attribution is thorough and comes from one source** (`src/lib/credit.ts`). In the browser I saw the linked "Data provided by Coingecko" under the answer, under the sold-today panel, under the breakdown table and in the footer. In code it is also on the share card (`src/app/api/actions/tax/card/route.tsx:57`), the blink text (`src/lib/blink.ts:81`), the Telegram reply (`src/app/api/telegram/route.ts:15`) and the detailed CSV (`src/lib/tax.ts:595`).
- **It is honest about limits.** The README says native SOL transfers are not in the feed (`src/lib/coingecko.ts:134`), states what is covered (`README.md:100`), and the page reported "15 tokens have no market price and are left out".

I used one browser run (busy sample, local build): the report rendered with ₹5,72,339 owed across 1,341 swaps and no browser errors.