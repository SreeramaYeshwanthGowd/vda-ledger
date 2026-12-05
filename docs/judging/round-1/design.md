## Design and demo judge (Claude Fable 5.2)

Score: 7.5/10. The product UI is at about 8.5, but there is no final video and the script is overpacked. A likely first-place entry among ~90 scores about 9 here, with a tight single-story video and a first screen that needs no reading.

### Top issues that cost points

1. **There is still no final video, and it is a hard requirement.** `submission.md:6` and `:24` still say `[VIDEO LINK]`. `README.md:275` links only the script. `docs/demo-script.md:8` says the new steps are skipped until this round's code is deployed. Half of this criterion is unjudgeable today.

2. **The script has ten scenes and three hand clips in 2:32–2:50, and the number is spoken late.** In scene 2 the Coingecko sentence comes first, so "Over five and a half lakh" is spoken at about 0:30 (`demo-script.md:25`, `narration.txt:25-27`). It is only on screen by 0:20. The loss twist follows the mechanics, where round 0 asked for it first (`lead.md:102`). The close has no spoken call to action (`demo-script.md:73`). Scene 4 gets 8 seconds, and the margin to the limit is about 10 seconds with three splices.

3. **The thin-market flag contradicts itself, and scene 4 points at it.** The busy report shows "Warren worth ₹1,99,945 … may not sell at this price: about ₹35,87,326 of liquidity" (`src/lib/holdings.ts:93`). A newcomer reads liquidity 18 times the holding as "fine".
   - The casual report has a similar problem: "You owe about ₹71" sits above a green "₹0 certain" badge and "the strictest reading, it would be ₹7,301" (`Results.tsx:434`, `:447`). That is 100 times the answer, with no word on which figure to act on.

4. **"Everything updates" happens off screen.** I typed ₹9,000 for JUP and pressed Apply. The row showed only "Your price", and the headline changed from ₹71 to ₹818 several screens up. Nothing near the button says so. The only `aria-live` region is the answer block (`Results.tsx:403`).

5. **Phone density and leftover jargon.**
   - At 390 px the unknown-cost explanation is one 13-line paragraph before the first input (`Results.tsx:561`).
   - The phone drill-down shows only "Sold for" and "Taxable". There is no Cost column, so "where the number comes from" can't be answered without the desktop.
   - /verify shows "SHA-256 fingerprint" and the raw memo. /blink says "Solana Action API" and "blinks".
   - Local /stats is all zeros with "Usage counting isn't switched on for this deployment yet", and scene 8 sends viewers there.

Not verified: after I tapped "Per token" on mobile, the field labels still read "What you paid for these …". This may be my driver, so check it by hand. I did not reach the "Did you mean the total?" prompt or the share card page.

### What would move it to 9-10

1. **Re-record after deploying.** Open on the twist: "This trader lost ₹33 lakh and still owes ₹5.7 lakh", with the number spoken by 0:12. Name Coingecko after it. End with a spoken "paste your wallet at vda-ledger.vercel.app". [user-only: video]
2. **Cut the script to six beats:** problem and number, unknowns and typed price, drill-down, file and record, verify, blink and Telegram. Drop scene 4 and the usage-page line, and merge clips A and B. Aim for 2:30. [buildable: cheap, then user-only]
3. **After Apply, show the change next to the button:** "Tax changed ₹71 → ₹818", announced politely, with a "See answer" link. [buildable: cheap]
4. **Reword the liquidity flag** to "your holding is 5.6% of this token's market; a sale this size would move the price". Add "what to use" to the strict line: "File with the estimate unless you can't show what you paid". Hide "₹0 certain". [buildable: cheap]
5. **Phone pass:** split the unknown-cost paragraph into two short lines plus "Why?", and show cost in the expanded sale row. [buildable: cheap–medium]
6. **Put the raw memo and SHA-256 on /verify behind "Technical details".** Hide empty /stats sections until there is data. [buildable: cheap]
7. **Get one real tester on a phone, unassisted, and quote them in the video.** [user-only: real users]

### What is already strong

- **The answer is a plain sentence.** "You owe about ₹5,72,342", then "Overall these swaps lost ₹33,59,018, and the tax is still due". Cess is glossed inline, there are certain/estimated/₹0-cost badges, and figures use lakh formatting.
- **Phone-first start works.** Both sample buttons are above the fold at 390×844, with shortened hero copy (F2).
- **Loading is honest.** "Reading swaps… 3 seconds so far" comes with a stated 5–15 s expectation. The busy report arrived in 8.1 s cold, and the casual one instantly when cached.
- **The price trap is fixed.** Total paid is the default, the edited row moves to the top with "Your price", and the banner recounts to "1 priced by you". The share note warns that the card still shows ₹71.
- **Accessibility basics are in place.** There is a skip link and an ordered h1–h3 outline. Controls have names ("Expand JUP", "Apply the price for JUP"), and Solscan links have per-row aria-labels (`Results.tsx:878`, `:1005`). No browser errors in six runs.
- **/verify reads well for an accountant.** One click gives "Verified … Recorded on Solana on 3 Dec 2026", with a Solscan link.
- **The filing guidance is plain.** "What next? Most people send both files to their CA", and the 4,722-line warning.
- **Attribution is everywhere.** "Data provided by Coingecko" is on every data block.