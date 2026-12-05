# VDA Ledger: demo script (about 2 minutes)

The video is recorded automatically from the live site by a Playwright script (scene by scene, with the waits cut out), then a voiceover and two hand-recorded clips are added. Each scene lists what's on screen, then what to say. Timings are from the first cut (2:12) and will shift when it's re-recorded (scene 2 now runs a few seconds longer; with the guide voice, the recorder stretches each scene to its line). The limit is 3 minutes.

The sample wallet still trades, so its figures move a little every day. The script uses rounded numbers ("over five and a half lakh") so the voice never contradicts the screen.

**Before re-recording**
- Deploy the latest code first: the recorder reads the live site.
- The answer is on screen within the first 20 seconds.
- The hand-recorded clip shows one real chain of events: Phantom signs the report, "Record on Solana" sends the memo, and `/verify` turns green on that same file.
- The Telegram clip is on a phone.
- Name the Coingecko endpoint that drives it (the onchain wallet-trades endpoint) once, out loud or on screen.
- Keep the advance-tax line (next instalment date) in view under the answer in scene 2, and consider a beat on "If you sold everything you hold today" (live Coingecko prices for the wallet's Solana balances) before scene 3.
- Scene 5 packs a download, a Phantom signature and a memo into 12 s: give it about 20 s. If the cut runs long, scene 7 can show fewer channels.

## 1. The problem [0:00–0:14]

**Show:** the start page.

**Say:** "If you trade crypto in India, every swap is a taxable sale. Thirty percent on every gain, and your losses don't count. You may even owe it during the year, as advance tax. Your exchange gives you a tax statement. But if you trade on Solana? Nobody does. So I built one."

## 2. One answer [0:14–0:33]

**Show:** click "Try a busy memecoin trader"; the answer appears.

**Say:** "We pull every swap from Coingecko's onchain wallet-trades data: over thirteen hundred this year, each priced at the moment it happened, converted to rupees, and checked against Solana when the feed looks wrong. The answer? Over five and a half lakh. The catch: overall, this trader lost about thirty-three lakh. Every gain is taxed on its own."

## 3. The unknowns [0:33–0:52]

**Show:** the box for tokens that came in without a visible purchase, then a typed-in purchase price.

**Say:** "Now, a lot of these tokens came in from outside, so there's no swap showing what they cost. The harshest reading treats them as zero cost. That's over ten lakh. Instead, we price each one at the market on the day it arrived. Know what you actually paid? Just type it in. Everything updates."

## 4. Zoom in [0:52–1:10]

**Show:** expand a token, then a sale, then its purchase lots; hover a Solscan link.

**Say:** "Want to see where that number comes from? Open any token. You'll see every sale, and the purchases it used, oldest first. And every sale links to its transaction on Solana."

## 5. File it [1:10–1:22]

**Show:** the Schedule VDA download, then (hand-recorded clip) Phantom signing the report and "Record on Solana".

**Say:** "Then, the part you actually need. Schedule VDA, laid out exactly like the ITR form, plus a detailed file for your CA. Sign it with your wallet, and put its fingerprint on Solana."

## 6. Verify [1:22–1:36]

**Show:** `/verify`, "Try a sample proof": the result says Verified, with the mainnet record.

**Say:** "Your CA opens the verify page, and sees it straight away. Your wallet signed this exact file, and it was recorded on Solana, on this date."

## 7. Take it where you trade [1:36–2:03]

**Show:** the signed share card, then the Solana Action preview at `/blink`, then (hand-recorded clip) @vdaledger_bot answering in Telegram.

**Say:** "And it goes where traders already hang out. Share your number on X, as a signed card, so nobody can fake one. Or skip the website. Open it as a Solana Action, or just send your wallet to our Telegram bot. Same answer, wherever you are."

## 8. Close [2:03–2:12]

**Show:** the closing card (logo, live link, @vdaledger_bot). GitHub's diagram viewer doesn't render in the recorder, so the card stands in for the README diagram.

**Say:** "Coingecko prices behind every rupee. Solana to check it, and prove it. This is VDA Ledger: your Solana trades, ready for advance tax and for your return."
