## Design and demo judge (Claude Fable 5.2)

Score: 7/10. A likely first-place entry among ~90 scores 9 here: a finished video that lands the answer inside 20 seconds, plus a phone-first screen a newcomer can act on at once. The product UI is near that level; the video (not final) and three rough edges below hold it back.

### Top issues that cost points

1. **No final video, and the script buries its own hook.** `docs/demo-script.md:3` says the only cut is of older code. `docs/demo-script.md:9` promises the answer within 20 seconds, but scene 2 (`docs/demo-script.md:26`, `narration.txt:23-25`) opens with a 40-word sentence about the data pipeline before "Over five and a half lakh". By my estimate that puts the number at about 0:27, with about 62 words crammed into 19 seconds.
2. **The typed purchase price is a trap for a newcomer.** The box asks "What you paid per Hakes" (`src/components/Results.tsx:517`), a per-token price for a coin held in crores. I typed 5 and pressed Apply:
   - "Overall these swaps lost" jumped from ₹33,59,041 to ₹8,32,77,808, and "What you paid" went to ₹10,22,09,285, with no warning.
   - The Hakes row dropped out of the five visible rows, so my entry and its "Bought on" field were no longer on screen.
   - This is the exact step scene 3 demos ("Just type it in").
3. **On a phone, the first screen has nothing to press.** At 390×844 the headline and a 50-word paragraph fill the screen. The address box sits at the very bottom edge, and "Try a casual trader" is below the fold. On the Blink page the card is also below a long paragraph.
4. **The cold busy report took 28 seconds against a promise of "5 to 15".** The waiting text is at `src/components/Waiting.tsx:34`; the second load took 3 seconds. There is only a seconds counter, no stages or swap count. The app's own code has no `aria-live` region (grep of `src/components` found none), so a screen-reader user may hear nothing when the answer arrives. I did not check whether the design-system spinner announces itself.
5. **The story ends without an ask, and the top of the answer is dense.**
   - The close (`docs/demo-script.md:62`) never says "paste your wallet at…"; the link is only on a card.
   - Scene 7 packs three channels into 27 seconds.
   - The answer card shows three coloured badges plus a "strictest reading" line before the tiles (`src/components/Results.tsx:383-394`). On the casual wallet that reads "₹0 certain" beside "it would be ₹7,301", which is alarming for a ₹71 answer.
   - Clicking the title text of the yellow unknown-cost box did not open it in my run; only the chevron button did.
   - `/stats` on the local build shows all zeros and "Usage counting isn't switched on for this deployment yet". I did not check the live site.

### What would move it to 9-10

1. Re-record the video with scene 2 reordered: click, "Over five and a half lakh… and this trader lost thirty-three lakh", then one clause on Coingecko. End with a spoken call to action. [user-only: video]
2. Ask for "Total you paid for all N tokens (₹)" instead of a per-token price, or offer both. Warn when the cost is far above the sale value, and keep the edited row pinned in view. [buildable: cheap]
3. On mobile, shorten the intro to one line and put the address box and both sample buttons on the first screen. Do the same for the Blink card. [buildable: cheap]
4. Show staged progress ("1,341 swaps read… pricing… estimating 37 tokens"), a truthful time range for big wallets, and an `aria-live="polite"` announcement of the answer. [buildable: medium]
5. Fold the three badges and the "strictest reading" line into one "How sure is this?" line. Make the whole banner header clickable. [buildable: cheap]
6. Cut scene 7 to the Blink and Telegram only, and show one phone shot of the report. [user-only: video]
7. Get a real user's memo proof and non-zero `/stats` on the live site before judging. [user-only: real users, mainnet proof]

### What is already strong

- **The answer is written the way a person would ask.** The headline is "You owe about ₹5,72,339", followed by "Overall these swaps lost ₹33,59,041, and the tax is still due" (`src/components/Results.tsx:371-380`). Cess, VDA, Schedule VDA and "fingerprint" are all explained in the sentence that uses them.
- **Sample wallets work with one click and no wallet extension.** The no-extension message is reassuring ("it works the same, and nothing is signed").
- **The drill-down is clear.** Token, then sale, then a Solscan "Swap" link, with "unusual price" and "checked on-chain" badges. The mobile table drops to two columns sensibly.
- **`/verify` is a one-click story.** "Try a sample proof" turns green with a plain sentence and a Solscan link in about 6 seconds.
- **The share caveat is spelled out.** After I typed a price, the share row said the card still shows ₹5,72,339 and why.
- **The basics are in place.** There is a skip link, a clean h1, h2, h3 order, labelled inputs (`src/components/Results.tsx:517`, `:529`), no browser errors on any page, and Coingecko attribution in every panel that shows data.
- **The script has a real arc.** Problem, number, twist, proof, then channels, at 2:12 with room under the limit.