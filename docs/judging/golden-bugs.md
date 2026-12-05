# Golden-fixture bugs

Every place where the code disagreed with a hand-derived golden fixture (src/lib/golden/). The expected value comes
from the law, the ITR form or the spec, worked out by hand before the test ran. "Fix" is the commit that made the
fixture pass.

| ID | Area | Sample input | Expected | Actual before | Fix |
|---|---|---|---|---|---|
| GB-1 | tax engine: whole-rupee rounding | 3 JUP from three ₹8 lots sold for $1.25 (₹100) at ₹80/USD (`rounding-a-sale-adds-up-to-its-consideration`) | lines 34 + 33 + 33 = ₹100, the sale's value | 33 + 33 + 33 = ₹99: each line rounded on its own. Also why "Total sale value" moved by a few rupees when a price was typed (HANDOFF-4 open issue 1) | ce62458 |
| GB-2 | tax engine: whole-rupee rounding | one lot of 3 JUP costing ₹100, sold one at a time (`rounding-a-lot-cost-is-spent-in-full`) | costs 33, 34, 33 = ₹100 (rounded cumulatively per lot) | 33 + 33 + 33 = ₹99 of a ₹100 purchase | ce62458 |
| GB-3 | advance tax | tax ₹5,72,308, now 16 Dec 2026 00:00 IST (15 Dec 18:30 UTC) | next instalment 15 Mar 2027 | 15 Dec 2026 (the date was taken in UTC, so for 5½ hours after midnight in India a passed date was shown as next) | ce62458; `nextAdvanceTax()` in tax.ts |
| GB-4 | blink, Telegram, card image, share text, answer heading | a report with 1 swap | "from 1 swap"; "Your swap made no gain." | "from 1 swaps"; "None of your 1 swaps made a gain. They still go…" | the commit after ce62458 ("one swap, not 1 swaps"); `count()` in format.ts |
| GB-6 | "if you sold today" copy | busy sample, 5 Dec: Warren ₹1,99,213 bought by swap (no gain) + 20 small balances with no visible purchase (₹213 gain) | "what you hold is worth ₹2,00,802 … would add up to ₹67" plus "₹… of what you hold came in without a swap we can see" | "What this wallet holds is worth ₹2,00,802 … but it came in without a swap we can see": all of it, because every rupee of *gain* was untraced | the commit after F10 ("only when all of it did"); `allHeldUntraced()` in holdings.ts |
| GB-5 | blink | 1 token whose prices failed to load | "Prices for 1 token couldn't be loaded just now, so it counts at ₹0 cost…" | "…so they count…" | same commit as GB-4 |
| GB-7 | /blink page (its own blink client) | sample wallet, FY 2026-27 result card, press "Record on Solana" (`blink-client.golden.test.ts`) | refused before anything is posted: "Record on Solana needs your own wallet to sign: connect it above. A sample or pasted address can't sign." With a connected wallet, the transaction goes to the wallet, and only after it signs is the "Recorded on Solana" card shown | the record route built the transaction, the page ignored it and showed the "Recorded on Solana" card from `links.next`, though nothing was signed or sent (any answer it didn't know was silently dropped) | 1be40cd; `pressBlocked()`, `stepFor()`, `checkSignable()` in blink-client.ts |

## Checked and agreed (no change)

- 30% + 4% cess on positive gains, losses nil per Schedule VDA line, no set-off within or across tokens, FIFO with
  partial lots, typed prices and dates, the estimate rules, FY bounds in IST, the ITR CSV, normalize (duplicates,
  routes, chain repair, the 3x rule, $1 stablecoins), "if sold today" lines, the blink cards, Actions headers on
  every response (GET, POST, errors, 429, OPTIONS, actions.json, open), `cardIsSigned` against every edit, the proof
  message and signatures, the memo format and checks, the breakdown tree, rupee formats and address checks.
- Spec reading kept: a sale split across two lots gives two Schedule VDA lines, each with "nil in case of loss"
  (the form has one acquisition date per line). A per-sale reading would net the lots; that is a question for a CA,
  noted in the README, and the code keeps the per-line rule.
- "Merkle": there is no Merkle tree in the code base. The "tree" is the token › sale › lot breakdown (tree.ts),
  pinned by `proof.golden.test.ts`.
