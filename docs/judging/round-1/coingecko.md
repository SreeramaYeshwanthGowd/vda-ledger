## Coingecko data at work judge (Claude Fable 5.2)

Score: 8.5/10. A likely first-place entry among ~90 sits at 9 on this criterion; this is top-five depth (wallet trades as the product's backbone, seven endpoints, honest fallbacks). It is held back by daily-granularity rupee conversion behind "at the moment it happened" copy and by a few stale or loose claims.

I read the code and ran the busy sample once on the local build (one browser run). The report rendered with no browser errors; the cold-load time was not measured.

### Top issues that cost points

1. **Rupee conversion is daily and uses USDC, not USD.** `usdInrRates` is `coinInrSeries("usd-coin")` with `interval: "daily"` (`src/lib/coingecko.ts:203-212, 302-304`), and `rateAt` takes the latest daily point at or before the swap (`src/lib/tax.ts:209-220`). The UI is honest ("at that day's dollar rate"). The README row says "Daily USD→INR rate" (`README.md:44`) without saying it is USDC's price, so a USDC depeg flows straight into the tax; FY 2022-23, which the app supports (`README.md:100`), includes March 2023. The headline "priced at the moment it happened" is true for the dollar leg only.

2. **Estimates use daily closes, but the docs say "lowest market price".** `tokenUsdDaily` keeps only the close (`src/lib/coingecko.ts:226-229`). `README.md:79` calls the fallback "the lowest market price… the most cautious price", when it is the lowest daily close; the candle's low is fetched and thrown away. A transfer-in is priced at its arrival day's close (`src/lib/report-data.ts:187`), which on a memecoin can be far from the price at arrival. ₹1,70,913 of the busy sample's ₹5,72,342 rests on these estimates.

3. **"No market price" can be wrong on big wallets.** Holdings are capped at 150 priced tokens, in whatever order RPC returns them rather than by value (`src/lib/report-data.ts:30, 39`). Anything past the cap is counted in `unpricedCount` (`:47`), and the panel says those tokens "have no market price and are left out". For a wallet with more than 150 tokens that sentence is false, and a valuable holding could be skipped.

4. **README endpoint table is stale in one row.** `/tokens/multi` is listed as "Token symbols" (`README.md:47`), but it now also supplies logos and `total_reserve_in_usd` for the thin-market flag (`src/lib/coingecko.ts:252-260`). `submission.md:34` has it right. Also, if that call fails the flag disappears silently (`coingecko.ts:263-265`).

5. **On-chain attribution is debatable.** The guide (fetched today) lists "On-chain data provided by GeckoTerminal" for on-chain data, and "Powered by Coingecko API" as valid for both families. The app shows "Data provided by Coingecko" (`src/lib/credit.ts:5`), from the price-data list, although the swaps, candles and reserves are on-chain endpoints. The link target and placement are correct. Low risk, but a sponsor judge may notice.

Disclosed in the README, so only a small deduction: the cache is per-instance memory (`coingecko.ts:55`, `README.md:109`), so closed 30-day windows, which never change, are re-fetched on every cold Vercel instance.

### What would move it to 9-10

1. **[buildable: cheap]** Fix the claims: say "USDC's rupee price as the dollar rate" in `README.md:44`, list symbols, logos and pool reserves at `:47`, and say "lowest daily close" at `:79` — or use the candle low, which is already in the response.
2. **[buildable: cheap]** Switch the credit to "Powered by Coingecko API" (approved for both data families, one line in `credit.ts`).
3. **[buildable: cheap]** Report capped holdings as "not priced (over 150 tokens)" separately from tokens with no market price.
4. **[buildable: medium]** Price transfer-ins from `ohlcv/hour` (or minute) around the arrival time instead of the day's close, so the "at the moment" claim holds for estimates too.
5. **[buildable: medium]** Use hourly `market_chart/range` for the rupee rate (worth checking in the docs: I believe ranges under 90 days return hourly points) and bound the USDC rate against a depeg.
6. **[buildable: medium]** Add `/onchain/networks/solana/tokens/{address}/info` for the top holdings in "if you sold today": a trust score or honeypot signal next to the thin-market flag. I did not verify which fields the current plan returns.
7. **[buildable: medium]** Keep closed-window responses in Upstash, which is already wired for blink results, so cold instances don't re-read a year of trades.
8. **[user-only: video]** Show the data working in the re-recorded demo: an "unusual price" badge, a "checked on-chain" swap and the liquidity flag.

### What is already strong

- **The data is the product.** The swap list itself comes from wallet trades with execution-time USD prices for both sides (`coingecko.ts:183-185`); wallet transfers feed the cost estimates (`:192-194`). Remove Coingecko and nothing is left.
- **Seven endpoints, each doing a job,** and the README table matches the code apart from the one stale row.
- **The feed is checked, not trusted.** Duplicates are removed, routes netted, a 3x two-side price check applied, Coingecko's anomaly flag surfaced as a badge (`Results.tsx:937`), broken legs rebuilt from chain, and a script compares 50 swaps against RPC (`README.md:87-88`).
- **Solid client.** 30-day windows run 16 at a time with cursor paging, a one-day cache for closed windows and one minute for the open one, in-flight de-duplication, backoff on 429 and 5xx within a 45-second deadline, and plain-language failure messages (`coingecko.ts:22-29, 63-127, 153-180`). A failed price series is counted, not silently treated as ₹0 (`report-data.ts:167-169`).
- **Data visibly at work on screen.** In the busy run I saw token logos, "Warren… may not sell at this price: about ₹35,87,326 of liquidity", and "15 tokens have no market price and are left out".
- **Attribution placement is thorough.** The linked credit sits under the answer, the sold-today panel, the table and the footer (seen in the browser; `Results.tsx:196, 499, 733`), and in the share card, blink text, Telegram reply and detailed CSV. The "Coingecko" spelling matches the guide.
- **Fixture mode** lets a judge run the whole pipeline with no key (`coingecko.ts:65-71`).