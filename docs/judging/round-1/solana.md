## Solana integration judge (Claude Fable 5.2)

Score: 8/10 (round 0 was 7). A likely first-place entry in this track sits around 9: a Blink that unfurls in a real client and real users' transactions on mainnet. This entry now has the code for that, but not the evidence.

Two browser runs on the local build, both worked. `/blink` with the sample wallet gave "You owe about ₹5,72,342" and a correct refusal on Record on Solana ("A sample or pasted address can't sign"). `/verify` → "A Solana transaction" → "Try a sample record" returned Verified with the raw memo and a Solscan link. I could not test signing (no wallet in a headless browser), and I ran no tests.

### Top issues that cost points

1. **The transacting Blink has no mainnet evidence.** The only on-chain record is the website-flow memo from a demo wallet (`README.md:71`, `public/sample/proof.json:5`). The Action is not in Dialect's registry (`README.md:66`), the live site still runs round-0 code, and there is no screenshot of a real Blink client. Clip B is still a to-do (`docs/demo-script.md:11`).

2. **In a real Blink client, the record flow dead-ends.** `record/route.ts:44-55` returns an inline `completed` card with no signature and no link. The Solscan and `/verify?tx=` links exist only in the home-made preview (`BlinkPreview.tsx:133-139`). Blink records are also never listed on `/stats`: only the website posts to `/api/stats/proof` (`ReportApp.tsx:286`; nothing equivalent at `BlinkPreview.tsx:60-62`).

3. **The Blink records a hash of a file the user never held.** The memo hashes the server's default CSV: Capital Gain head, estimated costs (`blink.ts:109`). The website download uses the user's income head and typed costs (`Results.tsx:761`). If the user types real costs (which the card itself urges), switches head, or makes one more swap in the running year, `/verify` answers "The memo names a different file" (`anchor.ts:71`). `README.md:61` ("the file you hand your CA is the one on chain") holds only for an untouched report.

4. **The memo is the thinnest possible program use, and partly decorative.** It is a self-attested SHA-256 with a timestamp: no Merkle tree, no program, no server co-signature. Ownership is already proven off-chain by `signMessage` (`proof.ts:57-63`). Tx-only mode shows a green "Recorded on Solana" for any well-formed memo (`anchor.ts:70`, `VerifyForm.tsx:89`). Nothing ties the hash to the wallet's actual swaps, so a CA still has to trust the CSV.

5. **Two unproven edges in the new flow (read from code, not reproduced).**
   - `/verify?tx=` checks once and shows a red "Not verified" on a 404 (`VerifyForm.tsx:80-82`, `api/solana/route.ts:26`), while the stats route retries five times (`stats/proof/route.ts:21`). A just-signed record can look failed.
   - The Blink is limited to 30 presses an hour per first `x-forwarded-for` hop (`ratelimit.ts:23`, `tax/route.ts:58`). If Blink clients proxy requests, all their users may share one bucket; I did not confirm how the proxy forwards.

### What would move it to 9-10

1. [user-only: deploy, mainnet proof] Deploy this build, sign Record on Solana from the Blink with a real wallet, and put that signature in the README and as a second sample on `/verify`.
2. [user-only: registry] Submit to Dialect's registry now, and add a screenshot or clip of the card in dial.to or Phantom. This is the single largest gap to first place.
3. [buildable: cheap] Replace the inline `completed` card with a `post` callback that receives the signature, returns a card linking `/verify?tx=<sig>`, and lists the record on `/stats`.
4. [buildable: cheap] Retry "not found yet" on `/verify?tx=` for about 10 s, showing "waiting for Solana to confirm".
5. [buildable: medium] Make the Blink record reproducible: keep the recorded CSV retrievable by its hash (or serve a server-built download for wallet, year and hash), so the recorded file can always be handed over.
6. [buildable: medium] Make the record self-verifying: `/verify?tx=` rebuilds the signer's report from chain and Coingecko data and compares hashes, or the memo carries a Merkle root over the Schedule VDA lines so a single sale can be proven against its swap signature. This would turn the memo from a timestamp into something only Solana can do.
7. [buildable: cheap] Key the Blink rate limit on `account` as well as IP.
8. [user-only: real users] Five or more real wallets' records on `/stats`.

### What is already strong

- **Spec-correct Action surface.** `actions.json` carries rules for `/tax` and `/api/actions/**` (`actions.json/route.ts:6-10`). CORS, `X-Action-Version` and the mainnet `X-Blockchain-Ids` are on every response, including errors and OPTIONS (`actions.ts:9-20`). Errors use the `{message}` shape, links are typed `post`, `external-link` and `transaction`, chaining is inline, and the icon is a 640×640 image (`card/route.tsx:16`).
- **Honest signing.** The server builds an unsigned, memo-only transaction with the user as fee payer (`memo-tx.ts:9-19`). The preview re-decodes it and refuses anything but one VDA Ledger memo paid by the connected wallet (`blink-client.ts:70-83`). Read-only steps say nothing is signed, and a result is never shown from an unfinished report (`blink.ts:104-115`).
- **Chain data does real work.** Helius balance deltas repair swaps whose feed legs are broken (`onchain.ts:33-49`, `report-data.ts:82-92`), and RPC balances feed the "if you sold today" panel (`solana-rpc.ts:25-36`).
- **Verification is real cryptography.** ed25519 is checked in the browser, every wallet in a multi-wallet proof must sign (`proof.ts:77-83`), and the memo is checked for signer, year and file hash in a fixed order (`anchor.ts:56-73`).
- **Wallet connection** uses the Wallet Standard directly, with no adapter bloat (`wallet.ts:31-41`), plus Solscan links throughout and Phantom/Solflare deep links.