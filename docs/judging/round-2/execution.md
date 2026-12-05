## Execution judge (Claude Fable 5.2)

Score: **8.7/10** (round 1: 8.5)

The code fixes are real and well tested: I ran `npx vitest run` and got 287 passed in 43 files, matching `README.md:92`. The score moves only a little because the judged build is still not pushed, deployed or signed on mainnet, and the new work opened two reproducibility holes in the record path. A first-place entry is about 9 to 9.5 here.

### 1. Round-1 issues

| # | Issue | Status | Evidence |
|---|---|---|---|
| 1 | Not pushed, not deployed, CI never run | **Not fixed** | Handoff: nothing pushed, live site still `054641f`. |
| 2a | Recorded file can drift from the memo | **Mostly fixed** | Card carries `asOf` and the file's SHA (`src/lib/blink.ts:155,196`); the report freezes at `asOf` (`src/lib/report-data.ts:75,79`); `/api/report?asof=` (`src/app/api/report/route.ts:24-35`); match banner (`src/components/ReportApp.tsx:190-191,516-518`). Holes: new issues 1 and 2. |
| 2b | "Recorded" before confirmation | **Fixed** | Callback reads the transaction back and checks ok, memo year and signer (`src/app/api/actions/tax/recorded/route.ts:56-69`). |
| 2c | No real signed Blink record | **Not fixed** | User-only. |
| 3 | Cold busy press near the 15 s budget | **Partly, then regressed** | Store lookup is now inside the budget (`blink.ts:126-136`) and the record route keeps working via `after()` (`record/route.ts:46`). But the hourly calls raised the local cold press to 11.0-11.9 s (HANDOFF-8), `README.md:110` still says 8.7-10.5 s, and the deployed press is untimed. R1-12 not done. |
| 4a | Helius about 63 s | **Fixed** | 25 s overall deadline (`src/lib/onchain.ts:14,112-120`). A whole report can still pass 60 s; `README.md:110` says so. |
| 4b | `rpc()` has no `res.ok` check or retry | **Not fixed** | `src/lib/solana-rpc.ts:38-49`. |
| 4c | Stats fetch has no timeout | **Fixed** | 3 s (`src/lib/stats.ts:23-49`). |
| 5a | Test count unconfirmed | **Fixed** | 287 run, 287 claimed. |
| 5b | No browser test; CI only checks "5 swaps" | **Not fixed** | `.github/workflows/ci.yml:29-30`. R1-15 not done. |
| 5c | No `engines` or `.nvmrc` | **Fixed** | `package.json:5-7`, `.nvmrc`. |

### 2. New issues (ranked; all from reading the code, none reproduced)

1. **A report with unchecked on-chain swaps is still stored and recordable.**
   - `complete()` only looks at `failedMints` (`blink.ts:77`). Swaps the Helius deadline left unchecked are counted (`report-data.ts:104,114`) but never reach `Built` (`blink.ts:45-51`).
   - A later frozen rebuild with Helius healthy repairs those swaps, so the file differs from the memo.
   - Test: `press()` with a build returning `{failedMints: 0, unchecked: 3}` → not stored, card offers "Check again", record route answers 400.

2. **A failed hourly price call silently changes the file.**
   - `priceAtArrivalHour` swallows the error and keeps the day's close (`report-data.ts:233-238`); `failedMints` stays 0, so the result is stored and recordable.
   - The rebuild then gets the hourly price and a different SHA. The same applies to an arrival in the still-open hour or day candle (`coingecko.ts:240,255`), which the README admits only for daily prices.
   - Test: `tokenUsdHourly` rejects once for a transfer priced ₹400 at the close and ₹240 in its hour → `failedMints` is 1 (or the lot is marked), and the result is not recordable.

3. **The callback route can outlive its own limit.**
   - Five reads at up to 15 s each plus 8 s of waits is about 83 s (`recorded/route.ts:14-24`, `solana-rpc.ts:44`), against `maxDuration = 30` (`recorded/route.ts:11`).
   - On a hung RPC, Vercel ends the function and the client shows "Request failed (504)" (`src/lib/blink-client.ts:79`) after the user has already paid the fee.
   - Test: `anchorTx` never resolves → the "Sent, waiting for Solana to confirm" card with the `sig` in its href within 12 s.

4. **Hourly pricing has no time budget.**
   - Up to 12 calls in two rounds (`report-data.ts:210,231`), each allowed 45 s (`coingecko.ts:61`), run after everything else for an optional refinement.
   - Test: hourly calls hang → `loadEstimates` returns day-close lots within 3 s.

5. **Recent trades can appear after the freeze.**
   - `asOf` is "now" (`report-data.ts:75`). A swap made seconds before the press but indexed by Coingecko afterwards is inside the rebuild's range.
   - Test: feed returns a trade stamped `asOf − 20 s` only on the second read → same file, for example by freezing at `now − 2 min`.

6. **Stale docs.**
   - `README.md:19` alt text still says ₹5,72,342 and ₹33,59,018; the build gives ₹5,70,449 and ₹33,70,238.
   - `README.md:110` timing predates R1-13.
   - Test: docs golden test → README contains no figure from before R1-13, and the cold-press range includes 11.9 s.

7. **`maxSupportedTransactionVersion: 1`** (`solana-rpc.ts:73`). Solana documents 0 as the only version; check that every RPC provider accepts 1. Test: request body → `maxSupportedTransactionVersion: 0`.

### 3. What reaches 10

**BUILDABLE (code and docs)**
- Carry `unchecked` and hourly failures into `complete()`, and freeze at a settled moment (closed hour, indexing lag). Fixes issues 1, 2 and 5.
- Cap the callback's reads to fit `maxDuration`, and add a `res.ok` check and one retry to `rpc()`.
- Give the hourly step a 3 s budget, or lower `HOURLY_CALLS_MAX` to 6.
- Add an overall 55 s report budget so no request hits Vercel's limit.
- Extend CI without new dependencies: the fixture-mode step should assert ₹37,128 from the blink POST, the record route's unsigned memo, and the CSV's SHA.
- Update `README.md:19` and `:110`.

**USER-ONLY**
- Push and deploy `judge-polish` with Upstash, and see CI green on GitHub.
- Time the deployed cold busy press three times and put that figure in the README.
- Sign one "Record on Solana" from `/blink` on mainnet, confirm the callback card and the frozen-file match, and make it the sample record.
- Add a Playwright smoke test (needs the dependency you barred).
- Record the final video from the deployed build.
- Get a few real users' wallets and records on `/stats`.
