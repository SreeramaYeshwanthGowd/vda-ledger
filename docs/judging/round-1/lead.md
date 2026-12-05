## Lead judge (Claude Fable 5.2)

I re-checked every finding at the source and used 3 browser runs on the local build. Tests, build and a wallet signature were not run (forbidden or not possible headless). I could not get a cold Blink press: the server was warm and answered in under a second.

### 1. Verification

| Finding | Verdict | Evidence |
|---|---|---|
| Build not pushed or deployed; CI never ran | VERIFIED | `judge-polish` has no upstream; `origin/main` is `054641f`; `submission.md:53,56` |
| Blink memo hashes a file the user may never hold | VERIFIED | Hash is the server's default CSV (`blink.ts:109`), kept 10 min (`:69`). A typed price, Business income or a new swap gives "The memo names a different file" (`anchor.ts:71`); `README.md:61` overclaims |
| Record allowed when prices failed | VERIFIED | No `failedMints` check at `record/route.ts:39-41` |
| A failed-prices result is stored for 10 min, though the card says "Check again in a minute" (my own finding) | VERIFIED | `blink.ts:110` stores every result; text at `:152` |
| Record's completed card has no signature or link in a real client; Blink records never reach `/stats` | VERIFIED | `record/route.ts:44-55`; links only in `BlinkPreview.tsx:133-139`; only the website posts (`ReportApp.tsx:286`) |
| "Recorded on Solana" shown before confirmation; `/verify?tx=` checks once | VERIFIED | `BlinkPreview.tsx:60-62`; `VerifyForm.tsx:80-82`; 404 at `api/solana/route.ts:26` |
| Blink press can exceed 15 s; record's "working" branch has no `after()` | VERIFIED, small | `store.get` (up to 2 s, `result-store.ts:9`) runs before the budget (`blink.ts:105,113`); `record/route.ts:38` |
| Cold busy press may time out on Vercel | PARTLY | README says 9.3–10.5 s cold locally (`README.md:108`); one judge saw 17.1 s under shared load. Unknown on Vercel until deployed |
| Helius worst case about 63 s, over `maxDuration` 60 | VERIFIED | 3 × 20 s + 3.5 s (`onchain.ts:71-94`); `report/route.ts:8` |
| `stats.ts` fetch has no timeout | VERIFIED | `stats.ts:25` |
| `rpc()` has no `res.ok` check or retry | PARTLY | It still throws on bad JSON; no retry is disclosed (`README.md:108`) |
| Per-lot flooring only raises tax, is unquantified, and the README doesn't flag it | VERIFIED | `tax.ts:424-439`; `golden-bugs.md:36` says "noted in the README" but `README.md:98` doesn't |
| "Lowest market price" is the lowest daily close | VERIFIED | `coingecko.ts:227`; `README.md:79` |
| Holdings past 150 are reported as "no market price" | VERIFIED | `report-data.ts:30,39,47`; `Results.tsx:194` |
| README `/tokens/multi` row is stale | VERIFIED | `README.md:47` vs `coingecko.ts:252-260` |
| Credit line isn't approved for on-chain data | VERIFIED | Guide fetched today: "Data provided by Coingecko" is on the price list only; "Powered by Coingecko API" is on both. `credit.ts:5` |
| Rupee rate is USDC's daily price | PARTLY | Daily is disclosed; the README row names `usd-coin` but not the depeg risk (`README.md:44`) |
| Liquidity flag reads as reassurance | VERIFIED | `holdings.ts:93` prints the reserve, 18× the holding |
| "₹0 certain" badge; strict line gives no guidance | VERIFIED | Seen on the casual sample: ₹71, "₹0 certain", "it would be ₹7,301" (`Results.tsx:434,447`) |
| Apply gives no feedback near the button | VERIFIED | Typed 9000 for JUP: headline went ₹71 → ₹818 off screen; the row shows only "Your price" |
| Script speaks the number late; ten scenes; no spoken call to action | VERIFIED | `demo-script.md:25,73`; `submission.md:24` still `[VIDEO LINK]` |
| No `engines` field or `.nvmrc` | VERIFIED | `package.json`; `README.md:236` |
| Coingecko 429 ignores `Retry-After`; no shared limiter | VERIFIED, not now | `coingecko.ts:95` |
| One price and date per token; transfers out keep lots; three wallets | VERIFIED, not now | `tax.ts:43-53`; `README.md:106`; `report-data.ts:12` |
| Rate limit may be shared behind a Blink proxy | PARTLY | `ratelimit.ts:23`; proxy behaviour not confirmed |
| Float-tolerance extra line | PARTLY | Absolute `EPS` at `tax.ts:373` vs relative at `:379,381`; not reproduced |
| Tests: 207 declared vs 233 claimed | REJECTED | 205 `it(` plus table-driven cases (`tax.golden.test.ts:64`, `normalize.golden.test.ts:43`, `routes.golden.test.ts:55`); 233 is plausible |
| "Per token" label doesn't switch on a phone | REJECTED (driver) | Label switches in code (`Results.tsx:616`); the driver clicked the paragraph text. Check by hand |
| Memo is "decorative"; needs a Merkle tree or program | REJECTED as a defect | Page copy claims only what a memo proves; goes to not now |
| 194S sentence incomplete; no 234B/C interest | REJECTED | `page.tsx:74-75` is accurate; interest is out of scope |

**Law.** The engine is right on the settled points: 30% + 4% cess, cost of acquisition only, no set-off even against other VDA gains, no carry-forward, FIFO as a reasonable method. One question is open: whether a single sale matched to two lots is one transfer (net the lots) or two (floor each). The per-lot reading is the cautious one and matches the form's one date per line, so keep it as the headline, but show the per-sale figure and say so.

### 2. Build list

**R1-1. Make the Blink record honest and reproducible** · Solana, Execution · medium
- Refuse to record when `failedMints > 0`, and don't store such results.
- Carry the report's "as of" time and hash in the "open the full report" link, so the site rebuilds that exact file. On a mismatch `/verify` says "this isn't the file recorded; the wallet may have traded since, or the report used typed prices".
- Fixture: `buildReport` resolves `{estimated: true, failedMints: 1}` → POST record returns 400 `{message: "Prices for 1 token couldn't be loaded… Check again in a minute."}`; a second press calls `buildReport` again.
- Fixture: a report frozen at time T has `sha256(toEfilingCsv)` equal to the memo's hash after a later swap is added to the feed.

**R1-2. Record callback instead of an inline completed card** · Solana · cheap
- `links.next` becomes `{type: "post", href: "/api/actions/tax/recorded?fy=…"}`. That route reads the transaction (retrying about 10 s), lists it on `/stats`, and returns a completed card whose description contains `vda-ledger.vercel.app/verify?tx=<sig>`.
- Fixture: POST `{account, signature}` with a valid memo transaction → 200 `{type: "completed", description: /verify\?tx=<sig>/}` and `recordProof` called once. A transaction not found after the retries → 200 `{type: "action", title: "Sent, waiting for Solana to confirm"}` with Check again.

**R1-3. Confirm before saying "Recorded"; retry on `/verify?tx=`** · Solana, Execution · cheap
- Fixture: signature resolves and `op=tx` answers 404, 404, 200 → the page shows "Sent, confirming…" then "Recorded on Solana". Never a red "Not verified" for a 404 inside the first 20 s.

**R1-4. Show the per-sale reading** · Usefulness, tax correctness · cheap
- Fixture (`one-sale-two-lots-nil-per-line`): `totals.incomeInr` 800 and `totalTaxInr` 249.60 are unchanged; new `totals.incomePerSaleInr` is 0 and the page shows "If your CA nets lots within one sale: ₹0". Add the question to the README rules.

**R1-5. Wording and attribution pass** · Coingecko · cheap
- `CREDIT_TEXT = "Powered by Coingecko API"`; `README.md:44` says "USDC's rupee price, daily"; `:47` says "symbols, logos, pool reserves"; `:79` says "lowest daily close"; fix `README.md:61`.
- Fixture: docs test finds 0 matches of "Data provided by Coingecko" and of "lowest market price" in the README.

**R1-6. Answer clarity** · Design, newcomer · cheap
- Fixtures: tax ₹71, all estimated → no "certain" badge, and the strict line ends "File with the estimate unless you can't show what you paid".
- Holding ₹1,99,945 with reserves ₹35,87,326 → "about 5.6% of this token's market; a sale this size would move the price".
- After Apply for JUP at ₹9,000, text next to the button reads "Tax changed ₹71 → ₹818" inside `aria-live="polite"`.

**R1-7. Blink budget** · Execution, Solana · cheap
- `store.get` runs inside the budget, and the record route gets `after()`.
- Fixture: store answers after 1.9 s and the build never resolves → `press` returns `working` by 15.0 s (fake timers).

**R1-8. Deadlines** · Execution · cheap
- Fixtures: Helius hanging on every attempt → `chainDeltas` resolves within 25 s with `failed = batch.length`. A hung Upstash pipeline returns null within 3 s.

**R1-9. Holdings cap** · Coingecko · cheap
- Fixture: 160 balances, all priced upstream → the panel says "10 tokens weren't priced (over 150 held)", not "have no market price". Price tokens with open lots first.

**R1-10. Demo script to six beats** · Design · cheap
- Fixture: the first "Say" line contains "lost over thirty-three lakh" and "five and a half lakh"; the last contains "vda-ledger.vercel.app"; at most 7 scenes; drop scene 4 and the usage-page line.

**R1-11. Phone and jargon pass** · Design, newcomer · cheap
- Unknown-cost text becomes two short lines plus "Why?"; raw memo and SHA-256 on `/verify` go under "Technical details"; cost shown in the expanded sale row on a phone.
- Fixture: at 390 px the first price box is at most 500 px below the banner title.

**R1-12. Cold Blink for the samples** · Execution, Solana · cheap, only with Upstash
- Do this only if the deployed cold press shows "Still reading". A Vercel cron every 9 minutes runs the two sample wallets through `press`, so the shared store holds a real finished report, and the card says "worked out at HH:MM". Nothing is faked; other wallets keep the honest card.
- Fixture: store holds a summary with `at` → the card description contains "Worked out at".

**R1-13. Estimates from the candle low and the arrival hour** · Coingecko · medium
- Fixture: candle `[ts, o=2, h=3, l=1, c=2]` → the fallback cost uses 1 and the note says "lowest price".

**R1-14. Hygiene** · Execution · cheap
- `engines`, `.nvmrc`, rate limit keyed on `account` as well as IP, and a golden case for the float tolerance (buy 4194304, 0.3, 100; sell 4194304.3, then 100 → exactly 3 lines).

**R1-15. One Playwright smoke test in CI on fixture mode** · Execution · medium
- Fixture: fixture wallet → "₹37,128" → CSV download → `/blink` press shows the same figure.

**Not now:** per-lot purchase entry and exchange imports; removing lots on transfers out; closed windows in Upstash; a shared Coingecko limiter; Merkle or self-verifying records; the token-info trust signal; hourly rupee rates; more than three wallets; 234B/C interest.

### 3. User-only

| Action | Expected gain |
|---|---|
| Push, deploy with Upstash, confirm CI is green, time the cold busy press | Protects Execution 8.5; hard requirement |
| Re-record the video from the cut script | Design +1 to 1.5; hard requirement |
| Sign Record on Solana from `/blink` with a real wallet and make it the sample | Solana +0.5 |
| Submit to Dialect's registry and add a real-client screenshot | Solana +0.5 |
| 3–5 real traders before 15 Dec, one quoted | Usefulness +0.5 to 1 |
| Load the CSV into the ITR utility; one CA rules on per-lot vs per-sale | Usefulness +0.5 |

### 4. Scores (local build)

| Criterion | Score | Change | 10 requires [buildable] | 10 requires [user-only] |
|---|---|---|---|---|
| Usefulness | 8 | +0.5 | R1-4; per-lot purchase entry | Real filers quoted; CA and ITR-utility check |
| Coingecko data at work | 8.5 | +0.5 | R1-5, R1-9, R1-13 | Data shown working in the video |
| Execution | 8.5 | +0.5 | R1-1, R1-7, R1-8, R1-15 | Pushed, deployed, CI green; depends on deploy |
| Solana integration | 8 | +1 | R1-1 to R1-3 | Real signed Blink record, registry listing, real users' records |
| Design and demo | 7.5 | +0.5 | R1-6, R1-10, R1-11 | Final video; the score is capped until it exists |
| Newcomer lens | 8 | +0.5 | R1-6, R1-11 | One unassisted phone tester |

**Overall: 8.1/10 (+0.6).** Top 5 is likely and top 3 plausible. First place needs the user-only list (video, deploy, a real signed record, a few real users) plus R1-1 to R1-6, which would bring it to about 8.8.