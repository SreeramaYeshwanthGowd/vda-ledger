# VDA Ledger: 3-minute demo script

Record at 1280×800 with the busy-trader sample wallet. Each scene lists what to show, then what to say. Rough timings in brackets.

Before recording, send the busy-trader address to @vdaledger_bot once and run the sample on the site once. The first run of a busy wallet takes about 30 seconds; after that the data is cached and both answer in a few seconds.

## 1. The problem [0:00–0:25]

**Show:** the start page.

**Say:** "In India, every crypto swap is a taxable sale: 30% on every gain, and losses don't count. Exchanges hand you a tax statement. Nobody does that for Solana. If you trade on Jupiter or Pump, you're on your own with hundreds of swaps and an ITR form. VDA Ledger fixes that in under a minute."

## 2. One answer [0:25–0:55]

**Show:** click "Try a busy memecoin trader".

**Say:** "Paste any wallet, or connect Phantom. We read every swap from Coingecko's onchain wallet data, 1,308 this year here, value each at its execution price and convert it to rupees. Where the feed got a route wrong, we re-read that transaction straight from Solana. Level one is the answer: about ₹5.6 lakh. And it's honest about how sure it is."

**Show:** point at the badges: certain, estimated, and counted as free.

## 3. Handling the unknowns [0:55–1:25]

**Show:** the "Purchase prices estimated" banner, then press "Count them as free instead".

**Say:** "A lot of this wallet's SOL and tokens came in from outside, so no swap shows what they cost. Counting them as free is the strictest reading: ₹10.3 lakh. Instead, every transfer in becomes a purchase priced on the day it arrived, and anything with no record uses the lowest price before the sale, so we never understate your tax. Know your real price? Type it in and everything recalculates."

## 4. Zoom in [1:25–1:50]

**Show:** scroll to level two, then open a token, then a sale.

**Say:** "Level two is where the number comes from. Each token rolls up its sales, each sale rolls up the purchase lots it used, first in, first out, and every sale links to its Solana transaction. We checked 50 random swaps against the chain: every token amount matches exactly."

## 5. File it and prove it [1:50–2:25]

**Show:** level three; click "Download for ITR" and open the CSV.

**Say:** "Level three is the deliverable: Schedule VDA exactly as the ITR form lays it out, plus a detailed version for your CA."

**Show:** connect Phantom, then "Sign" and "Record on Solana", then the /verify page. "Record on Solana" needs a little SOL in the wallet; if it isn't there yet, record the rest and add this clip later.

**Say:** "And because a wallet address doesn't say who owns it, you sign the report with your wallet, and record its fingerprint on Solana in a memo transaction. Your CA drops the proof and CSV on the verify page and sees: signed by this wallet, this exact file, recorded on this date."

## 6. Take it where you trade [2:25–2:50]

**Show:** back at level one, click "Share on X"; the post opens with the result card in its preview.

**Say:** "It goes where traders already are. One click shares your number as a card on X, signed by our server, so nobody can post a fake one."

**Show:** Telegram (desktop app, or phone mirrored): paste the wallet into @vdaledger_bot, and the card and breakdown come back.

**Say:** "On Telegram, where Indian memecoin traders actually trade, paste a wallet into the bot and the same answer comes back, with a link to the full report. And on a phone, 'Open in Phantom' runs it inside your wallet."

## 7. Close [2:50–3:00]

**Show:** the closing card (logo, live link, @vdaledger_bot). GitHub's diagram viewer doesn't render in the recorder, so the card stands in for the README diagram.

**Say:** "Coingecko data drives every number. Solana checks it and proves it. On the web, X, Telegram and in your wallet, ready for the 15 December advance-tax deadline. VDA Ledger."
