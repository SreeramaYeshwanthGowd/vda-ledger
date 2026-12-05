## Execution judge (Claude Fable 5.2)

Score: 8/10. A likely first-place entry among ~90 sits at about 9 on execution: same breadth, plus a current video and a cold path that never shows a holding card. This one is about a point short.

Not verified: I could not run `npm test` or a build (forbidden), `.env.example` was blocked for me, and every browser run hit a warm cache, so I saw no cold timings.

### Top issues that cost points

1. **The Blink's 15 s budget is shorter than the README's own cold time for its sample wallet.** `BUDGET_MS = 15_000` (`src/lib/blink.ts:13`), while README:102 says the busy sample takes "12 to 26 s cold". A judge's first press on `/blink` can therefore land on "Still reading this wallet's swaps". In-flight runs live in a per-instance map (`src/app/api/actions/tax/route.ts:15`), so "Check again" on another Vercel instance starts over. Each press also spends one of the 30 hourly requests (`route.ts:56`).

2. **A judge cannot run it locally without a Coingecko Analyst key.** README:224 requires the paid plan, and there is no recorded-fixture or demo mode. Without the key, the local build only shows the "COINGECKO_API_KEY is not set" message (`src/lib/coingecko.ts:18`).

3. **The Telegram path is the least protected surface.**
   - The whole report runs inside `after()` with no time budget (`src/app/api/telegram/route.ts:60-67`, `:117`) under `maxDuration = 60` (`:11`). A wallet needing longer gets "Reading every swap…" and then silence, because the function is killed before the catch can reply.
   - `tg()` has no timeout (`src/lib/telegram.ts:18-23`), and neither does the Upstash call (`src/lib/stats.ts:25-30`).
   - The bot awaits `recordReport` before sending the answer (`route.ts:118`), so a slow Redis delays the reply.
   - The route has no tests, and setup needs a hand-computed hash (README:244) with no script to produce it.

4. **Tests cover the pure logic but not the plumbing.** I counted 80 `it()` cases in 14 files, matching README:85. Only one route has a test (`src/app/api/solana/route.test.ts`). Nothing tests the `cg()` retry and timeout loop (`coingecko.ts:42-71`), the Helius retry (`src/lib/onchain.ts:71-97`), or the report, estimate, Blink and Telegram routes. There is no CI workflow in the repo. Worst case, one Coingecko call is 4 × 15 s plus 7 s of backoff, about 67 s (`coingecko.ts:34`, `:43`, `:52`), which is past the 60 s `maxDuration` (`src/app/api/report/route.ts:8`); a hung upstream then ends in a platform kill, not the friendly `failureMessage`.

5. **Submission and documentation gaps.**
   - `submission.md:20` still reads `[VIDEO LINK]`, and the only video is of older code.
   - `/stats` on the local build says "Usage counting isn't switched on", so I could not see that path work.
   - `CARD_SECRET` (`src/lib/actions.ts:43`), `COINGECKO_API_BASE` (`coingecko.ts:8`) and `TELEGRAM_BOT_USERNAME` (`telegram.ts:32`) are missing from the README settings table (README:239-246).
   - `/api/holdings` is missing from the routes table (README:196).

### What would move it to 9-10

1. Re-record the video on the current build and include one Blink press that returns the figure. [user-only: video]
2. Keep the busy sample warm (a scheduled ping), or point the `/blink` sample button at the casual wallet, so the first press never shows the holding card. [buildable: cheap]
3. Give the bot the Blink's `shared`/`within` budget with a "still working, send it again" reply at about 45 s; add timeouts to `tg()` and the stats call; move `recordReport` after the reply. [buildable: cheap]
4. Add a fixture mode (recorded Coingecko responses for the casual sample) so `npm run dev` works without an Analyst key. [buildable: medium]
5. Add route tests with stubbed upstreams for 429-then-success, timeout and the Blink route, plus a GitHub Actions run of test and build with a badge. [buildable: medium]
6. Cap the total Coingecko retry time below `maxDuration`. [buildable: cheap]
7. Add a small script that sets the Telegram webhook, and document the three missing settings. [buildable: cheap]
8. Get a real user's mainnet proof and some real `/stats` numbers. [user-only: real users, mainnet proof]

### What is already strong

- **Every surface I tried worked, with no browser errors in five runs.**
  - Busy sample on the web: ₹5,72,339 from 1,341 swaps in 3.7 s (warm), with the parts adding to the headline (₹3,97,314 + ₹1,70,913 + ₹4,112).
  - `/blink` with the sample wallet returned the identical ₹5,72,339, consistent with the shared pipeline (`src/lib/report-data.ts:189`).
  - `/verify` "Try a sample proof" returned "Verified … Recorded on Solana on 3 Dec 2026, 5:43 pm", read back over RPC.
  - On a phone-sized screen, the casual sample answered in 0.5 s, the ITR CSV downloaded, and "Copy share link" showed "Link copied". The default card image rendered.
- **Upstream handling is deliberate.**
  - Coingecko: 15 s timeout, four attempts with backoff on 429 and 5xx (`coingecko.ts:42-62`).
  - Helius: 20 s timeout, three attempts, and failures are counted and shown as a warning (`onchain.ts:71-97`, `report-data.ts:97`).
  - Solana RPC: 15 s timeout (`src/lib/solana-rpc.ts:42`).
  - Price lookups that fail are reported as `failedMints` and surfaced on the card, not silently costed at ₹0 (`report-data.ts:159-162`, `blink.ts:78-80`).
- **Errors are written for people.** `failureMessage` never leaks the raw API error (`coingecko.ts:21-28`, tested). An Ethereum address was rejected on the input box before any fetch: "That's an Ethereum-style address…".
- **The Blink's budget logic is small and tested**, including the "first press still working, second press gets the answer from the same run" case (`src/lib/blink.test.ts:96`).
- **Setup is forgiving and limits are stated.** Empty values after copying the example file are treated as unset (`src/lib/env.ts:7-16`), and the README's Limits section (README:98-104) matches what the code does.