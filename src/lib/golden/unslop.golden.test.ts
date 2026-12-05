import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { answerBadges } from "../answer";

// Golden fixtures for the unslop audit of 5 Dec 2026 (docs/judging/unslop-2026-12-05/audit.md, R1-R11). Exact token
// values and copy, written before the change. Where no pure function exists the assertion reads the .tsx source; the
// rendered result is checked by scripts/unslop-layout-check.mjs at 1440 and 390, light and dark.

const root = path.resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
/** Every opening tag `<Name …>` in a source file, attributes included (props may span lines). */
const tags = (src: string, name: string) => src.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];

const WALLET = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";

describe("golden R6: the signed square card's footer", () => {
  it("signed square: wallet · domain alone on the first row; credit left and 'Not tax advice' right on the second", async () => {
    const { cardFooterRows } = await import("../card-footer");
    expect(cardFooterRows({ wallet: WALLET, wide: false, result: true })).toEqual([
      { left: "Solana wallet H4os…VRRC · vda-ledger.vercel.app" },
      { left: "Powered by Coingecko API", right: "Not tax advice" },
    ]);
  });

  it("signed wide (1200x630) and the unsigned question card keep their footers", async () => {
    const { cardFooterRows } = await import("../card-footer");
    expect(cardFooterRows({ wallet: WALLET, wide: true, result: true })).toEqual([
      { left: "Solana wallet H4os…VRRC · vda-ledger.vercel.app", right: "Not tax advice" },
      { left: "Powered by Coingecko API" },
    ]);
    expect(cardFooterRows({ wallet: null, wide: false, result: false })).toEqual([{ left: "vda-ledger.vercel.app", right: "Not tax advice" }]);
    expect(cardFooterRows({ wallet: null, wide: true, result: false })).toEqual([{ left: "vda-ledger.vercel.app", right: "Not tax advice" }]);
  });

  it("the width estimate matches the measured credit line (271 px of ink at 22 px, old card) within 6%", async () => {
    const { textWidth } = await import("../card-footer");
    expect(Math.abs(textWidth("Powered by Coingecko API", 22) - 271) / 271).toBeLessThan(0.06);
  });

  it("no square-card footer row is wider than the 544 px content box (640 - 2 x 48), with 24 px between left and right", async () => {
    const { cardFooterRows, rowWidth } = await import("../card-footer");
    for (const result of [true, false]) {
      for (const row of cardFooterRows({ wallet: result ? WALLET : null, wide: false, result })) {
        expect(rowWidth(row, 22), JSON.stringify(row)).toBeLessThanOrEqual(544);
      }
    }
    // The old layout (wallet · domain and 'Not tax advice' on one row) does not fit: this is the collision.
    expect(rowWidth({ left: "Solana wallet H4os…VRRC · vda-ledger.vercel.app", right: "Not tax advice" }, 22)).toBeGreaterThan(544);
  });

  it("the card route draws its footer from cardFooterRows, at 22 px, gap 6, #8a8278", () => {
    const src = read("src/app/api/actions/tax/card/route.tsx");
    expect(src).toContain("cardFooterRows({ wallet, wide, result: Boolean(result) })");
    expect(src).toMatch(/gap: 6, fontSize: 22, color: "#8a8278"/);
  });
});

describe("golden R1: one orange, one mark", () => {
  it("the header mark is the card's tile: 24x24, radius 6, #f26b1d fill, #14110f ₹ at 15 px", async () => {
    const { BRAND, headerMarkStyle } = await import("../brand");
    expect(BRAND).toEqual({ orange: "#f26b1d", ink: "#14110f", paper: "#f5f1ea" });
    expect(headerMarkStyle).toMatchObject({ width: 24, height: 24, borderRadius: 6, background: "#f26b1d", color: "#14110f", fontSize: 15 });
  });

  it("AppFrame draws that mark, not a peach orange Badge", () => {
    const src = read("src/components/AppFrame.tsx");
    expect(src).not.toMatch(/<Badge[^>]*variant="orange"/);
    expect(src).toContain("style={headerMarkStyle}");
  });

  it("the How-it-works numerals are neutral badges; no peach orange badge on the home screen", () => {
    expect(read("src/app/page.tsx")).toContain('<Badge variant="neutral" label={s.n} />');
    for (const f of ["src/app/page.tsx", "src/components/ReportApp.tsx"]) expect(read(f), f).not.toMatch(/variant="orange"/);
  });
});

describe("golden R2: ledes at normal weight", () => {
  const files = [
    "src/components/ReportApp.tsx",
    "src/components/Results.tsx",
    "src/app/verify/page.tsx",
    "src/app/blink/page.tsx",
    "src/components/SharedResult.tsx",
    "src/components/StatsView.tsx",
  ];
  it.each(files)("%s: every block Text type=large is weight=normal", (f) => {
    const ledes = tags(read(f), "Text").filter((t) => t.includes('type="large"') && !t.includes('as="span"'));
    expect(ledes.length).toBeGreaterThan(0);
    for (const t of ledes) expect(t).toContain('weight="normal"');
  });
});

describe("golden R3: the wallet QR sits under the hero on a wide screen", () => {
  it("OpenInWallet renders in the left column (lg and up) and stays in the form card below lg", () => {
    const src = read("src/components/ReportApp.tsx");
    expect(src).toMatch(/<div className="hidden lg:block" style=\{\{ paddingTop: 8 \}\}>\s*<OpenInWallet path="\/" \/>/);
    expect(src).toMatch(/<div className="lg:hidden">\s*<VStack gap=\{5\}>\s*<Divider \/>\s*<OpenInWallet path="\/" \/>/);
  });
});

describe("golden R4: muted answer badges, one-line flagged sales, a wrapping liquidity note", () => {
  it("answer badges are tints (green, blue, yellow), not solid success/info/warning; labels unchanged", () => {
    expect(answerBadges({ total: 572342, certain: 397317, estimated: 170913, zeroCost: 4112 }).map((b) => b.variant)).toEqual(["green", "blue", "yellow"]);
  });

  it("sale-row flags sit in the 'Sold …' row, not stacked under it", () => {
    const src = read("src/components/Results.tsx");
    const row = src.slice(src.indexOf("<Text maxLines={lines}>Sold {niceDate"), src.indexOf("</HStack>", src.indexOf("<Text maxLines={lines}>Sold {niceDate")));
    expect(row).toContain('label="price checked"');
    expect(row).toContain('label="unusual price"');
    expect(row).toContain('label="checked on-chain"');
  });

  it("sale-row flags use the same tints as the answer badges (blue, yellow, green), not solid pills", () => {
    const src = read("src/components/Results.tsx");
    expect(src).toContain('<Badge variant="blue" label="price checked" />');
    expect(src).toContain('<Badge variant="yellow" label="unusual price" />');
    expect(src).toContain('<Badge variant="green" label="checked on-chain" />');
  });

  it("the liquidity note is supporting text in the warning colour, not a Badge", () => {
    const src = read("src/components/Results.tsx");
    expect(src).not.toMatch(/<Badge variant="warning" label=\{liquidityNote/);
    expect(src).toMatch(/<Text type="supporting" style=\{\{ color: "var\(--color-text-warning\)" \}\}>\s*\{liquidityNote\(/);
  });
});

describe("golden R5: muted tiles keep a surface in dark mode", () => {
  it("globals.css gives a muted card inside a card the neutral overlay", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\.astryx-card \.astryx-card\[data-variant="muted"\]\s*\{\s*--color-background-muted: var\(--color-neutral\);/);
  });
});

describe("golden R7: step titles at 600", () => {
  it("How-it-works H3s are semibold", () => {
    expect(read("src/app/page.tsx")).toContain('<Heading level={3} weight="semibold">{s.title}</Heading>');
  });
});

describe("golden R8: hero without the pill and chip stack", () => {
  it("audience line and the four points are supporting text", () => {
    const src = read("src/components/ReportApp.tsx");
    expect(src).not.toContain('label="For crypto users in India"');
    expect(src).not.toContain('<Badge variant="neutral" label="Flat 30% tax, plus 4% cess" />');
    expect(src).toMatch(/<Text type="supporting" color="secondary">\s*For crypto users in India\s*<\/Text>/);
    expect(src).toContain("Flat 30% tax, plus 4% cess · Oldest coins sold first · File ready for your return · Proof the wallet is yours");
  });
});

describe("golden R9: holding lines on a phone", () => {
  it("under 640 px each holding stacks (gap 0.5) with gap 3 between holdings", () => {
    const src = read("src/components/Results.tsx");
    const panel = src.slice(src.indexOf("function SoldToday"), src.indexOf("function Tile"));
    expect(panel).toContain('useMediaQuery("(max-width: 639px)")');
    expect(panel).toContain("<VStack gap={narrow ? 3 : 1}>");
    expect(panel).toContain("<Stack key={l.symbol ?? \"other\"} direction={narrow ? \"vertical\" : \"horizontal\"} gap={narrow ? 0.5 : 2} wrap=\"wrap\">");
  });
});

describe("golden R10: small copy and layout nits", () => {
  it("verify field descriptions don't repeat 'Optional'", () => {
    const src = read("src/components/VerifyForm.tsx");
    expect(src).not.toContain('description="Optional:');
    expect(src).toContain('description="The client\'s wallet address."');
    expect(src).toContain("description=\"Checks it's the file that was recorded, and that its sales are in the recorded year.\"");
    expect(src).toContain("description=\"Checks that the file wasn't changed after it was signed.\"");
  });

  it("the 'scan the code' sentence only shows where the QR does (md and up)", () => {
    expect(read("src/components/OpenInWallet.tsx")).toMatch(
      /<span className="hidden md:inline">\s*On a computer, scan the code with your phone&apos;s camera\.\s*<\/span>/,
    );
  });

  it("the advance-tax input is 320 wide", () => {
    // Its props hold arrow functions (`=>`), so read up to the self-closing `/>`.
    const src = read("src/components/Results.tsx");
    const at = src.indexOf('label="Advance tax already paid for these swaps"');
    expect(at).toBeGreaterThan(0);
    expect(src.slice(at, src.indexOf("/>", at))).toContain("width={320}");
  });
});

describe("golden R11: /stats bars in the brand orange", () => {
  it("bars are #f26b1d with radius 4", () => {
    const src = read("src/components/StatsView.tsx");
    expect(src).toContain('borderRadius: 4, background: "#f26b1d"');
    expect(src).not.toContain("var(--color-accent, #f26b1d)");
  });
});
