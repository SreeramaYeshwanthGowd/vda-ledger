## Solana integration judge (Claude Fable 5.2)

Score: 8.5/10 (round 1: 8)

The buildable half of my round-1 list is done and reads correctly at the source. The half that separates this from a first-place entry (about 9+) has not moved: nothing is deployed, no Blink-signed mainnet transaction exists, there is no registry listing and no clip. I read code only; I ran no tests and no browser.

### 1. Round-1 issues

1. **No mainnet evidence for the transacting Blink: not fixed (user-only).** The README still says the Action is unlisted (`README.md:67`), Clip B is still a to-do (`docs/demo-script.md:11`), and the live site runs the old main.

2. **Record flow dead-ends in a real client: mostly fixed.**
   - The record answer now carries a `post` callback in `links.next` (`record/route.ts:57-62`).
   - The callback reads the transaction back five times, 2 s apart, and checks success, memo year and signer (`recorded/route.ts:17-24`, `:67-69`).
   - It lists the record on `/stats` and names `/verify?tx=` (`recorded/route.ts:71`, `:79`).
   - "Check again" carries the signature in its href (`recorded/route.ts:64`).
   - Still open: both URLs are plain text in a `completed` card's description (`recorded/route.ts:77-83`), so they are not tappable in a wallet.

3. **Hash of a file the user never held: partly fixed.**
   - The card carries `asof` and `sha` (`blink.ts:155`, `:196`).
   - The report freezes at `asOf` (`report-data.ts:75`), and the website compares hashes and says so (`ReportApp.tsx:190-191`, `:516-518`).
   - Results with failed prices are never stored or recorded (`blink.ts:133`, `record/route.ts:51`).
   - The mismatch text is now honest (`anchor.ts:76-77`).
   - Still open: see new issues 1 to 3.

4. **Memo thin and partly decorative: not fixed.** The memo is unchanged (`anchor.ts:7-8`). Transaction-only mode still shows a green "Recorded on Solana" for any well-formed memo (`anchor.ts:70`, `VerifyForm.tsx:109`). There is no rebuild from chain, no Merkle root and no co-signature.

5. **Two edges: fixed.**
   - `/verify?tx=` re-reads a 404 for 20 s and never shows red for it (`tx-wait.ts:22-27`, `VerifyForm.tsx:84-101`).
   - The rate limit is 30 an hour per wallet and 300 per address (`ratelimit.ts:28-33`), on all three Blink routes.

### 2. New issues (ranked)

1. **The rebuild key (`asof`) lives only in a card shown once.**
   - It is not in the memo (`anchor.ts:8`), not in the `/stats` item (`recorded/route.ts:71`), and not on `/verify?tx=`.
   - The mismatch text points to "the full-report link that comes with the record" (`anchor.ts:77`), which nothing stores.
   - If the user closes the wallet, the recorded file cannot be rebuilt.
   - Test: `anchorMemo("2026-27", sha, "2026-12-05T05:33:00.000Z")` → memo ends `:asof=1796448780`; `checkRecord` on that transaction with no file → reason includes `/?wallet=…&fy=…&asof=…&sha=…`.

2. **Record can loop for a busy wallet once the stored result has expired.**
   - The stored result lasts 10 minutes (`blink.ts:80`); after that the record press rebuilds the frozen report.
   - The frozen result is never stored (`blink.ts:133`), and the in-flight run is dropped when it finishes (`blink.ts:38`).
   - A rebuild that takes longer than 15 s therefore starts again on every press; the cold build is 11 to 12 s locally (HANDOFF-8).
   - The error says "Press Check again first" (`record/route.ts:47`), but the complete card has no such button (`blink.ts:196`).
   - Test: `press(key, runs, store, build16s, 15_000, {asOf})` twice, the second after the build resolves → expect `kind:"result"` and `build` called once. Today it returns `working` with two calls.

3. **A silent hourly-price failure changes the hash.**
   - A failed `ohlcv/hour` call falls back to the day's close without counting as a failed price (`report-data.ts:233-238`).
   - The record link carries no `sha` (`blink.ts:196`), so a rebuilt record can sign a different file than the card's.
   - A website rebuild can likewise report "isn't the one" for an honest record.
   - Test: card `sha=A`; rebuild with `tokenUsdHourly` throwing → expect a 400 "prices couldn't be loaded" or a failed-price count above 0. Today the memo carries `sha=B`.

4. **Completed-card links are not tappable.** Return a `type:"action"` card with two `external-link` buttons ("Check the record", "Download that file") instead of prose.
   - Test: callback with a confirmed signature → `links.actions[0].type === "external-link"`, with an href that resolves to `/verify?tx=<sig>`.

5. **The callback trusts `asof` from the URL.** `recorded?fy=…&asof=<any valid time>` with a real signature returns "as worked out at <that time>" (`recorded/route.ts:38`, `:78`).
   - Test: memo recorded for 05:33 and `asof=04:00` → the card should not state 04:00 (solved by issue 1).

6. **A wallet's limit can be used up by anyone.** A caller who posts `{account: victim}` 30 times, with no signature, locks that wallet's Blink for an hour (`ratelimit.ts:31`, `tax/route.ts:58`).
   - Test: 31 presses for wallet V from IP A, then one from IP B → expect 200 for a stored result (count only builds, or key on wallet and address together).

7. **The memo parser is unanchored and other instructions are ignored (minor).** `parseAnchorMemo` (`anchor.ts:12`) accepts `xvda-ledger:v1:…junk`, and `recorded` and `/verify` accept a memo inside a multi-instruction transaction.
   - Test: `parseAnchorMemo("x"+memo+"y")` → `null`.

### 3. What reaches 10

**BUILDABLE**
- **Memo v2 with `asof`**, and `/verify?tx=` alone rebuilds the signer's report from chain and Coingecko data and answers "rebuilt: same file" or "differs". This fixes new issues 1 and 5 and round-1 issue 4, and makes the record something only Solana can do.
- **Store the frozen result** (keyed `wallet:fy@asof`), put `sha` on the record link, and refuse on mismatch (new issues 2 and 3).
- **Count hourly failures** as failed prices, or pin the hourly prices that were used.
- **Tappable links** on the final card (new issue 4).
- **Stricter parsing and limits:** an anchored memo parser, a single-instruction check, and a limit that counts builds rather than presses.
- **A second sample** on `/verify` ("Try a blink record"), ready to take the real signature.
- **A stretch:** a Merkle root over the Schedule VDA lines, so one sale can be proven against its swap signature.

**USER-ONLY**
- **Deploy this build** with Upstash, and time the cold press and a record made after 10 minutes.
- **Sign Record on Solana from the Blink** on mainnet, then put the signature in the README, on `/verify` and on `/stats`.
- **Submit to Dialect's registry**, with a screenshot or clip of the card in dial.to or Phantom and the callback card. This is the largest gap to first place.
- **Record Clip B** and the final video.
- **Five or more real wallets' records** on `/stats`.
