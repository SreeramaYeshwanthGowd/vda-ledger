## Code quality judge (Claude Fable 5.2)

Score: 8.5/10 (round 1: 8)

Four of my five round-1 issues are fixed at the source with fixtures, and `npx vitest run` passes 287/287 in 43 files (0.9 s). The Coingecko quota issue is untouched and R1-13 made it heavier. None of this is deployed or pushed, so CI has never run on this branch. I did not run tsc, lint or build.

### 1. Round-1 issues

1. **Record names a file the user never holds: fixed, with one gap.**
   - Refused when prices failed: `record/route.ts:51-52`; such results are never stored (`blink.ts:133`) and the card offers Check again instead (`blink.ts:195-197`).
   - As-of freezing end to end: `blink.ts:155`, `report-data.ts:75-79`, `tax.ts:171-175`, `ReportApp.tsx:190-191`.
   - Pinned by `record-honest.golden.test.ts:61-128`.
   - Gap: the frozen file is not fully frozen (new issue 1).
2. **"Recorded" before confirmation: fixed.**
   - The callback reads the chain 5 times and checks success, the memo's year and the signer before answering "Recorded" (`recorded/route.ts:17-24, 67-69`).
   - The page waits on it (`BlinkPreview.tsx:70-76`), and `/verify?tx=` re-reads a 404 for 20 s (`tx-wait.ts:15-27`).
   - New flaw on the error path (new issue 2).
3. **Per-lot nil flooring not quantified: fixed in code.** `incomePerSaleInr` (`tax.ts:532-533, 552`), `perSaleTaxInr` (`tax.ts:592-595`), shown at `Results.tsx:449`. Which reading to file still needs a CA.
4. **17 s press: fixed.** The store lookup counts inside the budget (`blink.ts:126-136`) and the record route has `after()` (`record/route.ts:46`); `deadlines.golden.test.ts:30-50` is my round-1 failing test.
5. **Coingecko quota: not fixed.**
   - No shared limiter, and `Retry-After` is still ignored (`coingecko.ts:94-99, 117-120`).
   - `GET /api/share` still runs a full report for anyone (`share/route.ts:22, 35-38`).
   - Still no 429 or cursor-paging fixture for `fetchWithRetry` / `walletWindows`.
   - README:111 discloses that limits are per instance, which is honest but not a fix.
6. **Minor float crumb: fixed.** `tax.ts:385, 397, 415`, with my exact case at `clarity.golden.test.ts:104-119`.

### 2. New issues, ranked

1. **The "frozen" record can stop matching its own file.**
   - `asOf` freezes trades and arrivals but not prices. The sale-day candle's low (`tax.ts:325-333, 420`, `coingecko.ts:254-265`) and the arrival hour's candle (`coingecko.ts:237-246`) are still moving when the record is made.
   - A failed hourly call silently falls back to the day's close without counting in `failedMints` (`report-data.ts:233-237`), so the card and a later rebuild can price the same lot differently.
   - The site then says the file "isn't the one" (`ReportApp.tsx:518`), on a user who paid a fee. The banner discloses the cause, but Record is still offered.
   - Failing test: an arrival at 10:20Z, card `asOf` 10:40Z, hourly close 240 on the first build and 250 on the rebuild → expected the same SHA-256 (ignore candles still open at `asOf`), or no Record button.
   - Second test: `tokenUsdHourly` rejects once → expected `failedMints` 1, or the lot marked so the record is refused.
2. **After signing, a callback error hides the transaction.**
   - A non-2xx callback throws (`BlinkPreview.tsx:75`), but the Solscan and verify links show only on a completed or "Sent…" card (`BlinkPreview.tsx:149`). The user sees a red banner and no trace of the fee they paid.
   - It is reachable: five reads at a 15 s RPC timeout each (`solana-rpc.ts:44`) plus 8 s of waits can pass `maxDuration = 30` (`recorded/route.ts:11`), and Check again shares the 30-an-hour wallet limit (`recorded/route.ts:50`).
   - Failing test: the signature resolves and the callback answers 504 → expected a "Sent, waiting to confirm" card with both links, not an error alone.
   - Second test: `anchorTx` hangs 15 s per read → expected an answer within 30 s.
3. **`asof` multiplies the uncached Coingecko load.**
   - Any minute inside the year is accepted (`tax.ts:173`), each one a new run key (`blink.ts:130`) and new cache paths (`coingecko.ts:166, 255`).
   - A frozen result is never stored (`blink.ts:133`), and `account` is unauthenticated body input, so only the 300-an-hour network limit per instance applies (`ratelimit.ts:32`).
   - R1-13 adds up to 12 hourly calls per report (`report-data.ts:210`).
   - Failing test: 10 record presses with 10 different `asof` minutes for one wallet → expected at most one report build per wallet per minute (or the frozen result kept); today 10 builds.
4. **`rpc()` has no `res.ok` check** (`solana-rpc.ts:46`). An HTML 429 from the RPC throws a `SyntaxError`, which `readBack` turns into "waiting to confirm" (`recorded/route.ts:19`).
   - Failing test: the RPC answers 429 five times → expected "Solana is busy, try again", not "Sent, waiting".
5. **Tolerances still disagree, low impact.** The loop uses `tol` (`tax.ts:385`) and the unknown remainder a relative 1e-12 (`tax.ts:417`).
   - Failing test: sell 4,194,304.000001 X against one lot of 4,194,304 → expected a second line of 0.000001 X at unknown cost; I derive (not run) that none is produced.

### 3. What reaches 10

**BUILDABLE**
- Make the frozen file deterministic: ignore candles still open at `asOf`, or store the prices used with the result. Count hourly failures. (new issue 1)
- Keep the signature and its links on any post-sign error; cap the read-back at about 20 s overall with a 4 s timeout per read; check `res.ok` in `rpc()`. (new issues 2 and 4)
- Add one Coingecko limiter that honours `Retry-After`, with 429 and paging fixtures; keep frozen results by `(wallet, fy, asOf)`; put `GET /api/share` behind the stored result. (round-1 issue 5, new issue 3)
- Add an overall budget for `/api/report`: the handoff admits 45 s of trades plus 25 s of chain reads can pass 60 s.
- Add Playwright smoke to CI (R1-15), update the stale README:19 alt text, and use one tolerance rule.

**USER-ONLY**
- Push so CI actually runs, then merge and deploy: the live site is still the old main at 054641f, so judges see none of these fixes.
- Set up Upstash in production and time the deployed cold press, which is 11-12 s locally against the 15 s budget.
- Make one real signed mainnet record and use it as the sample.
- Get a CA to say which reading to file, per lot or per sale.
- Record the final video and get real users.
