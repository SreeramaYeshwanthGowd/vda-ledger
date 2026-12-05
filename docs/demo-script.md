# VDA Ledger: demo script (about 2 minutes 50 seconds)

The video is recorded automatically by a Playwright script (`record.mjs`, scene by scene, with the waits cut out), then a voiceover and three hand-recorded clips are added. Each scene lists what's on screen, then what to say. Timings are from a dry run on a local build of this round's code on 5 December (2:32 before the hand clips; about 18 s of clips brings it to roughly 2:50). With the guide voice (`voice.mjs`), the recorder holds each scene for its line. The limit is 3 minutes.

The sample wallet still trades, so its figures move a little every day. The script uses rounded numbers so the voice never contradicts the screen. On 5 December the busy sample showed: about ₹5,72,342 owed ("over five and a half lakh"), 1,341 swaps this year ("over thirteen hundred"), a ₹33,59,018 loss overall ("over thirty-three lakh"), and ₹10,98,795 counting untraced tokens at ₹0 cost ("over ten lakh").

**Before re-recording**
- Deploy this round's code first: the recorder reads the live site, and the new steps (advance tax already paid, total or per token, if-you-sold-today flag, verify by transaction, the share opt-in, Record on Solana) are skipped on an older deployment.
- The answer is on screen within the first 20 seconds.
- Hand-recorded clip A (scene 5): Phantom signs the report on the website, "Record on Solana" sends the memo, and the proof card says "Recorded on Solana".
- Hand-recorded clip B (scene 9): on `/blink` with Phantom connected, "Record on Solana" on the result card; Phantom shows one memo; approve; the card turns into "Recorded on Solana" with "See the record on Solscan" and "Check it on the verify page". Clicking the second opens `/verify?tx=…`, which says "Recorded on Solana" and names the wallet. This is a real transaction (about 0.000005 SOL) and only the wallet's owner can make it.
- Hand-recorded clip C (scene 9): the Telegram clip, on a phone.
- Name the Coingecko endpoint that drives it (the onchain wallet-trades endpoint) once, out loud or on screen.

## 1. The problem [0:00–0:17]

**Show:** the start page.

**Say:** "If you trade crypto in India, every swap is a taxable sale. Thirty percent on every gain, and your losses don't count. You may even owe it during the year, as advance tax. Your exchange gives you a tax statement. But if you trade on Solana? Nobody does. So I built one."

## 2. One answer [0:17–0:40]

**Show:** click "Try a busy memecoin trader"; the answer appears, with its certain, estimated and ₹0-cost parts; then the advance-tax card with its "Advance tax already paid" box ("₹4,29,257 still to pay by 15 Dec 2026" when nothing has been paid).

**Say:** "We pull every swap from Coingecko's onchain wallet-trades data: over thirteen hundred this year, each priced at the moment it happened, converted to rupees, and checked against Solana when the feed looks wrong. The answer? Over five and a half lakh. The catch: overall, this trader lost over thirty-three lakh. Every gain is taxed on its own. And it shows the next advance-tax instalment, less what you've already paid."

## 3. The unknowns [0:40–1:04]

**Show:** the box for tokens that came in without a visible purchase; "Count them at ₹0 cost" and back to "Use market estimates"; then the price box's "Total paid | Per token" switch.

**Say:** "Now, a lot of these tokens came in from outside, so there's no swap showing what they cost. The harshest reading treats them as zero cost. That's over ten lakh. Instead, we price each one at the market on the day it arrived. Know what you actually paid? Type the total, or the price per token. Everything updates."

## 4. If you sold today [1:04–1:12]

**Show:** "If you sold everything you hold today": the holdings with their token logos, and the "may not sell at this price" flag on a holding that's large next to its pool (on 5 December: Warren, worth 5.6% of what its pools hold, just over the 5% line, so the flag can come and go with prices; the recorder points at it only when it's there, and the line still holds without it).

**Say:** "And if you sold everything today? Live Coingecko prices for what the wallet holds, with a warning when a token's market is too thin to sell at that price."

## 5. Zoom in [1:12–1:25]

**Show:** expand a token, then a sale, then its purchase lots; point at "checked on-chain" and a Solscan link.

**Say:** "Want to see where that number comes from? Open any token. You'll see every sale, and the purchases it used, oldest first. And every sale links to its transaction on Solana."

## 6. File it [1:25–1:38, plus clip A]

**Show:** the Schedule VDA download, then (clip A) Phantom signing the report and "Record on Solana".

**Say:** "Then, the part you actually need. Schedule VDA, laid out exactly like the ITR form, plus a detailed file for your CA. Sign it with your wallet, and put its fingerprint on Solana."

## 7. Verify [1:38–1:55]

**Show:** `/verify`, "Try a sample proof": Verified, with the mainnet record. Then "A Solana transaction", "Try a sample record": Verified, "The file matches the record signed by wallet jtns…".

**Say:** "Your CA opens the verify page, and sees it straight away. Your wallet signed this exact file, and it was recorded on Solana, on this date. Or just paste the Solana transaction: it checks the signer, the year and the file."

## 8. Share [1:55–2:07]

**Show:** the answer's share row with the "Also list it on the public usage page" box (off unless ticked), then the signed share card.

**Say:** "And it goes where traders already hang out. Share your number on X, as a signed card, so nobody can fake one. Listing it on our public usage page is up to you."

## 9. Take it where you trade [2:07–2:22, plus clips B and C]

**Show:** the Solana Action preview at `/blink` with the sample wallet: the result card and its "Record on Solana" button; then clip B (the real signature from the blink) and clip C (@vdaledger_bot answering in Telegram).

**Say:** "Or skip the website. Open it as a Solana Action: your tax, right in the post. One more tap records it on Solana, signed in your own wallet. Or just send your wallet to our Telegram bot. Same answer, wherever you are."

## 10. Close [2:22–2:32]

**Show:** the closing card (logo, live link, @vdaledger_bot). GitHub's diagram viewer doesn't render in the recorder, so the card stands in for the README diagram.

**Say:** "Coingecko prices behind every rupee. Solana to check it, and prove it. This is VDA Ledger: your Solana trades, ready for advance tax and for your return."
