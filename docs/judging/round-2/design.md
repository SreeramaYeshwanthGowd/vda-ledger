## Design and demo judge (Claude Fable 5.2)

Score: 8/10 (round 1: 7.5)

The buildable half of this criterion is now at about 9. The score stays capped because there is still no video, the live site is the old build, and the README screenshots show the old screen. I read the source only; I did not run the app or the tests, so the phone layout is checked in code, not in a browser.

### 1. Round-1 issues

| # | Issue | Verdict | Evidence |
|---|---|---|---|
| 1 | No final video | **Not fixed** (user-only) | `README.md:278` still links only "a rough script"; `docs/demo-script.md:8` still says deploy first |
| 2 | Number spoken late, ten scenes, no spoken call to action | **Fixed in the script** | First line has both figures (`demo-script.md:18`), Coingecko is named at 0:17 (`:24`), the close speaks the URL (`:54`), seven scenes, pinned by `docs.golden.test.ts:66` |
| 2b | Overpacked, three hand clips | **Partly** | Scene 6 still covers the share card, blink, record, X and Telegram plus two clips in 20 s (`demo-script.md:44-48`) |
| 3 | Liquidity flag reads as reassurance | **Fixed** | `holdings.ts:95-98` gives the share of the market; `clarity.golden.test.ts:67` |
| 3b | "₹0 certain" badge; strict line gives no guidance | **Fixed**, wording weak (see N5) | `answer.ts:13-21`, `:24-25`; `Results.tsx:435-448` |
| 4 | Apply gives no feedback near the button | **Fixed**, with one flaw (see N2) | `Results.tsx:644-650` in its own `aria-live`; set at `:601`, `:681`, `:691` |
| 5a | 13-line paragraph before the first input | **Fixed** | Two lines plus "Why?" (`Results.tsx:555-577`). The 390 px check lives in a script outside the repo, so I could not confirm it |
| 5b | No cost on the phone drill-down | **Fixed** | `Results.tsx:964-968`, `:975-979` |
| 5c | /verify raw memo and SHA-256 | **Fixed** | Under "Technical details" (`VerifyForm.tsx:288-300`) |
| 5d | /blink jargon | **Not fixed** | "Solana Action API" (`blink/page.tsx:29`); "fingerprint (SHA-256)" (`BlinkPreview.tsx:145`) |
| 5e | /stats all zeros | **Not fixed**, lower impact | Yellow card, four "0" tiles and two "None yet." (`StatsView.tsx:68-79`, `:122-125`, `:147-150`). The script no longer sends viewers there |

### 2. New issues, ranked

**N1. The README's hero screenshot contradicts the build.** `docs/screenshots/2-answer.jpg` shows ₹5,72,342, "Data provided by Coingecko" (the line R1-5 replaced) and the strict line without guidance. The alt text at `README.md:19` repeats the old figures, while `README.md:90` says ₹5,70,449. A judge who skims the README sees two answers for one wallet. I opened only this screenshot; the other three predate the round-1 fixes and need the same check.
- Test: every ₹ figure in the alt text at `README.md:19` → also appears in the "On real data" bullet. Today ₹5,72,342 → fails.

**N2. "Tax changed" goes stale and blames the wrong action.** `Results.tsx:647` renders `taxChangeText(changed.fromInr, t.totalTaxInr)` with the live total, and nothing clears `changed`. If you apply ₹9,000 for JUP and then press "Count them at ₹0 cost" (`:584`), the JUP row shows the toggle's effect as if the typed price caused it.
- Test: casual sample, apply JUP ₹9,000, then toggle to ₹0 cost → the JUP row still reads "Tax changed ₹205 → ₹818" or shows nothing; never "₹205 → <the ₹0-cost total>".

**N3. The answer card now carries three competing totals.** On the busy sample the headline (₹5,70,449) is followed by three badges, the strict line (₹10,98,795) and the new per-sale line (about ₹5.17 lakh, with "nets lots within one sale" jargon) at `Results.tsx:448-449`, then four tiles. This is the frame the video opens on. Round 1's strength was "the answer is a plain sentence".
- Test: busy fixture, answer card collapsed → at most one alternative figure is visible; the per-sale reading sits inside a `<details>` labelled "Other readings".

**N4. Apply with nothing typed is silent.** `applyTyped` (`Results.tsx:371-374`) only blurs the input, so an empty or unchanged box gives no message.
- Test: press Apply for JUP with an empty box → the live region says "Type what you paid first".

**N5. The strict-line advice is circular.** "File with the estimate unless you can't show what you paid" (`answer.ts:25`) is shown only to people whose purchase isn't visible. This was my round-1 wording and it reads badly in place.
- Test: `strictLine(7301)` → ends "Most people file with the estimate. Have the receipt? Type what you paid below."

**N6. The script's words lag the engine.** Scene 3 says "we price each one at the market on the day it arrived" (`demo-script.md:30`). The UI now says "when it arrived, or at the lowest price since your first activity" (`Results.tsx:570`).
- Test: scene 3's Say line → contains "when it arrived", not "on the day it arrived".

**N7. Clip time is optimistic.** The script allows about 18 s for three hand clips (`demo-script.md:3`), but clip B alone includes approve, a confirmation wait, "Recorded" and a click through to /verify (`:11`). It is 106 s of speech in a 121 s cut, with no pause after the opening number.
- Test: timeline → clips at most 30 s, total at most 2:40, at least 1 s of silence after the first sentence.

### 3. What reaches 10

**BUILDABLE**
1. Re-take all four screenshots from this build and fix the alt text at `README.md:19` (N1). Add a phone screenshot and a /verify "Verified" screenshot.
2. Clear or freeze the "Tax changed" text when anything else changes the total, and answer an empty Apply (N2, N4).
3. Fold the per-sale line under a disclosure and reword the strict line (N3, N5).
4. Split scene 6: the blink and record on Solana stay; X and Telegram become one closing montage line. Fix the scene 3 wording (N6, N7).
5. On /blink, move the developer line and "(SHA-256)" under "Technical details". On /stats, hide the tiles and empty lists when counting is off.
6. Commit the 390 px and "Tax changed" checks as a repo test (R1-15), so the phone claims can be verified.

**USER-ONLY**
1. Deploy this build, then record the video from the seven-scene script with the number spoken in the first 10 seconds. Put the link in the README and the submission. This is worth about +1 on its own.
2. Make clip B a real signed mainnet record from the blink, and make it the /verify sample.
3. Get one unassisted phone tester, with one quoted line or a 5-second clip in the video.
4. Add a screenshot of the blink in a real client (Dialect or Phantom), not only the /blink preview.
5. Check the deployed cold press on camera: if "Still reading" appears in the take, re-shoot or pre-warm.

With the buildable list alone this reaches about 8.5. A first-place 9.5 or more needs the video and the deploy.
