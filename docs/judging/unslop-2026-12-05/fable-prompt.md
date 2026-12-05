You are running an unslop design audit only. Do not edit, write, or delete any files. Do not run shell commands that change anything. Use only the Read/Glob/Grep tools to inspect what I point you to, then write the full audit in your final message.

# Product
VDA Ledger is a Next.js app (live at https://vda-ledger.vercel.app) that tells Indian crypto users how much tax they owe on Solana swaps, priced in rupees, and produces a Schedule VDA file plus an optional signed proof. It is a Superteam Earn / Long Tail hackathon entry. A prior Fable Design score was 7.8, the lowest category. The existing brand is: a rupee mark, warm-leaning neutrals in the share/OG card, and one orange accent. We expect **light slop / polish mode**: keep that brand (do not invent a new palette, type, layout or visual). Bigger ideas go in the report as suggestions, not as required changes.

# Unslop skill (CC BY 4.0, Damir Sokolovsky / @heydamir)
Read and follow, in this order:
- /Users/sreerama/IDEAS/vda-ledger/docs/judging/unslop-2026-12-05/unslop-SKILL.md
- /Users/sreerama/IDEAS/vda-ledger/docs/judging/unslop-2026-12-05/unslop-signs.md
- /Users/sreerama/IDEAS/vda-ledger/docs/judging/unslop-2026-12-05/unslop-tokens.md

Do steps 1–4 of the skill only (look, audit, decide how much to change, write the five-line Direction). Stop before any edits. This is the "show the audit and the direction and wait" moment.

# Screenshots (real, 1440 light/dark and 390 mobile, captured 5 Dec 2026 IST from the live site)
Look at all of these. They are under /Users/sreerama/IDEAS/vda-ledger/docs/judging/unslop-2026-12-05/shots/

Light 1440:
- home-1440-light.png (home / input)
- result-answer-1440-light.png (busy sample wallet H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC, FY 2026-27, "Try a busy memecoin trader")
- result-sold-today-1440-light.png ("If you sold everything you hold today")
- result-unusual-price-1440-light.png (sale row with the "unusual price" badge, plus "checked on-chain")
- verify-empty-1440-light.png
- verify-sample-1440-light.png (/verify after "Try a sample proof")
- blink-1440-light.png
- blink-sample-1440-light.png (blink after using the sample wallet)
- share-page-1440-light.png

Dark 1440 (prefers-color-scheme: dark; there is no in-app toggle; Theme mode is system):
- home-1440-dark.png
- result-answer-1440-dark.png
- result-sold-today-1440-dark.png
- verify-sample-1440-dark.png
- blink-1440-dark.png

Mobile 390:
- home-390-light.png
- home-390-dark.png
- result-answer-390-light.png
- result-sold-today-390-light.png
- verify-sample-390-light.png
- blink-390-light.png

Share / OG images:
- og-card-square.png (default unsigned question card, also the site OG image)
- og-card-wide.png
- og-card-signed-square.png (signed result for the busy wallet)
- og-card-signed-wide.png

# Source to read
UI lives in /Users/sreerama/IDEAS/vda-ledger/src/ (not a root app/ folder). There is no tailwind.config; Tailwind 4 + @astryxdesign/theme-neutral. Token excerpt: /Users/sreerama/IDEAS/vda-ledger/docs/judging/unslop-2026-12-05/astryx-tokens-excerpt.txt

Read:
- src/app/page.tsx, layout.tsx, globals.css, providers.tsx
- src/app/verify/page.tsx, blink/page.tsx, share/page.tsx, stats/page.tsx
- src/app/api/actions/tax/card/route.tsx (OG / blink / share card)
- src/components/AppFrame.tsx, ReportApp.tsx, Results.tsx, VerifyForm.tsx, BlinkPreview.tsx, SharedResult.tsx, StatsView.tsx, OpenInWallet.tsx, Waiting.tsx, Disclosure.tsx
- src/lib/format.ts, share-text.ts, credit.ts, samples.ts
- src/lib/answer.ts if it defines result badges

# What to return in your final message (markdown)

## 1. Signs found
Every unslop sign you actually find, one line each, with file:line or a precise screen location (screenshot filename + what/where). Pair the sign with its fix from signs.md / tokens.md. If you are not sure, say so. Do not invent signs that are not on the screen or in the source.

## 2. Slop level
Heavy, light, or no slop, per skill step 3, with a short justification. We expect light (polish mode). If you disagree, say why.

## 3. Direction (five lines exactly, derived from this product, not trends)
Product. Character. World. Moments. Signature.
Character words must be concrete (not clean/modern/sleek/minimal/premium). Because the product already has a real brand (₹ mark, orange accent, warm card palette), build the direction around that, do not replace it.

## 4. Proposed fix list
Ranked by judge-visible Design impact vs risk. Each item:
- id
- real OR taste (real = a clear sign from signs.md; taste = optional polish)
- where (file:line and/or screen)
- exact values (tokens: colors, spacing, type, radius, format)
- expected effect on a Design score that is currently 7.8 (a small number or range, e.g. +0.1)
- demo-video risk: whether this would change what the existing product demo video shows (home input, busy-wallet result and the ₹ figure, "If you sold everything", verify-a-sample-proof, blink card). Flag any item that would force a re-record.

Also include a short "expected Design gain if only real items are applied" total, and a note on residual risk (over-styling, breaking Astryx components, contrast).

Do not recommend a restyle of the whole product. Do not add decorative visuals just to have a "moment" if the tax figure and the share card already carry it. Suggestions for a missing moment may appear, marked as suggestions, not required fixes.

Credit: unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.
