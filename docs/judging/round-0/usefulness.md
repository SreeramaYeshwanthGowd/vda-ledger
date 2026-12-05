## Usefulness judge (Claude Fable 5.2)

Score: 7.5/10. A likely first-place entry among ~90 is a 9: the same sharpness of problem plus evidence that real people used it. This one has a sharper problem and a more honest answer than most tax tools, but no real user yet and no import-tested filing path.

### Top issues that cost points

1. **No sign anyone has filed, or could file, with the output.** The "Download for ITR" file is built to mimic the form (`src/lib/tax.ts:532-549`) and ends with a `,,,,,Total,N` row (`src/lib/tax.ts:548`). The only check is a unit test of its own string format (`src/lib/tax.test.ts:287-297`). Nothing shows it loaded into the ITR utility or went past a CA. The busy sample's 4,722 lines make this the whole question, and the page itself says that's "a job for your CA or tax-filing software".

2. **A third of the headline is a guess, and the guess leans low.** In the browser the sample showed ₹5,72,339, of which ₹1,70,913 is "from estimated purchase prices", against a strict ₹10,98,790. An untraced token is costed at the lowest market price in the visible window (`src/lib/tax.ts:343-364`). That window defaults to one year before the FY, three at most (`src/app/api/report/route.ts:19`). The README admits this is "not a floor" (`README.md:76`). The fix on offer is one price per token, not per purchase (`src/lib/tax.ts:43-53`, `:298`), so someone who bought SOL on an exchange in five lots must average by hand.

3. **The real trader's loop is exchange → wallet → DEX → exchange, and only the middle is covered.** There is no exchange import (`README.md:100`). Tokens sent out of the wallet never leave the FIFO queue: lots are consumed only by swaps (`src/lib/tax.ts:331-342`) and transfers are modelled inbound only (`src/lib/tax.ts:242-248`). After a cash-out to an exchange, later sales are matched against lots that already left. Wallets are capped at three (`src/lib/report-data.ts:12`).

4. **It gives "tax on these swaps", not "what to pay on 15 Dec".** The advance-tax line is right (15/45/75/100% at `src/lib/tax.ts:498-506`, ₹10,000 threshold at `src/components/Results.tsx:296`) and showed "₹4,29,254 by 15 Dec". But there is no box for tax already paid, no interest for late instalments, and no surcharge (`src/lib/tax.ts:7`), which applies above ₹50 lakh total income, a level heavy traders reach.

5. **TDS is waved off in one sentence.** The start page says "there is no TDS to claim back here" (`src/app/page.tsx:74-75`). That is true for claiming credit, but Sec 194S puts the deduction duty on the buyer in peer-to-peer transfers, and the app never mentions it. A CA reading this would want a line on it.

A smaller point for the track lens: someone new to crypto in India buys on an exchange, which already issues a tax statement. The real user is the DEX-native trader, and the pitch should say so.

### What would move it to 9-10

1. **[user-only: CA and ITR utility]** Load the ITR CSV into the actual ITR-2/3 utility, fix whatever it rejects (the Total row is the first suspect), and have one CA review a report. Put a screenshot and one quoted line in the README. This turns "looks like the form" into "files".
2. **[user-only: real users]** Get 3-5 Indian Solana traders to run their own wallet before the 15 Dec advance-tax date and quote one. The date is a ready-made "next week" hook.
3. **[buildable: medium]** Purchase lots per token (date, amount, ₹ price), typed or pasted as CSV, instead of one price per token. This is a small exchange import and removes most of the "estimated" share.
4. **[buildable: cheap]** Remove lots when tokens are transferred out, or at least flag "X SOL left this wallet; if you sold it on an exchange, that sale isn't here".
5. **[buildable: cheap]** An "already paid" box that nets the advance-tax figure, a surcharge warning when taxable gains pass ₹50 lakh, and one honest sentence on 194S.
6. **[buildable: cheap]** A summary-by-token PDF for the CA alongside the 4,722 lines.
7. **[buildable: expensive]** More than three wallets and exchange statement imports (CoinDCX, WazirX, Binance).

### What is already strong

- **The problem is real and specific.** Exchanges issue tax statements; nobody does for Jupiter or Pump (`README.md:13`). The "lost ₹33,59,041 overall, still owe ₹5,72,339" line is the product's reason to exist, and the figures reconcile exactly on screen (30% of ₹18,34,419 plus ₹22,013 cess).
- **The engine matches Sec 115BBH.**
  - Each swap is a transfer, with consideration set to the rupee value received (`src/lib/tax.ts:322-327`).
  - Only cost of acquisition is deducted, matched FIFO (`src/lib/tax.ts:331-342`).
  - Income per line is `max(0, gain)`, so losses never offset anything (`src/lib/tax.ts:400`, test at `src/lib/tax.test.ts:139`).
  - Tax is 30% plus 4% cess (`src/lib/tax.ts:455-456`, test at `src/lib/tax.test.ts:114-127`).
  - The FY runs April to March in Indian time, tested at the midnight boundary (`src/lib/tax.ts:132-139`, `src/lib/tax.test.ts:45-47`, `:95-96`).
  - Fees are excluded as a cost and stablecoin disposals are taxed, both stated in plain words on the start page.
- **It is honest about uncertainty.** The answer splits into certain, estimated and ₹0-cost parts (`src/lib/tax.ts:513-519`), shows the strict figure beside it, leaves unknown purchase dates blank rather than inventing them (`src/lib/tax.ts:531`), and lists what isn't covered under every report (`src/components/Results.tsx:734`).
- **It reaches past a toy.** The report combines up to three wallets, offers capital-gains or business-income heads (`src/lib/tax.ts:528`), a detailed CSV with a Solscan link per line (`src/lib/tax.ts:590`), the advance-tax date and an "if you sold today" panel. The cold busy report took 18 s locally with no browser errors.