# VDA Ledger: demo script (7 scenes, under 3 minutes)

**How it's made.** `record.mjs` (in the demo folder) records the browser scenes from the live site, https://vda-ledger.vercel.app, one scene at a time, and cuts the server waits out of the final mp4. Then a few things are added by hand: a real voiceover (play `voice.mjs`'s guide track once for pacing, then replace it with your own take), an 8–10 s Phantom clip, a 2 s look at the Solscan record, and a 5–8 s Telegram clip. Each scene below lists what's on screen, the exact line to say, and the captions.

**Why the spoken numbers are rounded.** The busy sample wallet still trades, so its figures move a little each day. The voice uses rounded words ("over five and a half lakh") so a one-swap change can never make it disagree with the screen. Captions show only the headline figure, and only after you've checked it that morning.

**Figures read on the live site** (5 Dec 2026, about 12:07–12:14 PM IST, busy sample, FY 2026-27):

| On screen | Exact | Say it as |
|---|---|---|
| You owe about | ₹5,70,449 | "over five and a half lakh" |
| Swaps this year | 1,342 | "over thirteen hundred" |
| Overall loss | ₹33,70,411 | "over thirty-three lakh" |
| Tax if untraced tokens count at ₹0 cost (the whole tax on the strictest reading; the untraced tokens' own share is ₹4,112) | ₹11,07,009 | "over ten lakh" |
| Taxable gains | ₹18,28,363 | (not spoken) |

Mainnet sample record: [3ZeEhpwo…dtbL53F on Solscan](https://solscan.io/tx/3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F), confirmed 3 Dec 2026, 5:43:15 PM IST, signed by `jtnssjAfm5HjzARL5LgEPE1oMZeJ9zABq1Hk7svhEmB`. On `/verify`, "Try a sample proof" and "Try a sample record" both check this transaction, and "See the record on Solscan" opens it.

## Recording checklist

**Before you roll**
- [ ] Deploy, then confirm the live site is this build (main at `10a119f` or later). The recorder reads the live site; steps that are missing from an older deployment are silently skipped.
- [ ] Update the guide voice first. Paste the seven new **Say:** lines below into `LINES` in `voice.mjs` (keys `answer`, `how`, `unknowns`, `zoom-in`, `file-verify`, `everywhere`, `close`; spell the URL and acronyms the way the file already does, e.g. "V D A ledger dot vercel dot app", "T D S", "C A"), then run `node voice.mjs`. Otherwise the guide track speaks the old script, including "on the day it arrived", and `record.mjs` sizes each scene from the old `voice/durations.json`.
- [ ] Warm the busy wallet. `record.mjs` does this itself (`warmUp()` POSTs the busy wallet to `/api/actions/tax?fy=2026-27` and prefetches the share card). If you record anything by hand, open the busy sample once and wait for "You owe about" before you start.
- [ ] Re-read the figures above on the morning you record. If the headline is no longer "over five and a half lakh", the loss is no longer "over thirty-three lakh", or the ₹0-cost tax is no longer "over ten lakh", change the words before recording. Never put a figure in a caption that you haven't seen on screen that day.
- [ ] Find one sale with the "unusual price" badge before you roll (the report's note says 63 swaps were flagged by Coingecko) and note its token, for scene 4.
- [ ] If "Still reading" or a spinner shows up in any take, stop, warm again, and redo the take. It must not appear in the video.
- [ ] Don't show `/stats` or fixture mode anywhere.

**What `record.mjs` records** (`node record.mjs`; for a local build, point it at the local URL and write to another out folder)
1. answer: start page, "Try a busy memecoin trader", "You owe about", points at the overall loss line
2. how: the certain and estimated badges, the "Advance tax already paid" box
3. unknowns: opens the estimates box, "Count them at ₹0 cost", back to "Use market estimates", "Total paid" / "Per token"
4. zoom-in: "Where the number comes from", opens a token, then a sale, points at "checked on-chain" and the Solscan swap link
5. file-verify: "Your Schedule VDA", "Download for ITR", "Prove the wallet is yours", then `/verify` and "Try a sample proof" until "Verified"
6. everywhere: the signed share card (held about 3 s), then `/blink`, "Use a sample wallet", the year, "You owe about", points at "Record on Solana" (doesn't click it: there's no wallet in Playwright)
7. close: closing card (logo, vda-ledger.vercel.app, @vdaledger_bot, GitHub, "Powered by Coingecko API · Proofs on Solana")

**Shots this script needs that `record.mjs` doesn't take yet** (add them to the recorder, or record each beat by hand from the warm busy sample)
- [ ] Scene 2: point at the header line "1,342 swaps up to 5 Dec 2026", then at the "Powered by Coingecko API" link beside the answer, about 3 s each. The recorder's advance-tax beat is no longer used; cut it in the edit.
- [ ] Scene 3: after the estimates box opens, point at the three "Estimated from market prices" rows and hold about 4 s (the recorder holds 2.5 s there now). Don't click "Why?"; its sentence goes in the caption only.
- [ ] Scene 4: open the sale you noted with the "unusual price" badge and hold about 4 s on the badge.

**What you record by hand**
- [ ] The voiceover: the **Say:** lines below, one take per scene is fine.
- [ ] Clip A, Phantom, 8–10 s (scene 5): on the website, under "Prove the wallet is yours", Phantom signs the report, approve "Record on Solana", the proof card says "Recorded on Solana". Trim the waits between pop-ups.
- [ ] Solscan look, 2 s (scene 5): on `/verify` after "Verified", click "See the record on Solscan" and capture the transaction page.
- [ ] Clip B, Telegram, 5–8 s (scene 7): on a phone, paste a wallet into @vdaledger_bot and the answer comes back. Use a wallet you've warmed, so the reply comes quickly.
- [ ] Optional clip C, Blink signing, 5–8 s (scene 6): on `/blink` with Phantom connected, "Record on Solana", approve the one memo, "Recorded on Solana", then "Check it on the verify page" and end on `/verify?tx=…`. It replaces the end of the recorded blink scene; it does not add time. This is a real transaction (about 0.000005 SOL). Skip it if the runtime is tight.

**In the edit**
- [ ] Move the share-card shot out of the recorder's "everywhere" scene: scene 6 is only the Blink, and the share card goes in scene 7, after the Telegram clip. The recorder holds it about 3 s: freeze the last frame to 6 s.
- [ ] Splice clip A and the Solscan look into scene 5, and clip B into scene 7 (and C into scene 6 if you made it). Hand footage totals about 18 s (clip C replaces recorded footage).
- [ ] Time the scene 1 captions as noted there: 30%, no set-off and TDS all on screen inside the first 10 s.
- [ ] Leave about one second of silence after the first sentence of scene 1.
- [ ] Check the total: 2:30–2:50, and under 3:00 whatever happens. If it runs long, drop the last sentence of a scene, not the first.
- [ ] Upload as unlisted (YouTube, Loom or X).

---

## 1. The answer first [0:00–0:24]

**Show:** https://vda-ledger.vercel.app start page. Click "Try a busy memecoin trader" in the first two seconds. "You owe about ₹5,70,449" is on screen by about 0:05 (the cache is warm). Then the pointer rests on the "Overall these swaps lost…" line. Keep the answer on screen for the whole scene.

**Say:** "This Solana trader lost over thirty-three lakh rupees this year, and still owes over five and a half lakh in tax. In India, every swap is a sale: thirty percent on each gain, and losses don't set off. Exchanges hold back one percent as tax, called TDS, and hand you a tax statement. Swap on Solana, and you get neither. So I built that missing statement."

**Timing:** stay silent for about one second after "…five and a half lakh in tax." so the number lands. Put the pause in the edit, not in the line.

**Captions** (timed so all three tax rules are up inside 10 s, while the voice gives the loss and the number):
- 0:01–0:05: 30% on every gain · losses don't set off
- 0:05–0:10: Exchanges hold back 1% TDS and give a tax statement · Solana swaps: neither
- 0:10–0:24: You owe about ₹5,70,449 (check the figure that morning)

## 2. Where the number comes from [0:24–0:42]

**Show:** from the answer, the pointer rests on the header line "1,342 swaps up to 5 Dec 2026", then on the "Powered by Coingecko API" link beside the answer. Then the badges: the certain part and "from estimated purchase prices". No advance-tax box.

**Say:** "So where does this come from? Every swap is read from Coingecko's onchain wallet-trades data, over thirteen hundred this year. Each one is priced at the moment it happened, in rupees at that day's rate. If the feed looks off, it checks the swap on Solana itself."

**Captions:**
- Swaps from Coingecko onchain wallet trades · Powered by Coingecko API
- Priced at the moment of each swap, in ₹
- Odd-looking swap? Checked on Solana

## 3. Tokens with no purchase [0:42–1:06]

**Show:** open the box for tokens that came in without a purchase. Hold about four seconds on the three "Estimated from market prices" rows. Click "Count them at ₹0 cost", let the bigger figure show, then "Use market estimates". End on the "Total paid | Per token" switch.

**Say:** "A lot of these tokens came in from outside, so there's no swap showing what they cost. Count them at zero cost, and the tax goes over ten lakh. That's the harshest reading. So instead, where we could, each one is priced at the market when it arrived, again from Coingecko. Know what you really paid? Type the total, or the price per token. Everything updates."

**Captions:**
- "Where we could, each one is priced at the market when it arrived, or at the lowest price since your first activity"
- At ₹0 cost: over ₹10 lakh
- Know your price? Type it in

## 4. Open any token [1:06–1:26]

**Show:** "Where the number comes from". Open a token, then one of its sales, so its purchases show, oldest first. Point at the "checked on-chain" badge. Then open the sale you noted and hold about four seconds on its "unusual price" badge. End by pointing at a Solscan swap link.

**Say:** "Want to check it yourself? Open any token. You see every sale, and the purchases it used, oldest first. This badge means the swap was checked against Solana. Coingecko flags odd prices, and we mark them. And every sale links to its transaction on Solscan."

**Captions:**
- Every sale → the purchases it used (oldest first)
- Checked on-chain · unusual price (flagged by Coingecko)
- One click to the swap on Solscan

## 5. File it, prove it [1:26–1:56, with clip A and the Solscan look]

**Show:** "Your Schedule VDA" and the "Download for ITR" button, then "Prove the wallet is yours". Clip A (8–10 s: Phantom signs, approve "Record on Solana", proof card says "Recorded on Solana") plays under the second sentence. Then `/verify`, "Try a sample proof", green "Verified": the mainnet record from 3 Dec 2026, 5:43:15 PM IST, signed by `jtnssjAfm5HjzARL5LgEPE1oMZeJ9zABq1Hk7svhEmB`. Click "See the record on Solscan" and hold 2 s on the transaction ([Solscan](https://solscan.io/tx/3ZeEhpwocXKXRAnW1QWCXh4rLcXhrsJG7psa7UsKuHaKidmLjJeGE9UM7W7k9XQxvS6UaZEsbLqVuppv5dtbL53F)).

**Say:** "Then the part you actually file. Schedule VDA, laid out like the ITR form, and a detailed file for your accountant, your CA. Sign it with your wallet, and record a short code on Solana that matches only this file. Your CA opens the verify page and sees it straight away: this wallet signed this exact file, recorded on Solana on this date."

**Captions:**
- Schedule VDA, laid out like the ITR form + a file for your CA (chartered accountant)
- Signed in Phantom · a code that matches only this file, recorded on Solana
- Verified: real mainnet record, 3 Dec 2026 · on Solscan

## 6. As a Solana Action [1:56–2:12, optional clip C]

**Show:** `/blink`. "Use a sample wallet", pick the year, the card shows "You owe about…", then the pointer rests on "Record on Solana". If you made clip C, cut to it here: Phantom approves the one memo, "Recorded on Solana", ending on `/verify?tx=…`. No Telegram or share card in this scene.

**Say:** "The same check is also a Solana Action, a blink, and this page draws its card. Checking signs nothing. Pick the year, and your tax comes back right in the card."

**Captions:**
- The same check as a Solana Action (blink)
- Checking signs nothing
- Record on Solana: one memo, your wallet

## 7. On your phone, then try it [2:12–2:36, with clip B]

**Show:** clip B: @vdaledger_bot on a phone, a wallet pasted in, the answer comes back (about 7 s). Then the signed share card (the recorder's share URL, frozen to 6 s in the edit). Then the closing card: logo, vda-ledger.vercel.app, @vdaledger_bot, GitHub, "Powered by Coingecko API · Proofs on Solana". Hold the closing card at least 4 s after the last word.

**Say:** "Or just send your wallet to our Telegram bot. Same answer, on your phone. Want to share it? You get a signed card to post on X. Coingecko for the prices, Solana for the proof. Try it at vda-ledger.vercel.app. Paste your wallet address, there's nothing to sign, or use the sample one."

**Captions:**
- Telegram: @vdaledger_bot
- Signed share card
- vda-ledger.vercel.app · paste a wallet, nothing to sign · Powered by Coingecko API · Proofs on Solana

---

Estimated runtime: 2:36 (about 2:18 of recorded scenes and voice, plus about 18 s of hand footage: clip A 9 s, the Solscan look 2 s, clip B 7 s; optional clip C replaces recorded footage and adds nothing; about 370 spoken words).
