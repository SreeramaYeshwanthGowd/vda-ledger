## Solana integration judge (Claude Fable 5.2)

Score: 7/10. A likely first-place entry scores 8.5–9 on this criterion by putting a signed transaction inside the Blink or showing real on-chain usage; this entry is broader than most but its on-chain footprint is one demo memo.

I could not fetch response headers at runtime (curl was denied), so header findings are from code only. My one blink run returned a figure, so I did not see the "still reading" card.

### Top issues that cost points

1. **The Blink signs nothing.** Both buttons are `type: "post"` (`src/app/api/actions/tax/route.ts:36-37`), and the README says "Nothing is signed and it needs no SOL" (`README.md:57`). The only on-chain write, the memo, lives on the website (`src/components/ReportApp.tsx:276-283`). The Action is a read-only widget in the format built for transactions.

2. **No evidence the Blink renders in a real client.** The README admits it is not in Dialect's registry, so it shows as a plain link on X (`README.md:61`). The screenshot is of the app's own preview (`README.md:59`), which is a home-made client (`src/components/BlinkPreview.tsx:17-18`). There is no blink-inspector link or wallet screenshot anywhere in the repo or `submission.md`.

3. **"Check again" depends on one server instance.** In-progress runs sit in a module-level `Map` (`route.ts:15`), and the README confirms caches are per instance (`README.md:103`). On Vercel a second press can land elsewhere, restart cold and show "still reading" again. This is the known 15 s problem (`src/lib/blink.ts:13`) without a real fix.

4. **The proof is thin and partly trusts the server.**
   - It is a single SHA-256 in a memo (`src/lib/anchor.ts:7-9`), not a Merkle tree; `src/lib/tree.ts` is the UI breakdown table.
   - `/verify` checks the signature in the browser (`src/lib/proof.ts:57-62`) but reads the memo through the app's own proxy (`src/components/VerifyForm.tsx:85`). The code comment says "without trusting us" (`proof.ts:8`).
   - The memo's `fy` is parsed but never compared with the signed message (`anchor.ts:33-40`).
   - It proves who signed which file and when, not that the numbers are right.
   - The only mainnet record is the demo wallet's (`README.md:66`).

5. **Smaller spec and robustness gaps.**
   - `actions.json` has one rule and no `/api/actions/**` rule (`src/app/actions.json/route.ts:5`).
   - The card signature falls back to the Coingecko key, then to the literal `"dev"` (`src/lib/actions.ts:43`), so a keyless self-hosted run has forgeable cards.
   - Connect takes `accounts[0]` only (`src/lib/wallet.ts:75`).
   - Wallets without `signMessage` are hidden (`wallet.ts:32`).
   - Helius repair is silently off without a key (`src/lib/onchain.ts:56-58`).
   - Telegram adds reach, not Solana depth.

### What would move it to 9-10

1. **Chain a memo transaction onto the result card.** Add a "Record this report on Solana" button that returns the memo transaction, then a completed card linking to `/verify`. The server already has the report and `buildMemoTx` (`wallet.ts:99-110`). This turns the Blink from decorative to the best in track. [buildable: medium]
2. **Submit to Dialect's registry and show it in a real client.** Add a screenshot or GIF in Phantom or Backpack and a one-click inspector link in the README. [user-only: registry and capture] plus [buildable: cheap]
3. **Move in-progress runs and the report cache to a shared store.** The README diagram already names Redis (`README.md:189`). Then "Check again" always finishes. [buildable: medium]
4. **Make `/verify` trust-minimised.** Read the memo from a public RPC in the browser (or let the reviewer pick one), show the raw memo text, and check the memo's `fy`. [buildable: cheap]
5. **Add the `/api/actions/**` rule and require `CARD_SECRET` in production.** [buildable: cheap]
6. **Get 5–10 real proofs from real Indian traders onto `/stats`.** [user-only: real users, mainnet proof]
7. **Show Phantom signing and the Solscan memo in the re-recorded video.** [user-only: video]

### What is already strong

- **Spec shape is right.** In code, CORS, `X-Action-Version: 2.4` and the mainnet `X-Blockchain-Ids` go on every Action response, including errors and OPTIONS (`actions.ts:9-20`). Errors are `{message}`; responses use `links.next` inline chaining (`route.ts:64-67`) and a proper `external-link` (`open/route.ts:14`). Locally, `/actions.json` and the GET returned valid JSON with two year buttons.
- **The preview works.** On `/blink`, the sample wallet returned "You owe about ₹5,72,339 for FY 2026-27" with the loss explanation and Coingecko credit.
- **The proof verifies end to end.** "Try a sample proof" returned "Verified": signed by the wallet, exact file, "Recorded on Solana on 3 Dec 2026, 5:43 pm", with a Solscan link. Multi-wallet proofs require every named wallet to sign (`proof.ts:77-83`), and the memo signer must be a report wallet (`anchor.ts:38`).
- **Wallet handling is real Wallet Standard**, with no adapter kit: `signMessage`, `signAndSendTransaction` on `solana:mainnet` (`wallet.ts:94`), and Phantom/Solflare deep links (`src/components/OpenInWallet.tsx:12-13`).
- **Chain data does real work.** Broken swaps are rebuilt from balance changes via Helius (`onchain.ts:33-49`), and live balances cover both token programs (`src/lib/solana-rpc.ts:16-33`).
- **Evidence is linked.** Solscan links sit on every sale and in the CSV (`src/components/Results.tsx:745`, `src/lib/tax.ts:590`).
- **The docs are honest** about the registry and the no-signature Blink.