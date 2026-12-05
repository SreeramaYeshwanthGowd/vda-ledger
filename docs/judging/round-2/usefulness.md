## Usefulness judge (Claude Fable 5.2)

Score: 8.5/10 (round 1: 8). The score is for the local build; the live site is still old `main`, so none of this reaches a user yet. A likely first-place entry is a 9 to 9.5: the same sharp problem plus proof of real filers. The half point is for the per-sale reading and better estimates. `npx vitest run`: 287 passed. No browser runs this round.

### 1. Round-1 issues

1. **No evidence the output can be filed: NOT fixed.**
   - The ITR file is unchanged in shape, ending `,,,,,Total,N` (`src/lib/tax.ts:641-658`).
   - There is still no ITR-utility load, CA ruling, tester or quote; the README has none.
   - The page still hands the 4,722 lines to "your CA or tax-filing software" (`src/components/Results.tsx:797`).

2. **Per-lot flooring unquantified and unflagged: FIXED on screen and in the README, not in the files.**
   - `totals.incomePerSaleInr` nets each sale's lines by `swapId` (`src/lib/tax.ts:531-533`, `:552`).
   - The answer shows "If your CA nets lots within one sale: ₹X" when it differs by ₹1 or more (`src/lib/answer.ts:27-30`, `src/components/Results.tsx:449`).
   - The README names it an open question (`README.md:100`).
   - The golden case holds: income 800, per-sale 0 (`src/lib/golden/tax.golden.json:51`).
   - The gap is real: HANDOFF-7 gives per-sale income of ₹16,56,376 against ₹18,34,430, roughly ₹55,000 of tax. It was not re-read after R1-13 (HANDOFF-8).

3. **About 30% of the headline is an estimate; one price per token: PARTLY.**
   - Estimates are better grounded: transfers in use the arrival hour's candle (`src/lib/report-data.ts:219-248`), and the fallback uses candle lows (`src/lib/tax.ts:315-320`, `:430-440`).
   - The estimated share is still ₹1,69,020 of ₹5,70,449 (HANDOFF-8).
   - `ManualCost` is still one ₹/token and one date (`src/lib/tax.ts:43-53`, `:421-429`), so five exchange purchases are still averaged by hand.

4. **Exchange → wallet → DEX → exchange loop: PARTLY (docs only).**
   - `README.md:108` now states that sent-out tokens' purchases stay in the queue.
   - The on-page limits are unchanged: "tokens sent to other people (payments, gifts)" (`src/components/Results.tsx:889-891`).
   - Lots are still consumed only by swaps (`src/lib/tax.ts:405-416`), with no transfer-out flag.
   - There is no exchange import, and `MAX_WALLETS = 3` (`src/lib/report-data.ts:12`).

5. **Advance tax partial: NOT fixed (the lead ruled it out of scope).**
   - Surcharge is still a note (`src/components/Results.tsx:442-447`), with no 234B/C interest.
   - The 194S sentence is unchanged (`src/app/page.tsx:74-75`).

### 2. New issues, ranked

1. **The per-sale reading has no file behind it.**
   - Both CSVs are per-lot only (`src/lib/tax.ts:641-705`), and the figure appears only at `src/components/Results.tsx:449`.
   - A CA who picks per-sale gets a number and nothing to file or check.
   - Test: fixture `one-sale-two-lots-nil-per-line` → the detailed CSV ends with a line `Per-sale reading: taxable income 0, tax 0` (or a per-sale column summing to 0); today neither file contains "per-sale".

2. **The README says the page states a limit it doesn't.**
   - `README.md:108` ends "The app says the same under every report", but `src/components/Results.tsx:889-891` has no mention of exchange-bound transfers or the queue effect.
   - Test: the rendered limits text → contains "sent to an exchange" and "a later sale here can be matched"; today it contains neither.

3. **Estimated lines file an invented purchase date.**
   - The fallback writes the day of the lowest price as "Date of Acquisition" (`src/lib/tax.ts:431-435`, into the ITR file at `:654`).
   - `README.md:84` and `src/components/Results.tsx:791` say the cell is "left blank rather than guessed".
   - This predates round 1, and I missed it; R1-13 makes the date that of a single wick.
   - Test: sell 10 X with no purchase, lows `[[1 Jun, 1], [1 Jul, 3]]`, sale 10 Jul → the ITR line's acquisition date is `""` (the day stays in the detailed file's note); today it is `01/06/2026`.

4. **One bad wick sets the cost, and the sale day's low can come after the sale.**
   - `lowestBetween` takes the minimum low over the whole window (`src/lib/tax.ts:325-333`).
   - Lows are filtered only for `p > 0` (`src/lib/coingecko.ts:262-265`).
   - The sale day's candle is included whole.
   - Test: lows `[2, 2, 0.000002, 2]`, closes all 2, sell 100 → cost 200 with the note "one low ignored as an outlier (under 1% of that day's close)"; today cost 0.
   - Test: sale at 09:00 on a day with low 1 and all earlier lows 2 → cost uses 2.

5. **Stale and loose claims in the docs.**
   - The screenshot alt text gives ₹5,72,342 and ₹33,59,018 (`README.md:19`) against ₹5,70,449 at `README.md:84` and `:90`.
   - The script says "at the market on the day it arrived" (`docs/demo-script.md:30`), which is now the hour or the lowest low.
   - Test: docs test → 0 matches of `5,72,342` in the README.

6. **Hourly pricing is capped at 12 calls** (`src/lib/report-data.ts:210`, `:228`), so one token's arrivals can mix hour and day prices. Each line is labelled, so this is minor.
   - Test: 13 tokens with one arrival each → the answer notes "1 arrival priced at the day's close".

### 3. What reaches 10

**BUILDABLE (code/docs)**
- Purchase lots per token (date, amount, ₹), typed or pasted as CSV. This is still the biggest lever: it shrinks the 30% estimated share and gives real dates.
- Transfer-out flag on the page: "X SOL left this wallet; if you sold it on an exchange, that sale isn't here and its purchase is still in the queue", with an option to remove those lots.
- A per-sale export or summary line, and a one-page per-token summary for the CA.
- New issues 2 to 5: page limits text, blank dates on estimated lines, wick guard, stale figures.
- Later: exchange statement import and more than three wallets.

**USER-ONLY**
- Push and deploy; until then the usefulness is on a laptop.
- Load the ITR CSV into the real ITR-2/3 utility; put a screenshot in the README and fix what it rejects.
- One CA rules on per-lot versus per-sale, quoted in one line.
- 3 to 5 Indian Solana traders run their own wallets before the 15 Dec instalment; quote one.
- Show a real wallet in the final video, not only the samples.
