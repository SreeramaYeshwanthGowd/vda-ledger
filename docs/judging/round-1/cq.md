## Code quality judge (Claude Fable 5.2)

Score: 8/10. On code quality alone this is already at or above a likely first-place entry among ~90 (few will have CI, a fixture mode and hand-derived fixtures). The points lost are on the new Record-on-Solana path and on one unquantified reading of the law.

I could not run the tests or a `node` arithmetic check (blocked in this session), so findings are from reading the code plus 2 browser runs on the local build.

### Top issues that cost points

1. **The Blink records a fingerprint of a file the user never holds, and it goes stale.**
   - `record/route.ts:37-43` hashes the server's report (`blink.ts:109`), which can be up to 10 minutes old and has no typed prices.
   - `README.md:61` says "the file you hand your CA is the one on chain", yet the default button is "FY 2026-27 so far" and `README.md:83` says the wallet still trades.
   - One new swap, a typed price, or "Business income" changes the download, and `/verify` then answers "The memo names a different file" (`anchor.ts:71`), which reads as tampering.
   - It also records when prices failed to load: there is no `failedMints` check at `record/route.ts:39-41`.
   - Failing test: `buildReport` resolves `{report, estimated: true, failedMints: 1}`; expect 400. Today it returns 200 with a transaction.

2. **`/blink` shows "Recorded on Solana" before the transaction is confirmed.**
   - `BlinkPreview.tsx:60-62` shows the completed card as soon as the wallet returns a signature (`wallet.ts:102-106`).
   - A dropped transaction leaves a "Recorded" card, and its `/verify?tx=` link checks once and says "Not verified" (`VerifyForm.tsx:46-51`, `solana/route.ts:26`).
   - Failing test: the signature resolves and `op=tx` returns 404; expect a "sent, confirming" state, not `completed`. Read from code only; I had no wallet to sign with.

3. **The headline tax rests on per-lot "nil" flooring, which only errs upward and is not quantified.**
   - `tax.ts:424-439` floors each lot line of a sale separately.
   - The golden case `one-sale-two-lots-nil-per-line` (`tax.golden.json:37-51`) pins it: 20 JUP bought for ₹3,200 and sold for ₹3,200 gives tax ₹249.60; a per-sale reading gives ₹0.
   - The busy sample has 4,722 lines from 1,341 swaps (seen in the browser), so the gap could be large.
   - `golden-bugs.md:34-36` calls it a question for a CA; the app never shows the per-sale figure.

4. **The Blink press can take about 17 s, not 15.**
   - `press` awaits `store.get` first (up to 2 s, `result-store.ts:9`), then waits the full `BUDGET_MS` (`blink.ts:105,113`), then signs the card.
   - `README.md:108` says "answers within 15 s"; the tests cover only `within()` (`blink.test.ts:38`).
   - The record route's "working" branch has no `after()` to keep the run alive (`record/route.ts:38` vs `tax/route.ts:64`).
   - Failing test: a store that answers after 1.9 s and a build that never resolves; expect `press` to return by 15 s.

5. **Nothing protects the Coingecko quota across requests.**
   - One `/api/report` with 3 wallets and `history=3` is about 147 window calls, 48 at once (`report/route.ts:19`, `coingecko.ts:138,156`), against the 500/min the code cites (`coingecko.ts:136`).
   - The rate limit is per instance and per IP (`ratelimit.ts:9,23`).
   - A 429 is retried at 1, 2 and 4 s and ignores `Retry-After` (`coingecko.ts:94-99,117`).
   - `GET /api/share` runs a full `buildReport` for anyone (`share/route.ts:22`).
   - No test feeds `fetchWithRetry` a 429, and none covers cursor paging (`coingecko.ts:165-171`).

Minor, hand-derived and not run: `tax.ts:373` uses an absolute tolerance while `:379` uses a relative one. Buy 4194304 X, buy 0.3 X, buy 100 X; sell 4194304.3, then sell 100. Expect 3 lines; I derive a fourth of about 1.9e-10 tokens at ₹0/₹0.

### What would move it to 9-10

1. Refuse to record when `failedMints > 0`, and have the record answer link the exact file (freeze the report's `to` time in the link). [buildable: cheap to medium]
2. Poll `op=tx` until confirmed before showing "Recorded"; make `/verify?tx=` retry a 404 a few times. [buildable: cheap]
3. Compute per-sale income alongside per-line and show "per-sale reading: ₹X" with the difference. [buildable: cheap] Then get a CA to say which to file. [user-only: CA review]
4. Run `store.get` inside the budget, drop the wait to about 12 s, and add `after()` in the record route. [buildable: cheap]
5. Add one shared limiter for Coingecko calls, honour `Retry-After`, and add 429 and paging fixtures. [buildable: medium]
6. Keep closed 30-day windows in Upstash so a cold instance doesn't re-read a year. [buildable: medium]
7. Add golden cases for the 2x2 multi-leg split (`normalize.ts:197-210`), FIFO across two wallets, and the large-amount case above. [buildable: cheap]

### What is already strong

- **Signing safety.** The server never signs. `checkSignable` refuses anything but one VDA Ledger memo paid by the connected wallet (`blink-client.ts:70-83`), and a pasted or sample address is refused before any POST (confirmed in the browser).
- **Verification.** `/verify` takes signers from the chain and checks the memo's year and hash in order (`anchor.ts:56-73`). It proves who committed to a file, not that the app produced it, and the page copy claims only that.
- **Secrets and inputs.**
  - Server modules are `server-only`, and logs carry paths, not keys (`coingecko.ts:118-123`).
  - Every route checks addresses as 32-byte base58 (`address.ts:7`).
  - The RPC proxy allows two fixed operations (`solana/route.ts:16-17`).
  - The card signature covers every field (`actions.ts:59-88`).
  - The Telegram webhook secret is checked first (`telegram/route.ts:54`).
  - CORS is `*` only on the Actions routes.
- **Tax math.** 30% plus 4% cess, no set-off, the IST year boundary to the second, advance-tax dates by the Indian date, cumulative whole-rupee rounding, and unpriced swaps consuming lots are all correct and pinned by 24 hand-worked cases with a `why` each.
- **Robustness.** Bounded cache, one request per path at a time, 15 s per attempt and 45 s per call, clamped `/api/estimate`, and no figure shown from an unfinished report.
- **Accessibility and speed.** Skip link, `aria-live` on the answer (`Results.tsx:403`), named row controls, no browser errors, and the busy sample answered in 3.5 s warm on a phone-size screen.