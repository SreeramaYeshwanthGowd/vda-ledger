## Usefulness judge (Claude Fable 5.2)

Score: 8/10 (round 0: 7.5). A likely first-place entry among ~90 is a 9: the same sharp problem plus proof that real people used it. This build closes the cheap gaps from round 0, but nobody has filed with it or been quoted yet.

I used 3 browser runs on the local build (busy sample, FY 2026-27); tests were not run.

### Top issues that cost points

1. **Still no evidence the output can be filed.**
   - The ITR file mimics the form and ends with a `,,,,,Total,N` row (`src/lib/tax.ts:593-610`); nothing shows it loaded into the ITR utility or went past a CA.
   - The busy sample gives 4,722 lines, and the page itself says that is "a job for your CA or tax-filing software".
   - There are no testers and no quote; the submission's only proof is from a demo wallet (`submission.md:42`).

2. **Per-lot flooring is an unresolved legal reading that only raises the tax.**
   - A single sale split across lots is floored per lot (`src/lib/tax.ts:426-439`), so a gain lot and a loss lot in the same sale don't net.
   - The 1,341 swaps become 4,722 lines, so this reading is applied widely; I could not measure how much tax it adds.
   - `docs/judging/golden-bugs.md:34-36` says this is "noted in the README", but the rules section (`README.md:95-102`) states only the per-line rule and does not flag it as an open CA question.

3. **30% of the headline is an estimate, and the correction is still one price per token.**
   - On screen: ₹1,70,913 of ₹5,72,342 is "from estimated purchase prices", against a strict figure of ₹10,98,795.
   - The largest untraced item is "SOL 266.4 sold for ₹21,19,022", which is the exchange-bought case.
   - `ManualCost` is a single ₹/token with one date (`src/lib/tax.ts:43-53`, `:385-393`), so five exchange purchases must be averaged by hand and get one acquisition date.

4. **The exchange → wallet → DEX → exchange loop is still only covered in the middle.**
   - Lots are consumed only by swaps (`src/lib/tax.ts:356-380`), so tokens sent out stay in the queue; `README.md:106` admits this.
   - The on-page limits name "tokens sent to other people" but not the effect on later sales (`src/components/Results.tsx:865-867`).
   - There is no exchange import, and wallets are capped at three (`src/lib/report-data.ts:12`).

5. **The advance-tax figure is partial.**
   - The already-paid box works: typing 200000 changed ₹4,29,257 to ₹2,29,257 still to pay by 15 Dec.
   - There is no late-instalment interest (234B/C), and the surcharge is a warning only (`src/lib/tax.ts:554-556`).
   - Sec 194S is still one sentence (`src/app/page.tsx:74-75`). It is accurate on credit but silent on the buyer's deduction duty in peer-to-peer transfers.

### What would move it to 9-10

1. **[user-only: ITR utility + CA]** Load the ITR CSV into the real ITR-2/3 utility, fix what it rejects, and get one CA to rule on per-lot versus per-sale. Put a screenshot and one quoted line in the README.
2. **[user-only: real users]** Get 3-5 Indian Solana traders to run their own wallets before 15 Dec and quote one. The advance-tax date is the "next week" hook.
3. **[buildable: cheap]** Show the per-sale figure beside the per-lot one ("if your CA nets lots within a sale: ₹X") and state the question in the README rules section.
4. **[buildable: medium]** Purchase lots per token (date, amount, ₹), typed or pasted as CSV. This removes most of the estimated share and gives real acquisition dates.
5. **[buildable: cheap]** Flag transfers out: "X SOL left this wallet; if you sold it on an exchange, that sale isn't here and its purchase is still in the queue."
6. **[buildable: cheap]** A one-page per-token summary for the CA, and one sentence on 194S.
7. **[buildable: expensive]** Exchange statement imports and more than three wallets.

### What is already strong

- **The problem is real and specific.** Exchanges issue tax statements; nobody does for Jupiter or Pump (`README.md:13`). The pitch now says plainly where KoinX is better (`submission.md:16-17`).
- **The answer reconciles on screen.** "Lost ₹33,59,018 overall, still owe ₹5,72,342" is 30% of ₹18,34,430 plus ₹22,013 cess, to the rupee.
- **The engine matches Sec 115BBH.**
  - A swap is a transfer valued at what was received (`src/lib/tax.ts:365`, `:447-451`).
  - Only cost of acquisition is deducted, matched FIFO (`:369-380`).
  - Income per line is `max(0, gain)`, with no set-off (`:439`).
  - Tax is 30% plus 4% cess (`:126-127`, `:494-495`).
  - The financial year runs April to March in Indian time, from FY 2022-23 (`:132-149`).
  - Advance tax uses the 15/45/75/100 schedule and the ₹10,000 threshold (`:537-567`).
  - An unpriced swap now uses up its lots (`:350-363`).
- **Round-0 fixes are in place.** The purchase-price box defaults to "Total paid" with a per-token switch; the already-paid box and the ₹50 lakh surcharge note are there (`src/components/Results.tsx:439-443`).
- **It is honest about uncertainty.** The answer splits into certain, estimated and ₹0-cost parts with the strict figure beside it. Unknown purchase dates are left blank (`src/lib/tax.ts:606`), and four data caveats are listed (176 swaps re-read on-chain, 31 repriced, 63 unusual, 1 left out).
- **It is practical for a CA.** The report offers capital-gains or business-income heads, a detailed CSV with a Solscan link per line (`:613-657`), and a sold-today panel with a thin-liquidity flag.