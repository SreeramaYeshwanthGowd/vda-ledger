**Scores:** BEFORE 7.8, AFTER 8.1 (+0.3). 

This is a real but small polish gain, with no clear regressions. I viewed all 24 pairs; `/stats` has no screenshot, so R11 is checked from code only.

## R1–R11

| # | Applied | Evidence |
|---|---|---|
| R1 | Yes | Every header now has the flat orange ₹ tile matching the card mark, in light and dark (`home-1440-*`, `blink-1440-*`). Step numerals are neutral grey (`home-1440-light`). |
| R2 | Yes | Ledes are regular weight on `home-*`, `result-answer-*`, `verify-*`, `blink-*` and `share-page-1440-light`. The five-line blink intro benefits most. |
| R3 | Yes | `home-1440-light/dark`: the QR block moved under the hero copy, and the form card now ends at "Work out my tax". The dead band is gone. Mobile is unchanged. |
| R4 | Partly | Answer badges are muted tints (`result-answer-1440-light/dark`, `-390`). Table flags sit on one line, so the row height is normal (`result-unusual-price-1440-light`). The liquidity note is wrapping text (`result-sold-today-*`). However, the table flags are still solid blue and yellow pills, so they now clash with the muted answer badges. |
| R5 | Yes | `result-answer-1440-dark` and `result-sold-today-1440-dark`: the four neutral tiles now have a visible surface. |
| R6 | Yes | `og-card-signed-square`: wallet and domain are on their own row, with the Coingecko credit left and "Not tax advice" right. The collision is gone. |
| R7 | Yes | `home-1440-light`, `home-390-*`: step titles are visibly lighter and no longer outweigh the "How it works" heading. |
| R8 | Yes | `home-*`: the audience pill is now small grey text, and the chips are one line joined by " · ". |
| R9 | Yes | `result-sold-today-390-light`: every holding is symbol, then values, with even gaps. The Warren note wraps in full instead of being cut off. |
| R10 | Yes | `verify-*`: the description reads "Checks that the file wasn't changed…". `home-390-*`: the "On a computer, scan the code" sentence is gone. `result-answer-1440-*`: the advance-tax label is on one line and aligned with "still to pay". |
| R11 | Yes (code only) | `StatsView.tsx:47` has `background: "#f26b1d"` and `borderRadius: 4`. |

## Regressions

There are no clear regressions. All of these are minor/taste:

- **Orphaned word on the home hero** (`home-1440-light/dark`, left column): the joined feature line wraps and leaves "yours" alone on a second line.
- **QR is now the heaviest object in the hero** (`home-1440-light/dark`, left column): a bare QR and two "Open in…" buttons sit under the copy with no container or separator. The band is fixed, but the left column now ends on a secondary action instead of the pitch.
- **Result ledes lost separation from the body text** (`result-answer-1440-light/dark`, top card): the two ledes and the two following paragraphs now read as four similar grey paragraphs. Only size separates them.
- **Mixed pill styles on the result page** (`result-unusual-price-1440-light`, flagged row): solid blue and yellow table pills sit against the muted answer badges. This is the R4 gap.
- **Home has no accent left below the header** (`home-1440-light`): with grey numerals and no audience pill, the page is fully monochrome apart from the logo tile.
- **Still two oranges on the result page** (`result-answer-1440-light`): the saturated header mark now sits above pale peach tax tiles. The audit did not ask for the tile to change, but R1 makes the mismatch more visible.

Mobile and dark mode show no breakage, overflow or contrast failures.

## New in AFTER that could confuse a first-time viewer

- **QR beside the form** (`home-1440-*`): the QR and "Open in Phantom / Solflare" come before the form in reading order. A desktop visitor may think scanning is the required first step rather than an alternative to pasting an address.
- **Unmarked warning text** (`result-sold-today-1440-light`, Warren row): the liquidity note is plain olive text with no icon or label. In light mode it can read as a link or a stray annotation rather than a warning.
- **Unanchored audience line** (`home-*`): "For crypto users in India" is small, grey and detached above the headline. It is easy to miss or read as a breadcrumb.
