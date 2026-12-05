## Coingecko data at work judge (Claude Fable 5.2)

Score: 9/10 (round 1: 8.5)

I read the code at 86cb50a and ran `npx vitest run` once (287 passed). I did not run a build, a browser or any live call, so timings and figures are the builder's. The entry now uses eight endpoints, each doing a job, and every round-1 claim I flagged matches the code. It sits level with a likely winner on this criterion; the remaining gap is proof (deploy, video) plus the daily rupee rate.

### 1. Round-1 issues

| # | Issue | Verdict | Evidence |
|---|---|---|---|
| 1 | Rupee rate is USDC's daily price | PARTLY | Disclosed with the depeg risk at `README.md:44`. Still `interval: "daily"` on `usd-coin` (`coingecko.ts:203-212, 338-340`), with no depeg bound. Hourly lots also use the daily rate (`report-data.ts:244`). Copy stays honest: "in rupees at that day's rate" (`ReportApp.tsx:342`, `share-text.ts:17`). |
| 2a | Fallback used the daily close, docs said "lowest market price" | FIXED | `tokenUsdDailyLows` reads the candle low from the same cached request (`coingecko.ts:226-228, 254-265`). `remainderSeries` prefers lows (`tax.ts:315-320`), with an accurate note (`tax.ts:437-439`) and README (`README.md:80`). The sold-today panel uses the same rule (`tax.ts:340-347`). |
| 2b | Transfers in priced at the day's close | FIXED, bounded | `tokenUsdHourly` (`coingecko.ts:237-251`) and `priceAtArrivalHour` (`report-data.ts:219-248`), at most 12 calls a report. The fallback to the day's close is labelled as such (`tax.ts:378`) and disclosed (`README.md:79`). |
| 3 | Tokens past the 150 cap reported as "no market price" | FIXED | `overCapCount` is separate (`report-data.ts:42, 51-52`), worded by `unpricedNote` (`holdings.ts:102-108`, `Results.tsx:195`). Open-lot tokens are priced first (`ReportApp.tsx:236`, `holdings/route.ts:19`). The rest are still in RPC order, not by value. |
| 4 | README `/tokens/multi` row stale; flag disappears silently on failure | PARTLY | The row is fixed and pinned by a test (`docs.golden.test.ts:52`). A failed batch is still swallowed (`coingecko.ts:299-301`). |
| 5 | Credit line not approved for on-chain data | FIXED | `credit.ts:7` now reads "Powered by Coingecko API"; `README.md:57`; test at `docs.golden.test.ts:44-46`. |
| – | Cache is per instance; closed windows re-read on cold starts | NOT | `coingecko.ts:55`; the lead put it under "not now". |
| – | 429 ignores `Retry-After`; no token-info trust signal | NOT | `coingecko.ts:94-99`; also "not now". |

### 2. New issues, ranked

1. **A failed hourly call silently changes the recorded file.** `report-data.ts:233-238` logs the failure and keeps the day's close; `failedMints` is not raised, so `press()` stores the result and Record is offered. A later as-of rebuild where the call succeeds gives a different SHA-256, which undoes R1-1's reproducibility.
   - Test: `ohlcv/hour` returns 500 for HOURA (day close ₹400, hour close ₹240) → expect `failedMints: 1` and record refused, or a rebuild with the same SHA. Actual: `failedMints: 0`, lot at ₹400, not marked hourly.

2. **The hourly calls take 2 to 3 s of the 15 s Blink budget, unmeasured on Vercel.** They run in sequence after the transfers and series (`report-data.ts:204`). HANDOFF-8 reports the cold press going from about 9 s to 11.0–11.9 s locally.
   - Test (fake timers): trades resolve at 9 s, each hourly call takes 3 s → `press` still returns a finished card by 15 s, with hourly pricing running under its own deadline (about 2 s) and falling back to the day's close.

3. **One token can use all 12 hourly calls.** Windows are handed out mint by mint (`report-data.ts:221-229`), so a token with arrivals spread over a year takes about nine, and two years of history takes all twelve.
   - Test: mints `[A, B]`, A with 12 arrivals 1,001 hours apart, B with one → expect B's lot `hourly: true` (one window per token before second windows). Actual: B keeps the day's close.

4. **A failed live-price batch is still reported as "no market price".** `tokenUsdNow` drops a failed batch (`coingecko.ts:320-333`) and those tokens land in `unpricedCount` (`report-data.ts:51`). This is the same false sentence as round-1 issue 3, by another path.
   - Test: 60 held tokens, second batch of 30 returns 500 → expect "30 tokens couldn't be priced just now". Actual: "30 tokens have no market price and are left out."

5. **The sale day's low can come from after the sale.** `lowestBetween` takes any candle whose start is at or before the sale (`tax.ts:325-333`), and that includes the sale day's own candle. The note and `README.md:80` say "between the wallet's first activity and this sale".
   - Test: sale at 02:00Z on 1 Jun; candles 31 May low 2, 1 Jun low 1 → expect cost 2, or a note that says "up to the end of the sale day". Actual: cost 1.

6. **One wick sets the cost.** The lowest low over one to three years on a memecoin is often a single bad print, which pulls the estimate toward ₹0. On the busy sample the effect is small (estimated part ₹1,70,913 → ₹1,69,020).
   - Test: lows `[1, 1, 0.0001, 1]` with closes of 1 → expect a floor (for example, a low under a tenth of that day's open and close is replaced by the lower of the two) or an "unusual low" note. Actual: cost 0.0001.

7. **Stale figure and missing fixture.** `README.md:19` alt text says ₹5,72,342 and ₹33,59,018, while `README.md:25` says ₹5,70,449 and ₹33,70,238; the screenshot is from the old build. Fixture mode has no `ohlcv/hour` response (`fixtures.ts:74` covers the day only), so a judge without a key never sees an hourly-priced lot.
   - Test: README contains no "5,72,342"; the fixture wallet has one lot with `hourly: true`.

### 3. What reaches 10

**BUILDABLE**
- Fix new issues 1 to 4: count hourly failures (or keep hourly prices out of the recorded file's inputs), give the hourly step its own deadline, hand out windows round-robin, and add a "couldn't be priced just now" count.
- Use hourly `market_chart/range` for the rupee rate on recent swaps, and clamp USDC/INR against `tether` to bound a depeg. Then "at the moment it happened" holds for both legs. Check in the docs which range lengths return hourly points.
- Scope the low to before the sale and guard against wicks (issues 5 and 6).
- Keep closed 30-day windows and closed hourly windows in Upstash, and honour `Retry-After`.
- Add `/tokens/{address}/info` for the top holdings as a trust signal next to the thin-market flag.
- Add an hour fixture, and retake the screenshot with its alt text.

**USER-ONLY**
- Deploy this branch; the live site still runs 054641f with the old credit line and daily closes. Time the cold busy press on Vercel.
- Record the video showing the data at work: an "unusual price" badge, a "checked on-chain" swap, a lot noted "in the hour it arrived", and the thin-market flag. The current script cuts the sold-today scene, so the flag never appears.
- Run `scripts/check-against-chain.mjs` on the deployed build's key and quote the result.
- Get real users' wallets through it, so the feed checks are shown on more than two samples.
