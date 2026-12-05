# VDA Ledger: demo script (7 scenes, under 3 minutes)

The video is recorded automatically by a Playwright script (`record.mjs`, scene by scene, with the waits cut out), then a voiceover and three hand-recorded clips are added. Each scene lists what's on screen, then what to say. The number comes in the first line, the link and what to do next in the last. With the guide voice (`voice.mjs`, 106 s of speech), the recorder holds each scene for its line. A dry run on a local build of this round's code (5 December) came to 2:01 before the hand clips; about 18 s of clips brings it to roughly 2:20. The limit is 3 minutes.

The sample wallet still trades, so its figures move a little every day. The script uses rounded numbers so the voice never contradicts the screen. On 5 December the local build showed for the busy sample: about ₹5,70,449 owed ("over five and a half lakh"), 1,341 swaps this year ("over thirteen hundred"), a ₹33,70,238 loss overall ("over thirty-three lakh"), and ₹10,98,795 counting untraced tokens at ₹0 cost ("over ten lakh").

**Before re-recording**
- Deploy this round's code first: the recorder reads the live site, and the newer steps (advance tax already paid, total or per token, verify by transaction, Record on Solana from the blink) are skipped on an older deployment.
- The answer is on screen within the first 15 seconds.
- Hand-recorded clip A (scene 5): Phantom signs the report on the website, "Record on Solana" sends the memo, and the proof card says "Recorded on Solana".
- Hand-recorded clip B (scene 6): on `/blink` with Phantom connected, "Record on Solana" on the result card; Phantom shows one memo; approve; "Sent. Waiting for Solana to confirm it…", then the card says "Recorded on Solana" with "See the record on Solscan" and "Check it on the verify page". Clicking the second opens `/verify?tx=…`. This is a real transaction (about 0.000005 SOL) and only the wallet's owner can make it.
- Hand-recorded clip C (scene 6): the Telegram bot answering a pasted wallet, on a phone.

## 1. The answer first [0:00–0:17]

**Show:** the start page; click "Try a busy memecoin trader"; the answer appears.

**Say:** "This Solana trader lost over thirty-three lakh rupees this year, and still owes over five and a half lakh in tax. In India every swap is a taxable sale: thirty percent on every gain, and losses don't count. Exchanges give you a tax statement. On Solana, nobody does. So I built one."

## 2. Where it comes from [0:17–0:36]

**Show:** the answer with its certain, estimated and ₹0-cost parts; then the advance-tax card and its "Advance tax already paid" box ("₹4,27,837 still to pay by 15 Dec 2026" when nothing has been paid).

**Say:** "It reads every swap from Coingecko's onchain wallet-trades data: over thirteen hundred this year, each priced at the moment it happened, in rupees at that day's rate, and checked against Solana when the feed looks wrong. Every gain is taxed on its own, so the losses can't help. And it shows the next advance-tax instalment, less what you've already paid."

## 3. The unknowns [0:36–1:00]

**Show:** the box for tokens that came in without a visible purchase; "Count them at ₹0 cost" and back to "Use market estimates"; then the price box's "Total paid | Per token" switch.

**Say:** "Now, a lot of these tokens came in from outside, so there's no swap showing what they cost. The harshest reading treats them as zero cost. That's over ten lakh. Instead, we price each one at the market on the day it arrived. Know what you actually paid? Type the total, or the price per token. Everything updates."

## 4. Zoom in [1:00–1:12]

**Show:** expand a token, then a sale, then its purchase lots; point at "checked on-chain" and a Solscan link.

**Say:** "Want to see where that number comes from? Open any token. You'll see every sale, and the purchases it used, oldest first. And every sale links to its transaction on Solana."

## 5. File it, prove it [1:12–1:32, plus clip A]

**Show:** the Schedule VDA download, then (clip A) Phantom signing the report and "Record on Solana"; then `/verify`, "Try a sample proof": Verified, with the mainnet record ([the sample memo on Solscan](https://solscan.io/tx/3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F), confirmed 3 Dec 2026, 5:43:15 PM IST, signed by `jtnssjAfm5HjzARL5LgEPE1oMZeJ9zABq1Hk7svhEmB`; "Try a sample record" checks the same transaction).

**Say:** "Then, the part you actually need: Schedule VDA, laid out like the ITR form, plus a detailed file for your CA. Sign it with your wallet, and put its fingerprint on Solana. Your CA opens the verify page and sees it at once: this wallet signed this exact file, recorded on Solana on this date."

## 6. Take it where you trade [1:32–1:52, plus clips B and C]

**Show:** the signed share card; then the Solana Action preview at `/blink` with the sample wallet: the result card and its "Record on Solana" button; then clip B (the real signature from the blink) and clip C (@vdaledger_bot answering in Telegram).

**Say:** "Or skip the website. Open it as a Solana Action: your tax, right in the post. One more tap records it on Solana, signed in your own wallet, and it waits for Solana to confirm before it says so. Share it on X as a signed card, or send your wallet to our Telegram bot. Same answer, wherever you are."

## 7. Try it [1:52–2:01]

**Show:** the closing card (logo, vda-ledger.vercel.app, @vdaledger_bot).

**Say:** "Coingecko prices behind every rupee. Solana to check it, and prove it. Try it now at vda-ledger.vercel.app, with your own wallet or a sample one."
