# VDA Ledger unslop audit

**Date:** 5 December 2026, Asia/Calcutta (IST)  
**Status:** audit only. No product code was changed. Nothing was committed or pushed.  
**Live site:** https://vda-ledger.vercel.app  
**Repo:** `/Users/sreerama/IDEAS/vda-ledger`  
**Sample used:** busy memecoin trader `H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC`, FY 2026-27 (tax shown: ₹5,79,539 from 1,345 swaps).

This audit follows [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0. The skill was cloned to `~/IDEAS/_tools/unslop` for this run and was not installed globally.

**Method.** Screenshots were taken from the live site with Playwright at 1440 (light and dark) and 390 (mobile). Dark mode exists via `Theme mode="system"` (the default) and `prefers-color-scheme`; there is no in-app toggle. The audit itself was run with the Claude CLI and **only** `--model claude-fable-5-2` (Fable 5.2, the judge model; no substitute). I then opened every cited file and line, checked the screenshots, and dropped or downgraded anything that did not hold.

Prior Fable Design score: **7.8** (lowest category).

---

## Slop level: light (polish mode)

None of the heavy tells are present: no hue gradients, gradient text, glows, blobs, glass, emoji, sparkles, uppercase tracked labels, italics, negative tracking, hype words, exclamation marks, fake data, unverified claims, looping motion, `transition-all`, or `hover:scale`. Copy is specific and plain. Numbers use Indian grouping and, in the tables, tabular figures.

What remains is default Astryx-neutral styling that nobody fully tuned to the brand the product already has on its share/OG card: a pale peach stand-in for the brand orange, solid semantic pills competing with the tax tile, a dark-mode muted-tile token collision, one layout gap on the home split, and a footer overflow on the signed square card.

Polish mode applies: keep the existing brand (₹ mark, orange accent, warm card palette `#14110f` / `#f5f1ea` / `#f26b1d`), type family (Figtree via Astryx), and layout. Do not invent a new look. Bigger ideas stay as suggestions.

---

## Direction

Derived from the product, then built around the brand that already exists on the card.

- **Product.** Tells an Indian Solana trader the rupee tax they owe on their swaps, and hands them the Schedule VDA file and a signed proof for their CA.
- **Character.** Exact, plain-spoken, a little stern.
- **World.** A chartered accountant's desk in filing season: ledger ink on warm paper with one stamp. That world is already the card (`#14110f`, `#f5f1ea`, `#f26b1d`). App chrome stays a quiet neutral; it should not become a brown page.
- **Moments.** The rupee figure you owe (the headline, and the single orange "Tax to pay" tile), and the warm-dark share/blink card.
- **Signature.** The orange ₹ tile (`#f26b1d` fill, `#14110f` glyph) as the mark in the header and on the card, with orange otherwise reserved for the one number owed.

---

## Real findings

Clear unslop signs, or a judge-visible defect, with a concrete fix. Ranked by Design impact versus risk.

### R1. Two oranges, two marks
**Where:** `src/components/AppFrame.tsx:24` uses `<Badge variant="orange" label="₹" />`. Astryx maps that to `--color-background-orange: light-dark(#ffc7a1, #503424)` and `--color-text-orange: light-dark(#622700, #ffb37e)`. The card mark at `src/app/api/actions/tax/card/route.tsx:30` is a flat `#f26b1d` tile with a `#14110f` ₹. Visible in every header screenshot versus `og-card-signed-wide.png` / the blink card.  
**Also:** on the home screen the peach accent appears on the audience badge (`ReportApp.tsx:336`) and the three "How it works" step numerals (`src/app/page.tsx:52`), while the primary CTA is black, so the accent marks nothing important.  
**Fix:** replace the header badge with a flat 24×24 tile, radius 6, background `#f26b1d`, "₹" in `#14110f` at about 15px, same in dark (contrast about 6:1). Use `Badge variant="neutral"` for the step numerals. Never use `#f26b1d` as text on white (about 3:1).  
**Design:** +0.1.  
**Demo video:** the header mark changes in every frame. Small, but visible side by side. A full re-record is not required if you accept a slightly different mark; do re-record if you want a pixel-matched cut.

### R2. Ledes are semibold
**Where:** `--text-large-weight` is `--font-weight-semibold` (600). Used for almost every multi-line lede: `ReportApp.tsx:340,345`, `Results.tsx:414,425,429,457,484`, `src/app/verify/page.tsx:16`, `src/app/blink/page.tsx:17`, `SharedResult.tsx:20`, `StatsView.tsx:62`. Worst on the five-line blink introduction.  
**Fix:** `weight="normal"` (400) on those `Text type="large"` ledes, keep `color="secondary"`.  
**Design:** +0.1.  
**Demo video:** a subtle weight change on home and result copy. No re-record needed.

### R3. Dead band on the home split (when the QR shows)
**Where:** `home-1440-light.png` / `home-1440-dark.png`. The left column (headline, lede, chips) ends well above the fold; the right-hand form card runs much taller because `OpenInWallet` and its QR sit inside the card (`ReportApp.tsx:475-480`) whenever no wallet extension is found. Playwright, and a judge in a plain browser, see this. A visitor with Phantom installed may not, because that block is wrapped in `available.length === 0`.  
**Fix:** move `<OpenInWallet>` out of the form card to the bottom of the left column, 24px below the chips, `md+` only. The card should drop to roughly the height of the left column. Leave mobile as it is (the QR is already `hidden md:block`).  
**Design:** +0.1 to +0.15, on the first screen judges see without a wallet.  
**Demo video:** **re-record the home input shot if the QR is in frame.** If the current video was recorded with Phantom available and no QR, this may not show.

### R4. Too many solid colour pills on the result
**Where:** `result-answer-1440-light.png` (and dark). `src/lib/answer.ts:16-18` emits solid `success` / `info` / `warning` badges (₹ certain, estimated, ₹0 cost). The four stat tiles then add an orange tax tile and a yellow "Losses the law ignores" tile (`Results.tsx:205,493,496`). Table sale rows stack "unusual price" / "checked on-chain" pills under the date (`Results.tsx:960-962`; `result-unusual-price-1440-light.png`), so a flagged row is about two line-heights taller than its neighbours. On mobile, the Warren liquidity note is a yellow pill truncated to "a sale this size …" (`Results.tsx:184-186`; `result-sold-today-390-light.png`).  
**Not slop, left as they are:** the blue "Advance tax" banner and the yellow "tokens came in without a purchase" / "Things to check about the data" disclosures. Those are semantic notices with meaning, not decoration.  
**Fix:**
- Answer badges: muted tints, or `variant="neutral"`, not solid green/blue/yellow.
- Table flags: move into the existing `HStack` at `Results.tsx:956` so the sale row stays one line.
- Liquidity note: `Text type="supporting"` in `var(--color-text-warning)` (or secondary), allowed to wrap, not a truncated pill.
- Optional but high-leverage (see T1): make the losses tile muted so orange is the only coloured tile.  
**Design:** +0.1.  
**Demo video:** **pill colours on the busy-wallet result, and the Warren row in "If you sold everything", will change. Re-record those two shots if the video must match the site.** The table-flag alignment alone is safe if the video never rests on a flagged sale row.  
**Tests:** `answer.ts` is pinned by golden fixtures (`clarity.golden.test.ts`). Changing badge variants may need a fixture update.

### R5. Muted stat tiles vanish in dark mode
**Where:** `result-answer-1440-dark.png`, `result-sold-today-1440-dark.png`. `Tile` uses `Card variant="muted"` for the neutral tiles (`Results.tsx:205`). In theme-neutral, `--color-background-muted` and `--color-background-card` are both `#1b1b1b` in dark, so "Taxable gains", "Total sale value", "Worth today" and "This year's tax, then" have no visible surface against the parent card. The orange and yellow tiles still read. Confirmed in the dark screenshots, not only from tokens.  
**Fix:** give muted tiles a surface step, e.g. `background: var(--color-neutral)` (`#0000000F` light, `#ffffff1A` dark), plus a hairline, or a bordered default `Card`. Check contrast after the change.  
**Design:** +0.05 to +0.1, for dark-mode viewers only. Light mode stays almost identical.  
**Demo video:** none, unless the current cut includes dark mode (it should not).

### R6. Signed square OG card: footer collision
**Where:** `shots/og-card-signed-square.png`. The line "Solana wallet H4os…VRRC · vda-ledger.vercel.app" overprints "Not tax advice". Cause: a `space-between` row with a ~500px string in a 544px-wide content box (`route.tsx:51-55`; square card is 640px with 48px padding). This is a rendering bug, not an unslop sign, but it is judge-visible on any square unfurl (Telegram, some embeds). The wide 1200×630 card is fine. The in-page blink preview we captured used a shorter footer (no wallet string) and did not collide.  
**Fix:** when `wallet && !wide`, put the wallet · domain on its own row; put the Coingecko credit left and "Not tax advice" right on the next row. Keep 22px, gap 6, `#8a8278`.  
**Design:** +0.05, and it removes a clear defect.  
**Demo video:** none unless the cut shows a signed square card (for example a Telegram unfurl). The wide X card and the unsigned question card are unchanged.

### R7. "How it works" step titles are weight 700
**Where:** `src/app/page.tsx:53`, `<Heading level={3}>` with no `type`, so it uses `--text-heading-3-weight: var(--font-weight-bold)` (700). Visible on `home-1440-light.png` ("Read every swap", "Price it in rupees", "Apply India's rules") as heavier than the section H2.  
**Fix:** `weight="semibold"` (600), or `type` that maps to 600. Hierarchy from size, not 700.  
**Design:** +0.03 to +0.05.  
**Demo video:** none if the video never rests on that section; slight if it does. No re-record required.

### R8. Audience pill and feature chips on the landing hero
**Where:** `ReportApp.tsx:336` ("For crypto users in India" peach pill above the headline) and `ReportApp.tsx:348-353` (four neutral chips under the lede). The chips are hidden on small screens already. This is the landing-page "pill above the headline" / chip-stack sign, even though the words are concrete and not hype.  
**Fix:** audience line becomes `Text type="supporting" color="secondary"`. Chips become one muted sentence, or a single line joined by " · ", or come out (they repeat "How it works").  
**Design:** +0.05.  
**Demo video:** the home shot changes slightly. Re-record optional.

### R9. Mobile holding lines are uneven, and a warning is clipped
**Where:** `result-sold-today-390-light.png`. "INFINITE" and "SOL" break onto their own line; "Warren" and "NIO" stay inline (`Results.tsx:171-188`). The Warren liquidity badge is ellipsized and loses its meaning.  
**Fix:** under 640px, each holding is a `VStack gap={0.5}` (symbol, then values), with `gap={3}` between holdings, and the liquidity note as wrapping text (see R4).  
**Design:** +0.03.  
**Demo video:** none at 1440. Only if the video includes this mobile panel.

### R10. Small copy and layout nits
- **Optional said twice.** `VerifyForm.tsx` sets `isOptional` (the label already reads "Schedule VDA CSV · Optional") and the description also starts with "Optional:" (`:208`, `:219`, `:266`). Drop the prefix from the description.  
- **Phone copy mentions a hidden QR.** `OpenInWallet.tsx:40` hides the QR below `md`, but `:45` still says "On a computer, scan the code with your phone's camera." Confirmed on `home-390-light.png`. Wrap that sentence in `hidden md:inline` (or split the copy).  
- **Advance-tax label wraps off the baseline.** `Results.tsx:524`, `width={260}`: "Advance tax already paid for these / swaps" sits short of the "still to pay" figure (`result-answer-1440-light.png` and dark). Use `width={320}` or let it share a column without a fixed 260.  
**Design:** +0.02 together.  
**Demo video:** verify sample loses one word; the advance-tax row shifts slightly. No meaningful re-record.

### R11. `/stats` bars use the wrong accent, and a 3px radius
**Where:** `StatsView.tsx:47`, `background: "var(--color-accent, #f26b1d)"` with `borderRadius: 3`. `--color-accent` in theme-neutral is `#1b1b1b` / `#f1f1f1`, so the `#f26b1d` fallback never applies and the bars are ink, not brand orange.  
**Fix:** `background: "#f26b1d"`, `borderRadius: 4`.  
**Design:** +0.02.  
**Demo video:** none (`/stats` is not in the demo).

---

## Taste items (optional)

Not required to "unslop". Apply only if you agree.

- **T1.** `Results.tsx:496`: "Losses the law ignores" tile from `warning` (yellow) to muted, so orange is the only coloured tile on the answer. About +0.05. **Changes the result shot.** Flag for the video.
- **T2.** `AppFrame.tsx:19`: the logo sits near the viewport edge while the content column starts further in (all 1440 shots). A common app-shell pattern. Aligning them would need a `TopNav` padding API that I have not verified. About +0.03. Header would shift in every frame. Low priority.
- **T3.** Load Figtree 600 into the `ImageResponse` in `route.tsx` so the card matches the app (it currently declares `fontWeight: 700` on the default OG face). The card already reads well. About +0.05. **Would change the blink and share cards. Re-record both. Skip this before judging.**
- **T4.** `Disclosure.tsx`: native `<details>` triangle next to Astryx chevrons on the warning banners. One icon set. +0.01. No video impact.
- **T5.** `Results.tsx:1042`: the "Token" Solscan link is `color="secondary"`; "Swap" (`:902`) is default primary. Match them. +0.01.
- **T6.** Time of day is 12-hour on the sold-today panel (`Results.tsx:135`, "9:58 pm") and on verify (`VerifyForm.tsx:25`, "5:43 pm"), but `istTime` in `format.ts:34` is 24-hour ("10:05 IST"). They do not usually appear on the same screen (`istTime` is for a frozen blink report). Optional: one clock style, 12-hour with IST, e.g. "10:05 am IST". +0.01.

**Suggestion, not a fix.** No missing "moment" needs inventing; the ₹ figure and the card already carry it. One optional idea is to give the headline figure the accent treatment and not repeat it in the first tile.

---

## Dropped or downgraded from the Fable draft

- **"You owe about ₹…" is heavier than the home H1."** False positive. Both use `<Heading type="display-2">`. In Astryx, `type` overrides the level's visual style with display-scale sizing and **lighter** weight. `--text-display-2-weight` is `--font-weight-normal` (400). The 700 heading weight applies only to level-3 headings *without* `type`, which is the "How it works" step titles (kept as R7).
- **"Card fontWeight 700 never renders."** Unverified. The signed card figure in `og-card-signed-wide.png` already looks distinctly heavy. Left only as T3 (optional font match), not as a defect.
- **Info/warning banners as slop.** The advance-tax banner and the "tokens came in without a purchase" / "Things to check" disclosures carry meaning. Not treated as "every element highlighted."
- **"Powered by Coingecko API" links larger than their sentence.** Plausible (`AppFrame.tsx:47,53`, `Results.tsx:91`, `blink/page.tsx:28`) but the Link default size was not confirmed in source, and the difference is slight. Not listed as a real item.
- **`blink-sample-1440-light.png` header sitting mid-page.** Capture artifact: Playwright `fullPage` stitched a sticky `TopNav`. Not a product bug.

---

## Expected Design gain

If **only real items** (R1–R11) are applied: about **+0.2 to +0.4**, taking Design from 7.8 to roughly **8.0–8.2**. That matches a light polish pass, not a restyle.

The subset that leaves the current demo video untouched (R2, R5, R6, R7, R9, R10, R11, and the table-flag part of R4) is about **+0.15 to +0.25**.

Gains are estimates, not additive. Unslop alone will not move this into top-1; the voice-over and the demo still matter more.

---

## Demo video risk (summary)

| Change | Re-record? |
|---|---|
| R1 header ₹ tile | Visible in every frame; optional |
| R3 move the QR | **Yes, if the QR is in the home shot** |
| R4 muted answer/table pills; liquidity as text | **Yes, for the result and "sold everything" shots if they must match** |
| R5 dark muted tiles | No (video is light) |
| R6 square card footer | Only if a signed square / Telegram card is in the cut |
| R8 audience line and chips | Optional, home only |
| T1 losses tile to muted | Flag, result shot |
| T3 Figtree on the card | **Skip before judging** (blink + share cards) |

Do not carry the warm card palette onto app surfaces. Do not add orange beyond the mark and the tax tile.

---

## Screenshots

All under `/Users/sreerama/IDEAS/vda-ledger/docs/judging/unslop-2026-12-05/shots/`.

**Home / input**
- `home-1440-light.png`
- `home-1440-dark.png`
- `home-390-light.png`
- `home-390-dark.png`

**Busy-wallet result, FY 2026-27**
- `result-answer-1440-light.png`
- `result-answer-1440-dark.png`
- `result-answer-390-light.png`
- `result-sold-today-1440-light.png`
- `result-sold-today-1440-dark.png`
- `result-sold-today-390-light.png`
- `result-unusual-price-1440-light.png`

**Verify (after "Try a sample proof")**
- `verify-empty-1440-light.png`
- `verify-sample-1440-light.png`
- `verify-sample-1440-dark.png`
- `verify-sample-390-light.png`

**Blink**
- `blink-1440-light.png`
- `blink-1440-dark.png`
- `blink-390-light.png`
- `blink-sample-1440-light.png` (full-page stitch of the sticky nav is a capture artifact)

**Share / OG**
- `share-page-1440-light.png`
- `og-card-square.png` (default unsigned question; also the site OG image)
- `og-card-wide.png`
- `og-card-signed-square.png` (shows the footer collision)
- `og-card-signed-wide.png`

The most telling three, also copied to the box:
- `home-1440-light.png` — peach mark, audience pill, chip stack, dead band beside the QR
- `result-answer-1440-light.png` — solid pills, orange + yellow tiles, wrapped advance-tax label
- `og-card-signed-square.png` — the real brand orange, and the footer collision

---

## Residual risk if we later apply the real items

- Astryx APIs for Badge muted tints and `TopNav` padding are not all verified. Prefer props that already exist, or `className`, rather than fighting component internals.
- `#f26b1d` is only safe as a fill with `#14110f` on it, not as text or a link on white.
- Changing `answer.ts` badge variants may require a golden-fixture update.
- Re-check R1 and R5 in dark mode after applying them.
- Do not restyle ControlProof with this skill's "own palette / signature" advice; that app needs to stay native to Jira. (ControlProof is a separate audit.)

Credit: unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.
