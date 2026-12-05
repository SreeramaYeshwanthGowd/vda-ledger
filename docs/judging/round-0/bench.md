## Benchmark judge (Claude Fable 5.2)

Score: 7.5/10. A likely first-place entry among ~90 sits at 9: equally deep, but with a tight final video, some real users, and a Solana step that transacts. My placement estimate is top 10 very likely, top 5 plausible, top 3 only if the video and gaps 1–3 land.

**Benchmarks, and what made each stand out**
- **Sponsor's own brief:** idea #4 on the listing is a "crypto tax tool" that prices "each swap and LP move at its timestamp in the user's currency across chains" and gives a filing-ready report. So the idea is on-brief but not novel; expect several tax entries among the 86.
- **Awaken:** Coingecko published a case study on it ("Coingecko API powers every single price"), citing 25,000 users and long-tail Solana coverage. The sponsor likes tax and likes traction numbers.
- **Coingecko MCP Hackathon 2025:** the named winners were Ask Siri About Crypto (most innovative), Crypto Trading Simulator (most useful, for beginners) and GeckoPilot (community love). All three are instantly graspable; depth of engineering is not what the write-up praises.
- **Colosseum consumer winners:** Trepa and Melee Markets (Breakout), Capitola (Cypherpunk), Banger.lol (Renaissance). These are broad-audience, repeat-use products with a one-sentence hook.
- **Standout Blinks (SEND):** the rent-reclaim Blink reached about 50,000 wallets in 4 days and the Send It mint 12,000+ wallets. Each does one transaction in the feed and quotes usage numbers. I found no named Blinkathon winner list.
- **KoinX and Koinly:** KoinX already offers pasted Solana wallets, Schedule VDA, 194S TDS reconciliation and UPI checkout. Koinly links exchange → Phantom → Jupiter, but a comparison site reports Solana sync failures on large wallets.
- **No past Coingecko × Superteam track winners exist** to compare against; this appears to be the first.

### Top issues that cost points
1. **No final video.** It is 1 of 5 criteria and a hard requirement. `submission.md:20` still reads `[VIDEO LINK]`, and the existing cut shows older code. With 86+ entries, the video is how most judges will first meet this.
2. **Narrower than the sponsor's own tax prompt.** `README.md:100` excludes LP moves, staking, airdrops, tokens sent out, NFTs and exchange trades, and it is Solana-only. Awaken parses Meteora and Kamino natively. A judge holding idea #4 as the rubric will notice "LP move".
3. **Zero traction evidence.** The only mainnet proof is a demo wallet's (`README.md:66`), and `/stats` is thin. The listing says early feedback is "a plus", and the benchmark winners quote wallets and users.
4. **The Blink is the weakest Solana surface.** It is unverified, so on X it shows as a plain link (`README.md:61`). It signs nothing (`README.md:57`), and a cold press on a busy wallet can return "still reading" (`README.md:102`). Winning Blinks transact in the feed.
5. **Positioning against KoinX is absent.** A sponsor judge who knows the Indian market will ask "why not KoinX?", and neither README nor submission answers. The answer exists: no sign-up, execution-price per swap, a strict versus estimated split, chain-checked swaps, and a signed proof.

### What would move it to 9-10
1. Re-record the video on the current build. Open on "lost ₹33.6 lakh, still owes ₹5.72 lakh", which I saw at the top of the busy report and which is the entry's Siri-grade hook. [user-only: video]
2. Get 5–10 real Indian traders or one CA to run it. Quote one line of feedback in the README and let `/stats` show real counts. [user-only: real users]
3. Add three lines of "Why not KoinX/Koinly" to the README and submission. [buildable: cheap]
4. Submit the Action to Dialect's registry now, since approval takes time. [user-only]
5. Put the memo proof behind a Blink button so the Action transacts, and pre-warm the sample wallet. [buildable: medium]
6. Detect LP adds/removes and incoming airdrops and at least list them as "not counted, check these". Full treatment is [buildable: expensive]; flag-only is [buildable: medium].
7. Offer an advance-tax reminder through the Telegram bot (15 Dec, 15 Mar). This answers "would someone use it next week?", since 15 Dec is the deadline day. [buildable: medium]

### What is already strong
- **Coingecko use is top-decile.** It uses seven endpoints (`README.md:37-45`), including wallet trades and transfers, which few entries will touch. The feed's flaws are documented with numbers: a 50/50 token-amount match and 176 swaps rebuilt from chain (`README.md:82-83`). That is deeper than Awaken's own case study describes.
- **It worked end to end in my runs.** The busy sample answered in 6.4 s warm and the casual sample in 12.8 s cold on a phone screen, with no browser errors. The parts add up: ₹3,97,314 + ₹1,70,913 + ₹4,112 = ₹5,72,339.
- **Newcomer lens holds.** Sample buttons need no wallet, cess is explained inline, and the phone layout is readable. The advance-tax box naming 15 Dec 2026 gives a real next-week reason to use it.
- **Attribution is visible** beside every figure I saw, and the README has all required sections with 4 screenshots.
- **Signed proof plus `/verify`** is a genuine differentiator none of the tax incumbents offer.

**Not verified:** `.env.example` (my file tools skip dotfiles and shell listing was blocked), the Telegram bot, and the live site (not opened, as instructed). I used 3 browser runs; the first captured only the loading card because its wait phrase matched the page title.

Sources:
- [Long Tail listing](https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data)
- [Coingecko MCP hackathon winners](https://www.coingecko.com/learn/mcp-hackathon-winners-2025)
- [Coingecko Awaken case study](https://www.coingecko.com/learn/awaken-tax-case-study)
- [Colosseum Breakout winners](https://blog.colosseum.com/announcing-the-winners-of-the-solana-breakout-hackathon/)
- [Colosseum Cypherpunk winners](https://blog.colosseum.com/announcing-the-winners-of-the-solana-cypherpunk-hackathon/)
- [SEND case study](https://merkle.beehiiv.com/p/the-send-case-study)
- [KoinX vs Koinly](https://www.koinx.com/blog/koinx-vs-koinly)
- [Awaken vs Koinly](https://koinly.io/compare/awakentax-vs-koinly/)
- [Solana tax software compared](https://madeonsol.com/blog/best-crypto-tax-software-solana-koinly-coinledger-awaken)