## Lead judge (Claude Fable 5.2)

I re-checked every finding at the source and used 4 browser runs on the local build. The cold Blink card was not reproduced (my press was warm and returned ₹5,72,339). Tests and build were not run (forbidden).

### 1. Verification of the seven reports

| Finding | Verdict | Evidence |
|---|---|---|
| Typed per-token price is a trap | VERIFIED | Typed 5 for Hakes: loss went ₹33,59,041 → ₹8,32,77,808, "What you paid" ₹10,22,09,285, no warning, row left the visible five (`Results.tsx:517`) |
| Phone first screen has nothing to press | VERIFIED | At 390×844 only the address box edge shows; sample buttons are below the fold |
| Banner title text doesn't open the box | VERIFIED | Clicking the title did nothing; only "Expand" worked |
| Unpriced swap skips both lot queues | VERIFIED | `tax.ts:322-326`; test checks only length (`tax.test.ts:211`) |
| `/api/estimate` accepts any range | VERIFIED | `estimate/route.ts:24`; one call per 30 days per wallet (`coingecko.ts:99`) |
| Anyone can list any wallet on `/stats` | VERIFIED | GET records it (`share/route.ts:32`); shown at `StatsView.tsx:134-142` |
| Cache wiped at 500; no in-flight de-dupe; `tokenUsdNow` no catch; `tokenUsdOn` dead | VERIFIED | `coingecko.ts:68`, `:39-40`, `:214-225`, `:174` |
| Retry worst case 67 s > `maxDuration` 60 | VERIFIED | `coingecko.ts:34,43,52`; `report/route.ts:8` |
| Telegram: no budget, no `tg()` timeout, stats awaited before reply | VERIFIED | `telegram/route.ts:117-118`; `telegram.ts:18` |
| "Every number comes from Coingecko" | VERIFIED | `README.md:35`, `submission.md:27`; amounts also come from Helius and RPC |
| Memo `fy` never compared | VERIFIED | `anchor.ts:33-40` |
| No CI, no route tests, no `cardIsSigned` test, no `aria-live` | VERIFIED | no `.github/`; greps empty |
| Unnamed row controls | VERIFIED | 25 links "Token (opens in new tab)", "Expand row" |
| Docs omit `CARD_SECRET`, `COINGECKO_API_BASE`, `TELEGRAM_BOT_USERNAME`, `/api/holdings` | VERIFIED | `README.md:196,239-246` |
| Only symbols kept from `/tokens/multi` | VERIFIED | `coingecko.ts:196-200`; Warren is ₹2,21,107 of ₹2,22,693 held |
| Cold Blink exceeds 15 s; "Check again" is per instance | PARTLY | `blink.ts:13`, `route.ts:15`, `README.md:102` ("12 to 26 s cold"); my two web runs took 5.4 s and 13.5 s minutes apart |
| Transfers-in ignored when swap buys exist | PARTLY | `tax.ts:485-489`. Not wrong in law (FIFO isn't mandated), but contradicts `README.md:73` |
| Tokens sent out keep their lots | VERIFIED, not now | Native SOL transfers aren't in the feed (`coingecko.ts:134`) |
| `/verify` reads memo via own proxy | PARTLY | `VerifyForm.tsx:85`; signature check is local |
| "Estimate leans low" | PARTLY | Lowest-price rule raises tax; arrival-day lots can understate, disclosed at `README.md:76` |
| "CoinGecko" spelling | REJECTED | The attribution guide's approved line is "Data provided by Coingecko" |
| TDS sentence is wrong | REJECTED | `page.tsx:74-75` is accurate: no deduction, so no credit. A 194S caveat is optional |
| Narration blurs INR timing | REJECTED | USD at execution, then converted; `page.tsx:22` says "that day's rate" |
| `CARD_SECRET` falls to "dev" | REJECTED | No key means no reports at all (`coingecko.ts:38`) |
| `.env.example` missing | REJECTED | Present, 25 lines, empty values |

**Law:** per-row `max(0, gain)`, cost-only deduction, 30% + 4% and the 15/45/75/100 schedule are right. Surcharge is omitted but disclosed (`tax.ts:7`). One open CA question: a single sale split across lots is floored per lot, which matches the form but can exceed a per-sale reading.

### 2. Build list (best gain per effort first)

**F1. Purchase price by total, with a sanity check** · Design, Usefulness, newcomer · cheap
- Fixture: 10,00,000 tokens sold for ₹1,000. Typing total ₹800 gives cost ₹800, income ₹200, tax ₹62.40.
- Typing 5 per token (implied ₹50,00,000) shows "Did you mean the total you paid?" and leaves the report unchanged until confirmed. The edited row stays visible.

**F2. Phone first screen** · Design, newcomer · cheap
- Fixture: at 390×844, "Try a busy memecoin trader" on `/` and "Use a sample wallet" on `/blink` have `bottom ≤ 844`.

**F3. Wording pass** · Coingecko, Execution, Usefulness · cheap
- "Every price comes from Coingecko"; three lines on "why not KoinX"; "or to an exchange" in the limits; the missing settings and route.
- Fixture: "Every number comes from Coingecko" has 0 matches in README and submission; the settings table contains `CARD_SECRET`.

**F4. Clamp `/api/estimate`** · Execution · cheap
- Fixture: `from=1970-01-01T00:00:00Z&to=2026-12-01T00:00:00Z` returns 400 `{"error":"Bad date range."}` and `loadEstimates` is not called. Span over 4 years + 1 day, or `to` after now, also returns 400.

**F5. Unpriced swap still moves lots** · Execution · cheap
- Fixture (flat ₹80): 10 USDC→10 JUP; 10 JUP→5 XYZ with both prices 0; 50 USDC→10 JUP; 10 JUP→60 USDC.
- Expected: exactly one JUP row, `costInr` 4000, `incomeInr` 800, `unpriced.length` 1. Today it is 800 and 4000. XYZ gets no lot.

**F6. Share listing only on opt-in** · Execution, credibility · cheap
- Fixture: `GET /api/share` returns 200 `{url,text}` with `recordShare` called 0 times; `POST` calls it once.
- Add a tamper test: changing `tax=` makes `cardIsSigned` false.

**F7. Client hardening and deadlines** · Execution · cheap
- Fixtures: 501st cache insert keeps the other 500 minus the oldest; two concurrent identical calls make one fetch; `tokenUsdNow` with one failing batch returns the other's prices.
- A hung upstream rejects within 45 s. The bot sends "taking longer, send it again" at 45 s and replies before `recordReport`.

**F8. Liquidity flag and logos from the existing call** · Coingecko, Design · cheap
- Confirm the field names in a live response first; I did not verify them.
- Fixture: holding worth ₹2,21,107 with pool reserves of $500 at ₹90 shows "may not sell at this price: about ₹45,000 of liquidity"; reserves of $1,000,000 show no flag.

**F9. Blink: finished result in the shared store** · Solana, Execution · medium
- Honest approach: store only completed reports in Upstash for 10 minutes, with their time. The first cold press still says "Still reading".
- Fixture: press 1 returns title "Still reading this wallet's swaps". After the work resolves, press 2 with an empty `runs` map returns "You owe about ₹… for FY 2026-27", with `buildReport` called once.

**F10. Advance tax: already-paid box and surcharge note** · Usefulness · cheap
- Fixture: tax ₹5,72,339 with ₹2,00,000 paid shows "₹2,29,254 still to pay by 15 Dec 2026".
- Income ≥ ₹50,00,000 shows "surcharge may apply and isn't included"; ₹49,99,999 doesn't.

**F11. Memo year check, raw memo, extra rule** · Solana · cheap
- Fixture: memo `fy=2025-26` with a message saying 2026-27 returns `{ok:false, reason:"The memo names a different year."}`.
- `/actions.json` also lists `/api/actions/**`.

**F12. Accessibility and progress** · Design, newcomer · cheap
- Fixture: `[aria-live="polite"]` contains "You owe about ₹"; controls are named "Expand SOL" and "SOL on Solscan"; clicking the banner title reveals "What you paid per".

**F13. Blink that transacts** · Solana (largest gain) · medium to expensive
- A "Record on Solana" button on the result card. It needs a signing path in `BlinkPreview.tsx:56-60` and a verify-by-transaction mode.
- Fixture: `POST /api/actions/tax/record?fy=2026-27 {account}` returns `{type:"transaction", transaction}`. Decoded: fee payer = account, one Memo instruction, data `vda-ledger:v1:fy=2026-27:sha256=<hash of toEfilingCsv(report)>`.

**F14. Synthetic fixture mode and CI** · Execution · medium
- Hand-made data in the API's shape, not recorded paid data.
- Fixture: with `VDA_FIXTURES=1` and no key, `/api/report` for the fixture wallet returns 200 with a fixed swap count and total; a workflow runs test and build.

**F15. Transfer lots for every sold token with an arrival** · Execution · medium
- This changes the headline figure and adds calls. If it's skipped, fix `README.md:73` instead.
- Fixture: 100 JUP arrive in May at ₹50; 100 bought in June at ₹100; 100 sold in July at ₹200. Expected: cost ₹5,000, income ₹15,000 (today ₹10,000).

**Not now:** exchange imports and per-lot entry; removing lots on transfers out; LP, staking and airdrop detection; minute-candle pricing; row charts; caching all windows in Redis; more than three wallets; late-payment interest.

### 3. User-only list

| Action | Expected gain |
|---|---|
| Re-record the video: number by 0:20, loss twist first, spoken call to action, real Phantom memo | Design +1.5 to 2; also a hard requirement (`submission.md:20`) |
| Deploy the final build before recording and submitting | Protects Execution |
| 5-10 real traders before 15 Dec, one quoted | Usefulness +1 |
| Real-user mainnet proofs and non-zero `/stats` | Solana +0.5 |
| Submit to Dialect's registry now; add a real-client screenshot | Solana +0.5 to 1 |
| One CA review, and load the CSV into the ITR utility (Total row, per-lot flooring) | Usefulness +0.5 to 1 |

### 4. Scores

| Criterion | Score | What 10 requires |
|---|---|---|
| Usefulness | 7.5 | Real filers quoted, CA-checked file, exchange leg covered |
| Coingecko data at work | 8 | The same depth plus data visibly working on screen (liquidity, logos) and exact claims |
| Execution | 8 | No holding card on a judge's first press, CI, runs without a paid key, F4-F7 closed |
| Solana integration | 7 | A registered Blink that signs a transaction, and real users' proofs |
| Design and demo | 7 | Final video that lands the number in 20 s, phone-first start, no price trap |
| Newcomer lens (not averaged) | 7.5 | First tap visible on a phone; no step that can silently produce nonsense |

**Overall: 7.5/10.** Top 10 is very likely and top 5 plausible. Top 3 needs the video, F1-F3, and either F13 or real users; with those it reaches about 8.5.