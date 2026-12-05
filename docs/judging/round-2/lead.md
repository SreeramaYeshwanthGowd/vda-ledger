## Lead judge, round 2 (Claude Fable 5.2)

I read every cited line at 86cb50a. I ran no tests, build or browser; the 287 passes are three judges' runs, and timings are the builder's.

### 1. Verification

| Finding | Verdict | Evidence |
|---|---|---|
| Failed hourly call silently changes the recorded file | VERIFIED | `report-data.ts:233-238` returns without raising `failedMints`; `blink.ts:77` checks only that |
| Unchecked on-chain swaps still stored and recordable | VERIFIED | `unchecked` becomes only a warning (`report-data.ts:104,114`); absent from `Built` (`blink.ts:45-51`) |
| Frozen file reads candles still open at `asOf` | VERIFIED | Sale-day candle included (`tax.ts:328`, `coingecko.ts:255`); f13's match was on one warm instance |
| Record link has no `sha`; a rebuild can sign a different file | VERIFIED | `blink.ts:196`; `record/route.ts:55` signs whatever was rebuilt |
| Sale-day low can come after the sale | VERIFIED | `tax.ts:325-333`, `:420` |
| One wick sets the cost | VERIFIED | Only `p > 0` filtered (`coingecko.ts:264`) |
| Estimated lines file the low's day as acquisition date | PARTLY | `tax.ts:431-435` → `:654`, against the comment at `:640`; `README.md:80` discloses it, and `:84` / `Results.tsx:791` concern typed prices |
| Callback can outlive `maxDuration` | VERIFIED | 5 × 15 s + 8 s (`recorded/route.ts:14-24`, `solana-rpc.ts:44`) against 30 (`:11`) |
| Callback error hides the signature | VERIFIED | Throws at `BlinkPreview.tsx:75`; links need a completed or "Sent" card (`:149`) |
| `rpc()` lacks `res.ok`; a 429 reads as "waiting" | VERIFIED | `solana-rpc.ts:46`; `recorded/route.ts:19` |
| `asof` lives only in a card shown once | VERIFIED | `anchor.ts:8`; `recorded/route.ts:71`; `anchor.ts:77` points to a link nothing stores |
| Record loops once the stored result expires | PARTLY | Frozen result never stored (`blink.ts:133`), run dropped (`:38`), no Check again button (`:196`); a second rebuild rides the warm cache, so it should finish |
| Callback trusts `asof` from the URL | VERIFIED, minor | `recorded/route.ts:38,78` |
| Completed-card links are prose | VERIFIED | `recorded/route.ts:77-83` |
| Anyone can use up a wallet's limit | VERIFIED, minor | `ratelimit.ts:31`; per instance |
| `asof` multiplies uncached builds | PARTLY | `tax.ts:173`, `blink.ts:130`; bounded at 30/h per wallet, 300/h per address |
| Memo parser unanchored; multi-instruction accepted | VERIFIED, minor | `anchor.ts:12`; `solana-rpc.ts:75` |
| Hourly step has no budget; one token can take all 12 calls | VERIFIED | `report-data.ts:204,221-229`; `coingecko.ts:61` |
| Failed live-price batch says "no market price" | VERIFIED | `coingecko.ts:320-333`; `report-data.ts:51` |
| Per-sale reading has no file behind it | VERIFIED | `tax.ts:641-705`; only `Results.tsx:449` |
| README claims the page states the exchange limit | VERIFIED | `README.md:108` vs `Results.tsx:889-891` |
| Screenshot and alt text show the old build | VERIFIED | Opened `2-answer.jpg`: ₹5,72,342, "Data provided by Coingecko"; `README.md:19` |
| README counts 24 bugs (my own finding) | VERIFIED | `README.md:91`; `golden-bugs.md` has 26 rows |
| Cold-press timing stale | VERIFIED | `README.md:110` says 8.7–10.5 s; HANDOFF-8 says 11.0–11.9 s |
| "Tax changed" goes stale; empty Apply is silent | VERIFIED | `Results.tsx:647` uses the live total, `changed` is never cleared; `:371-374` |
| Three totals on the answer card; strict line circular | VERIFIED | `Results.tsx:435-449`; `answer.ts:24` |
| Script says "on the day it arrived"; scene 6 overpacked; clips under-budgeted | VERIFIED | `demo-script.md:30,44-48,3,11` |
| No hour fixture | VERIFIED | `fixtures.ts:74` |
| Unknown-remainder tolerance drops 0.000001 token | VERIFIED by derivation | `tax.ts:417`: 1e-12 × 4.19e6 > 1e-6 |
| Trades indexed after the freeze | PARTLY | Plausible at `report-data.ts:75`; lag not measured |
| `maxSupportedTransactionVersion: 1` | PARTLY | `solana-rpc.ts:73`; the read-back passed on the current RPC |
| /blink jargon; /stats zeros | VERIFIED, minor | `blink/page.tsx:29`; `BlinkPreview.tsx:145`; `StatsView.tsx:68-79` |

### 2. Round-1 build list

| Item | Status | Evidence |
|---|---|---|
| R1-1 | Partly | Refusal and freeze built (`record/route.ts:51`, `blink.ts:133,155`); the file is not deterministic (rows 1–4) |
| R1-2 | Done | `record/route.ts:57-62`; `recorded/route.ts:71-85`; links are prose |
| R1-3 | Done | `recorded/route.ts:17-24`; `tx-wait.ts:22-27` |
| R1-4 | Done on screen | `tax.ts:552`; `answer.ts:27-30`; `README.md:100`; not in either file |
| R1-5 | Done | `credit.ts:7`; `docs.golden.test.ts:43` |
| R1-6 | Done | `answer.ts:13-34`; `holdings.ts:95-98`; `Results.tsx:644-650` |
| R1-7 | Done | `blink.ts:126-136`; `record/route.ts:46` |
| R1-8 | Done | `onchain.ts:14,112-120` and `stats.ts:23-49`, per judges; GB-18 |
| R1-9 | Done | `report-data.ts:42,52`; `holdings.ts:102-108` |
| R1-10 | Done | Seven scenes; `docs.golden.test.ts:66` |
| R1-11 | Partly | `Results.tsx:555-577`; the 390 px check is outside the repo |
| R1-12 | Not | No `vercel.json`; needs a deploy |
| R1-13 | Done, with new holes | `coingecko.ts:226-251`; `report-data.ts:219-248` |
| R1-14 | Done | `package.json:5-7`, `.nvmrc`, `ratelimit.ts:28-33`, GB-21 |
| R1-15 | Not | `ci.yml:29-30` still asserts only "5 swaps" |

### 3. Scores (local build)

| Criterion | Round 1 | Round 2 | Why | What reaches 10 |
|---|---|---|---|---|
| Usefulness | 8 | 8.3 | Per-sale shown, estimates better grounded; no filer, CA or ITR-utility proof; date and wick holes | R2-4, R2-8, per-lot purchase entry; real filers |
| Coingecko data at work | 8.5 | 8.8 | Eight endpoints each doing a job, correct credit; silent hourly failure, post-sale lows, wicks | R2-1, R2-4, R2-7, R2-10; data shown in the video |
| Execution | 8.5 | 8.5 | Fixes are real and tested; cancelled by no deploy, no CI run, a non-reproducible record, an unbounded callback | R2-1, R2-2, R2-9; deployed, CI green, cold press timed |
| Solana integration | 8 | 8.3 | Callback and confirm-first are right; no signed Blink record, no registry, `asof` unstored | R2-1, R2-2, R2-6; real record, listing |
| Design and demo | 7.5 | 7.8 | Script and clarity fixed; no video, hero screenshot contradicts the build, crowded answer card | R2-3, R2-5; final video |
| Newcomer lens | 8 | 8.2 | "Why?", phone cost, Apply feedback; per-sale jargon in the headline card, circular strict line | R2-5, R2-12; one unassisted phone tester |

**Overall: 8.3/10 (round 1: 8.1)**

Placement: top 5 likely and top 3 plausible once deployed with a video; judged as it stands live (old main, no video), it would sit outside the top 10.

### 4. Round-3 build list

Re-derive every quoted figure after R2-4.

- **R2-1 Deterministic record** · Execution, Solana, Coingecko · medium. Carry `unchecked` and hourly failures into `complete()`, skip candles open at `asOf`, put `sha` on the record link.
  - `press()` with a build returning `{failedMints: 0, unchecked: 3}` → not stored, card offers "Check again", record POST → 400.
  - `tokenUsdHourly` rejects once (close ₹400, hour ₹240) → the same.
  - Card `sha=A`, rebuild gives B → 400 "The report changed. Press Check again."
- **R2-2 Bounded callback, signature kept** · Execution, Solana · cheap.
  - `anchorTx` never resolves → "Sent, waiting for Solana to confirm" card with `sig` in its href within 12 s.
  - Callback answers 504 → the preview shows the Solscan and verify links.
  - RPC answers 429 five times → "Solana is busy, try again".
- **R2-3 Docs match the build** · Design, Execution · cheap. Retake the four screenshots.
  - Docs test → README has 0 matches of `5,72,342` and `24 bugs`, and contains `11.9 s`.
  - Limits text contains "sent to an exchange".
- **R2-4 Honest low** · Usefulness, Coingecko · medium.
  - Candles 31 May low 2, 1 Jun low 1; sell 10 at 02:00Z on 1 Jun → cost 20 (today 10).
  - Lows `[2, 2, 0.000002, 2]`, closes 2, sell 100 → cost 200 with the note "one low ignored as an outlier".
  - Fallback line → ITR acquisition date `""`, day kept in the detailed note.
- **R2-5 One answer** · Design, newcomer · cheap.
  - Busy fixture → per-sale line inside a disclosure "Other readings".
  - `strictLine(7301)` ends "Most people file with the estimate. Know what you paid? Type it below."
  - Apply JUP ₹9,000, then toggle to ₹0 cost → no "Tax changed" in the JUP row.
  - Empty Apply → "Type what you paid first".
- **R2-6 Memo v2 and tappable links** · Solana · medium.
  - `anchorMemo("2026-27", sha, "2026-12-05T05:33:00.000Z")` → `vda-ledger:v2:fy=2026-27:sha256=<sha>:asof=1796448780`.
  - `parseAnchorMemo("x" + memo + "y")` → `null`; v1 memos still parse.
  - Confirmed callback → `links.actions[0]` is `{type: "external-link", href: "…/verify?tx=<sig>"}`.
- **R2-7 Hourly budget and frozen store** · Execution, Coingecko · medium.
  - Hourly calls hang → `loadEstimates` returns day-close lots within 3 s.
  - Mints `[A, B]`, A with 12 arrivals 1,001 h apart, B with one → B's lot `hourly: true`.
  - `press(…, build16s, 15_000, {asOf})` twice → second is `result`, `build` called once.
- **R2-8 Per-sale in the file** · Usefulness · cheap.
  - `one-sale-two-lots-nil-per-line` → detailed CSV ends `Per-sale reading: taxable income 0, tax 0`.
- **R2-9 CI without new dependencies** · Execution · cheap. Add an `ohlcv/hour` fixture.
  - Fixture-mode blink POST → title contains "₹37,128".
  - Record POST → memo's hash equals `sha256(toEfilingCsv)`.
  - One fixture lot has `hourly: true`.
- **R2-10 "Couldn't be priced just now"** · Coingecko · cheap.
  - 60 held, second batch of 30 returns 500 → "30 tokens couldn't be priced just now".
- **R2-11 Limits and tolerance** · Execution · cheap.
  - 31 presses for wallet V from address A, then one from B with a stored result → 200.
  - Sell 4,194,304.000001 against a lot of 4,194,304 → second line of 0.000001 at unknown cost.
- **R2-12 Jargon** · Newcomer · cheap.
  - /blink shows "SHA-256" and "Action API" only under "Technical details".
  - /stats with counting off → no tiles.

### 5. User-only

| Action | Unlocks |
|---|---|
| Merge, deploy with Upstash, see CI green, time the cold press three times (then decide R1-12) | Execution +0.5; without it every score falls to the old build's |
| Final video from the deployed build | Design +1 to 1.5 |
| Real signed mainnet record from `/blink`, made the sample | Solana +0.5, Execution +0.2 |
| Dialect registry and a real-client screenshot | Solana +0.5 |
| 3–5 real traders and one phone tester, quoted; a CA on per-lot vs per-sale; ITR-utility load | Usefulness +0.5 to 1, Newcomer +0.5 |

### 6. Demo-script changes

- **Scene 3:** say "priced at the market when it arrived", not "on the day it arrived" (`:30`).
- **Scene 1:** leave 1 s of silence after the first sentence.
- **Scene 6:** keep the Action and Record on Solana; move X and Telegram into one line in scene 7.
- **Clips:** budget 30 s, not 18 s, for a total of at most 2:40; clip B must be the real mainnet record ending on `/verify?tx=`.
- **Scene 4:** add one 5 s shot of the data at work: an "in the hour it arrived" lot and the thin-market flag.
- **Before recording:** do R2-5 first so the opening frame carries one figure, then re-derive the figures and re-shoot if "Still reading" appears on camera.