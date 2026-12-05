## Execution judge (Claude Fable 5.2)

Score: **8.5/10**. A likely first-place entry is about 9 here: the same depth, but deployed, pushed and with every path exercised by a real wallet. This build is top-five on execution among ~90; the gap is mostly shipping, not code.

Round-0 fixes checked and holding: the `/api/estimate` clamp (`src/app/api/estimate/route.ts:31-40`), bounded cache, in-flight de-dupe and 45 s deadline (`src/lib/coingecko.ts:55-61,88-100`), per-batch `tokenUsdNow` failures (`:284-297`), Telegram 45 s reply with a 10 s `tg()` timeout (`src/app/api/telegram/route.ts:126-131`, `src/lib/telegram.ts:18`), and the Blink result store (`src/lib/blink.ts:104-115`).

### Top issues that cost points

1. **The judged build is neither pushed nor deployed.** `git branch -a` shows no `origin/judge-polish`, and `origin/main` is still `054641f` (80 tests). So `.github/workflows/ci.yml` has never run on GitHub, and the public README lacks fixture mode. `README.md:7` sends judges to "Try a sample record" on the live site, which doesn't have it yet.

2. **"Record on Solana" has no real signed run, and its file can drift.**
   - On `/blink` I could only reach the refusal ("needs your own wallet to sign"), which is correct.
   - "Try a sample record" on `/verify` uses the 3 Dec website memo (`3ZeE…`, the same signature as the proof-file sample), not a Blink-signed record.
   - The memo hash is fixed when the report is built (`src/lib/blink.ts:109`) and reused for 10 minutes (`:69`). The website re-reads up to "now" (`src/lib/report-data.ts:67-68`) with the current window cached for 60 s (`src/lib/coingecko.ts:162`).
   - So for a wallet that trades after recording, types a price, or picks Business income, the file it downloads no longer matches. The completed card still says "open the full report, download the ITR file" (`src/app/api/actions/tax/record/route.ts:48`). This is from reading the code; I did not reproduce it.

3. **The cold busy wallet is on the edge of the Blink's budget.** My first busy press took 17.1 s to "You owe about" (server state unknown, shared with other judges). `README.md:107` says 13 s, and the Blink waits 15 s (`src/lib/blink.ts:14`). My Blink press was warm (0.2 s), so the cold card is unverified. On Vercel the caches are per instance (`README.md:109`), so a judge's first press may get "Still reading".

4. **Helius and RPC paths are weaker than the README says.**
   - Helius worst case is 3 × 20 s plus 3.5 s of back-off, about 63 s (`src/lib/onchain.ts:71-94`). That exceeds `maxDuration = 60` (`src/app/api/report/route.ts:8`) and the Blink and bot budgets, against "a hung connection can't hold a run" (`README.md:108`).
   - `rpc()` parses JSON without checking `res.ok` and never retries (`src/lib/solana-rpc.ts:39-48`). A judge with only the Coingecko key gets the public RPC (`:12`) for the holdings panel.
   - The stats pipeline fetch has no timeout (`src/lib/stats.ts:25`).

5. **Test evidence is thinner than the headline.**
   - I counted 207 `it(`/`test(` declarations in 37 files; `README.md:91` says 233. I was not allowed to run them, so the difference is unconfirmed.
   - There is no browser test. The signing path (`src/components/BlinkPreview.tsx:57-60`) and the results UI are untested, and CI's only end-to-end check is "5 swaps" (`.github/workflows/ci.yml:29-30`).
   - `package.json` has no `engines` field and there is no `.nvmrc`, though `README.md:236` requires Node 22.12 or newer.

### What would move it to 9-10

1. **Push and deploy** `judge-polish` with Upstash set, confirm CI is green, and re-time the cold busy wallet on Vercel. [user-only: deploy]
2. **Sign one "Record on Solana" from `/blink`** with a real wallet and make that the sample record. [user-only: mainnet proof]
3. **Cap Helius** at about 25 s total (2 attempts × 10 s), and add an `res.ok` check and one retry to `rpc()`. Add a 3 s timeout in `stats.ts`. [buildable: cheap]
4. **Make the recorded file recoverable.** Carry the report's "as of" time in the "open the full report" link so the site rebuilds up to that moment. At minimum, have `/verify` say "this wallet has traded since the record" on a mismatch. [buildable: medium]
5. **Keep the busy sample warm**: persist closed 30-day windows in Upstash or prefetch the samples on instance start. [buildable: medium]
6. **One Playwright smoke test in CI** on fixture mode: fixture wallet → ₹37,128 → CSV download → `/blink` press. [buildable: medium]
7. **Add `engines` and `.nvmrc`**, and take the README's test count from vitest's own output. [buildable: cheap]

### What is already strong

- **Every path I pressed worked, with no browser errors in five runs.**
  - Busy report: ₹5,72,342 from 1,341 swaps, with parts and the sold-today panel adding up.
  - Casual report: 4.2 s, and both CSVs downloaded.
  - Blink: the same ₹5,72,342, and "See every swap" opened the full report.
  - `/verify`: both modes returned "Verified" against mainnet and showed the memo.
- **Error and empty states are good.** The Ethereum address was named on the box before any fetch. An empty wallet (`1111…`) got a clear "No swaps" answer. `/stats` said plainly that counting is off on this build.
- **The Coingecko client is solid**: per-attempt timeout, bounded back-off, a 45 s deadline, in-flight de-dupe, and user-facing messages by status (`src/lib/coingecko.ts:22-29`).
- **The Blink never shows a figure from an unfinished report** (`src/lib/blink.ts:97-115`). The record route returns an unsigned transaction only, and the page checks it before the wallet sees it (`src/components/BlinkPreview.tsx:57`).
- **Setup is realistic.** One key is required, and fixture mode needs no key or network (`src/lib/coingecko.ts:65-71`). A test fails if a setting is missing from the README or `.env.example` (`src/lib/golden/docs.golden.test.ts:21-30`). I did not open `.env.example`, as instructed.