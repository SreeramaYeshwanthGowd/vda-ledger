## Code quality judge (Claude Fable 5.2)

Score: 7.5/10. A likely first-place entry among ~90 sits at 8.5–9 on this axis; this is clearly top-decile code, held back by two FIFO correctness gaps and two unguarded endpoints. I used one browser run (busy sample, desktop); every figure on screen reconciled by hand (30% + 4% cess, the three tax parts, 75% advance instalment, sold-today lines).

### Top issues that cost points

1. **An unpriced swap leaves the lot queues untouched, so later sales match the wrong lots.** `src/lib/tax.ts:322-326` does `continue` before both the disposal and the acquisition.
   - Input: buy 10 JUP for 10 USDC; swap 10 JUP → 5 XYZ with both prices 0; buy 10 JUP for 50 USDC; sell 10 JUP for 60 USDC (flat ₹80).
   - Expected: the last sale matches the third swap's lot, cost ₹4,000, income ₹800.
   - Actual: it matches the first lot (already given away), cost ₹800, income ₹4,000. The 5 XYZ also get no lot.
   - The existing test only checks `unpriced.length` (`tax.test.ts:204-212`).

2. **FIFO ignores transfers-in for any token that also has swap buys, which can understate tax.** `estimateInputs` only requests mints that lacked cost in a pass without transfers (`tax.ts:485-489`), and `loadEstimates` drops every other mint (`report-data.ts:166,176`).
   - Input: 100 JUP transferred in May (market ₹50); 100 JUP bought by swap in June at ₹100; 100 sold in July at ₹200.
   - Expected: true FIFO uses the May lot, income ₹15,000.
   - Actual: `estimateInputs` returns null, the June lot is used, income ₹10,000.
   - The reverse ordering overstates. The browser path has the same gap (`ReportApp.tsx:223`).

3. **`/api/estimate` accepts any date range, so one request can fan out to thousands of Coingecko calls.** `src/app/api/estimate/route.ts:18-26` only checks `from < to`; `walletWindows` then makes one call per 30 days per wallet (`coingecko.ts:99`).
   - Input: `?wallets=<3 valid>&mints=<WSOL>&from=1970-01-01&to=2026-12-01`.
   - Expected: 400.
   - Actual: about 2,080 transfer-window calls, allowed 30 times an hour per IP per instance. This is the "burn the key" hole the rate limiter exists to prevent (`ratelimit.ts:5`).
   - It also flushes the 500-entry cache (`coingecko.ts:68`).

4. **Anyone can publish any wallet's tax figure on the public `/stats` page.** `GET /api/share?wallet=X&fy=…` needs no proof of ownership and calls `recordShare` (`api/share/route.ts:32`). `StatsView.tsx:134-142` then lists the wallet, a Solscan link and the rupee tax.
   - Expected: listing only after an ownership signature or an explicit opt-in POST.
   - Smaller related gap: the card signature has no tamper test; no test file references `cardIsSigned` (`actions.ts:80`).

5. **No overall deadline outside the Blink, and no shared cache.** One Coingecko call can retry for 4 × 15 s plus 7 s of backoff (`coingecko.ts:34,42-62`), longer than `maxDuration = 60` (`api/report/route.ts:8`), so the user gets a platform timeout instead of `failureMessage`. Caches and Blink run-sharing are per instance (`coingecko.ts:31`, `actions/tax/route.ts:15`), so a cold "Check again" can restart the whole read.

Accessibility, seen in the browser: the report table has 25 links all named "Token (opens in new tab)" and repeated "Expand row" buttons with no token in the name.

### What would move it to 9-10

1. Fix issue 1: consume the sold lot and add the bought lot at the best available value even when unpriced, with the failing test above. [buildable: cheap]
2. Clamp `/api/estimate` to the report's own window (FY bounds minus at most 3 years, `to ≤ now`); dedupe wallets; add route tests for report, estimate and share validation. [buildable: cheap]
3. Request transfer lots for every sold mint, or at least every mint with a transfer-in, and add the golden test from issue 2. [buildable: medium — more Coingecko calls]
4. Gate the `/stats` share listing behind a wallet signature or a POST opt-in; add a tamper test for `cardIsSigned`. [buildable: cheap]
5. Put a ~50 s `within()` budget on `/api/report`, `/api/share` and the Telegram path with a friendly retry message. [buildable: cheap]
6. Cache closed 30-day windows and in-flight runs in the existing Upstash store (`stats.ts:15`), which also fixes the cold Blink press. [buildable: medium]
7. Add one recorded-fixture golden test: raw Coingecko pages for a sample wallet → exact totals and CSV hash. [buildable: medium]
8. Name row controls per token ("Expand SOL", "SOL on Solscan"). [buildable: cheap]
9. Have a CA review FIFO-with-transfers and the SOL lowest-price estimate. [user-only]

### What is already strong

- **Tax engine:** pure and readable, with hand-computed goldens for 30% + cess (`tax.test.ts:114-130`), no loss set-off (`:139-151`), FIFO lot splitting (`:153-164`), rupee-depreciation gain on USDC (`:188-202`), IST year boundaries (`:41-48`) and advance-tax dates (`:300-302`). The ₹10,000 advance-tax threshold is applied (`Results.tsx:296`).
- **Rounding:** whole-rupee rows match the ITR file (`tax.ts:384-387`), and `taxParts` and `apportion` are property-tested to sum exactly.
- **Secrets:** `server-only` guards on the key-bearing modules, no `NEXT_PUBLIC_` use, `.env*` ignored (`.gitignore:34-35`), and raw upstream errors never reach users (`coingecko.ts:21-28`, tested).
- **Input handling:** base58 32-byte validation before any address reaches a URL path (`address.ts:7-13`), a fixed-op RPC proxy (`api/solana/route.ts:16-17`), the Telegram secret checked before the body is parsed (`telegram/route.ts:48`), and correct Actions CORS with OPTIONS on every Action route.
- **Data repair:** the normaliser dedupes, nets routes, values by the stablecoin or SOL side, and repairs broken legs from chain data, with tests drawn from real cases (`normalize.ts:156-180`).
- **Honest degradation:** `failedMints`, the "couldn't be checked" warnings, and a Blink that never shows a number before the full report exists (`blink.ts:91-105`, tested).