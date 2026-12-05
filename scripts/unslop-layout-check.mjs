// Layout checks for the unslop audit (docs/judging/unslop-2026-12-05/audit.md, R1-R11) at 1440 and 390, light and dark.
// Not part of `npm test`: it drives the installed Chrome against a running build.
//
//   npx next start -p 3012            (live data from .env.local, or VDA_FIXTURES=1 for the synthetic wallet)
//   node scripts/unslop-layout-check.mjs [baseUrl] [wallet] [fy]
//
// Defaults: http://localhost:3012, the busy sample H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC, FY 2026-27.
// Playwright is borrowed from the demo folder, so it is not a dependency of this app. Prints PASS/FAIL/SKIP per check
// and exits 1 on any FAIL.
import { chromium } from "file:///Users/sreerama/IDEAS/vda-ledger-demo/node_modules/playwright/index.mjs";
import fs from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:3012";
const WALLET = process.argv[3] ?? "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const FY = process.argv[4] ?? "2026-27";
const CARD_OUT = "/tmp/unslop-card-square.png";
const ORANGE = "rgb(242, 107, 29)";
const INK = "rgb(20, 17, 15)";

const results = [];
const check = (id, name, ok, detail = "") => {
  results.push({ id, name, ok });
  console.log(`${ok === null ? "SKIP" : ok ? "PASS" : "FAIL"}  ${id}  ${name}${detail ? `  (${detail})` : ""}`);
};
const log = (...a) => console.log("     ", ...a);

async function open(browser, { width, colorScheme }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 800 ? 900 : 844 }, colorScheme, locale: "en-IN" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (e) => log("pageerror", e.message));
  return { ctx, page };
}

async function home(page) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function report(page) {
  await page.goto(`${BASE}/?wallet=${WALLET}&fy=${FY}`, { waitUntil: "domcontentloaded" });
  await page.getByText(/You owe about|No tax due|No swaps in FY/).first().waitFor({ timeout: 180_000 });
  // The share row comes once estimates have landed; holdings ("If you sold everything") come after the answer.
  await page.getByRole("button", { name: "Share on X" }).waitFor({ timeout: 60_000 }).catch(() => log("no Share on X yet"));
  await page.waitForTimeout(1500);
}

/** The header ₹ mark: the first element in the top bar whose own text is "₹". */
const headerMark = (page) =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll("header *, nav *")].find((e) => e.childElementCount === 0 && e.textContent.trim() === "₹");
    if (!el) return null;
    const box = el.closest("[style*='background']") ?? el;
    const s = getComputedStyle(box);
    const r = box.getBoundingClientRect();
    return { bg: s.backgroundColor, color: getComputedStyle(el).color, w: Math.round(r.width), h: Math.round(r.height), radius: s.borderTopLeftRadius };
  });

async function homeChecks(page, scheme) {
  await home(page);
  const mark = await headerMark(page);
  check("R1", `header mark fill is ${ORANGE} (${scheme})`, mark?.bg === ORANGE, JSON.stringify(mark));
  if (scheme === "light") check("R1", "header mark is 24x24, radius 6, ink glyph", mark?.w === 24 && mark?.h === 24 && mark?.radius === "6px" && mark?.color === INK, JSON.stringify(mark));

  const hero = await page.evaluate(() => {
    const h1 = [...document.querySelectorAll("h1")].find((h) => h.textContent.includes("How much tax do you owe") && h.getBoundingClientRect().height > 0);
    const left = h1?.parentElement;
    const label = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && e.textContent.trim() === "1. Your Solana wallet");
    const card = label?.closest(".astryx-card");
    return left && card ? { left: Math.round(left.getBoundingClientRect().height), card: Math.round(card.getBoundingClientRect().height) } : null;
  });
  check("R3", `home 1440: left column vs form card height < 120 px (${scheme})`, !!hero && Math.abs(hero.card - hero.left) < 120, JSON.stringify(hero));

  const weights = await page.evaluate(() => {
    const fw = (pred) => {
      const el = [...document.querySelectorAll("p, span, div, h3")].find((e) => pred(e.textContent.trim()) && e.getBoundingClientRect().height > 0 && e.childElementCount === 0);
      return el ? getComputedStyle(el).fontWeight : null;
    };
    return {
      step: [...document.querySelectorAll("h3")].find((h) => h.textContent.trim() === "Read every swap") && getComputedStyle([...document.querySelectorAll("h3")].find((h) => h.textContent.trim() === "Read every swap")).fontWeight,
      lede: fw((t) => t.startsWith("In India, every swap counts as selling a coin")),
    };
  });
  if (scheme === "light") {
    check("R7", "step title 'Read every swap' font-weight 600", weights.step === "600", `got ${weights.step}`);
    check("R2", "home lede (Text type=large) font-weight 400", weights.lede === "400", `got ${weights.lede}`);
    const pill = await page.evaluate(() => {
      const el = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && e.textContent.trim() === "For crypto users in India");
      return el ? !!el.closest(".astryx-badge") : null;
    });
    check("R8", "audience line is not a pill", pill === false, `inBadge=${pill}`);
    // The points line: if it wraps, its last line is not a lone word (last line at least a quarter of the first).
    const lines = await page.evaluate(() => {
      const el = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && e.textContent.trim().startsWith("Flat 30% tax, plus 4% cess ·"));
      if (!el) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      const rows = new Map();
      for (const r of range.getClientRects()) rows.set(Math.round(r.top), (rows.get(Math.round(r.top)) ?? 0) + r.width);
      return [...rows.values()].map(Math.round);
    });
    check("R8", "points line has no orphan last word", !!lines && (lines.length === 1 || lines.at(-1) >= lines[0] / 4), JSON.stringify(lines));
  }
}

async function resultChecks(page, scheme, width) {
  await report(page);

  if (width > 800 && scheme === "light") {
    const lede = await page.evaluate(() => {
      const el = [...document.querySelectorAll("p, span, div")].find((e) => e.childElementCount === 0 && e.textContent.trim().startsWith("That is 30% of"));
      return el ? getComputedStyle(el).fontWeight : null;
    });
    check("R2", "result lede 'That is 30% of …' font-weight 400", lede === "400", `got ${lede}`);
    const badge = await page.evaluate(() => {
      const el = [...document.querySelectorAll(".astryx-badge")].find((b) => / certain$/.test(b.textContent.trim()));
      return el ? getComputedStyle(el).backgroundColor : null;
    });
    // Solid success is #198100; the green tint is light.
    check("R4", "'… certain' answer badge is a tint, not solid green", badge === null ? null : badge !== "rgb(25, 129, 0)", `bg ${badge}`);
  }

  if (scheme === "dark") {
    const tiles = await page.evaluate(() =>
      [...document.querySelectorAll('.astryx-card[data-variant="muted"]')]
        .map((t) => ({ t, parent: t.parentElement?.closest(".astryx-card") }))
        .filter((x) => x.parent && x.t.getBoundingClientRect().height > 0)
        .map(({ t, parent }) => ({ label: t.textContent.slice(0, 24), bg: getComputedStyle(t).backgroundColor, parentBg: getComputedStyle(parent).backgroundColor })),
    );
    const same = tiles.filter((x) => x.bg === x.parentBg);
    check("R5", `dark: muted tiles differ from their parent card (${tiles.length} tiles)`, tiles.length > 0 && same.length === 0, tiles.length ? `${tiles[0].bg} on ${tiles[0].parentBg}; same: ${same.map((s) => s.label).join(" | ")}` : "no muted tiles found");
  }

  if (width > 800 && scheme === "light") {
    // Open token rows until a sale row with a flag and a plain sale row are both on screen.
    const rows = async () =>
      page.evaluate(() => {
        const sale = [...document.querySelectorAll("tr, [role=row]")].filter((r) => /Sold \d/.test(r.textContent));
        const flagged = sale.find((r) => r.querySelector(".astryx-badge") && /unusual price|checked on-chain|price checked/.test(r.textContent));
        const plain = sale.find((r) => !r.querySelector(".astryx-badge"));
        return flagged && plain ? { flagged: Math.round(flagged.getBoundingClientRect().height), plain: Math.round(plain.getBoundingClientRect().height) } : null;
      });
    let found = await rows();
    // Names are read up front: an opened row's button is renamed, which would shift nth().
    const tokens = page.getByRole("button", { name: /^Expand (?!.+ sale on ).+$/ });
    const names = (await tokens.evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label") ?? b.textContent.trim()))).slice(0, 60);
    for (const name of names) {
      if (found) break;
      const b = page.getByRole("button", { name, exact: true }).first();
      if (!(await b.count()) || (await b.getAttribute("aria-expanded")) === "true") continue;
      await b.click({ timeout: 5_000 }).catch(() => {});
      await page.waitForTimeout(150);
      found = await rows();
    }
    check("R4", "flagged sale row no taller than 1.5x a plain sale row", found ? found.flagged <= 1.5 * found.plain : null, JSON.stringify(found ?? "no flagged + plain pair found"));
  }

  if (width < 800) {
    const sold = await page.evaluate(() => {
      const title = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && e.textContent.trim() === "If you sold everything you hold today");
      const card = title?.closest(".astryx-card");
      if (!card) return null;
      const values = [...card.querySelectorAll("*")].filter((e) => e.childElementCount === 0 && /^worth ₹/.test(e.textContent.trim()));
      const lines = values.map((v) => {
        const sym = v.parentElement.firstElementChild;
        return { sym: sym.textContent.trim().slice(0, 20), stacked: sym.getBoundingClientRect().bottom <= v.getBoundingClientRect().top + 1 };
      });
      const note = [...card.querySelectorAll("*")].find((e) => e.childElementCount === 0 && /this token's (whole )?market/.test(e.textContent));
      const ns = note && getComputedStyle(note);
      return {
        lines,
        note: note ? { badge: !!note.closest(".astryx-badge"), clipped: note.scrollWidth > note.clientWidth + 1 || ns.textOverflow === "ellipsis", text: note.textContent.trim() } : null,
      };
    });
    if (!sold || !sold.lines.length) check("R9", "390: 'If you sold everything' holding lines", null, "no holding lines for this wallet (no extra tax if sold)");
    else {
      const stacked = sold.lines.filter((l) => l.stacked).length;
      check("R9", `390: every holding line has the same pattern (${stacked}/${sold.lines.length} stacked)`, sold.lines.length > 0 && stacked === sold.lines.length, sold.lines.map((l) => `${l.sym}:${l.stacked ? "stacked" : "inline"}`).join(", "));
      check("R9", "390: liquidity note wraps, not ellipsized, not a pill", sold.note ? !sold.note.clipped && !sold.note.badge && sold.note.text.endsWith("would move the price") : null, sold.note ? JSON.stringify(sold.note) : "no liquidity note for this wallet today");
    }
  }
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });

  for (const scheme of ["light", "dark"]) {
    const { ctx, page } = await open(browser, { width: 1440, colorScheme: scheme });
    console.log(`-- 1440 ${scheme}: home`);
    await homeChecks(page, scheme);
    console.log(`-- 1440 ${scheme}: result ${WALLET.slice(0, 4)}… FY ${FY}`);
    await resultChecks(page, scheme, 1440);
    await ctx.close();
  }

  {
    const { ctx, page } = await open(browser, { width: 390, colorScheme: "light" });
    console.log("-- 390 light: home, verify, result");
    await home(page);
    const scan = page.getByText(/On a computer, scan the code/);
    const shown = (await scan.count()) ? await scan.first().isVisible() : false;
    check("R10", "390: 'On a computer, scan the code' sentence hidden", !shown, `visible=${shown}`);
    const mark = await headerMark(page);
    check("R1", "390: header mark fill", mark?.bg === ORANGE, JSON.stringify(mark));

    await page.goto(`${BASE}/verify`, { waitUntil: "networkidle" });
    const text = await page.evaluate(() => document.body.innerText);
    check("R10", "/verify has no 'Optional:' text", !text.includes("Optional:"), (text.match(/Optional:[^\n]*/g) ?? []).join(" | "));

    await resultChecks(page, "light", 390);
    await ctx.close();
  }

  {
    const { ctx, page } = await open(browser, { width: 1440, colorScheme: "light" });
    console.log("-- 1440 light: wide-screen copy, /stats, signed square card");
    await home(page);
    const scan = page.getByText(/On a computer, scan the code/);
    check("R10", "1440: 'scan the code' sentence shown next to the QR", (await scan.count()) > 0 && (await scan.first().isVisible()));

    await page.goto(`${BASE}/stats`, { waitUntil: "networkidle" });
    const bar = await page.evaluate(() => {
      const el = [...document.querySelectorAll("div[title]")].find((d) => /wallets?$/.test(d.title));
      return el ? { bg: getComputedStyle(el).backgroundColor, radius: getComputedStyle(el).borderTopLeftRadius } : null;
    });
    check("R11", "/stats bars #f26b1d, radius 4", bar?.bg === ORANGE && bar?.radius === "4px", JSON.stringify(bar));

    const share = await page.evaluate(async ({ wallet, fy }) => {
      const res = await fetch(`/api/share?${new URLSearchParams({ wallet, fy })}`);
      return { ok: res.ok, status: res.status, body: await res.json().catch(() => null) };
    }, { wallet: WALLET, fy: FY });
    if (!share.ok || !share.body?.url) check("R6", "signed square card fetched", false, JSON.stringify(share).slice(0, 200));
    else {
      const qs = new URL(share.body.url).searchParams.toString();
      const res = await ctx.request.get(`${BASE}/api/actions/tax/card?${qs}`);
      fs.writeFileSync(CARD_OUT, Buffer.from(await res.body()));
      check("R6", `signed square card saved to ${CARD_OUT}`, res.ok() && res.headers()["content-type"] === "image/png", `${res.status()} ${res.headers()["content-type"]}`);
      // The footer's text ink, line by line: every run inside the 48 px padding, nothing overprinted.
      const ink = await page.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        const { data, width, height } = g.getImageData(0, 0, img.width, img.height);
        const hit = (x, y) => {
          const i = (y * width + x) * 4;
          return Math.abs(data[i] - 0x14) + Math.abs(data[i + 1] - 0x11) + Math.abs(data[i + 2] - 0x0f) > 60;
        };
        const lines = [];
        let cur = null;
        for (let y = height - 160; y < height; y++) {
          let any = false;
          for (let x = 0; x < width && !any; x++) any = hit(x, y);
          if (any && cur) cur.y1 = y;
          else if (any) cur = { y0: y, y1: y };
          else if (cur) {
            lines.push(cur);
            cur = null;
          }
        }
        if (cur) lines.push(cur);
        return lines.map(({ y0, y1 }) => {
          const runs = [];
          let s = -1, last = -100;
          for (let x = 0; x < width; x++) {
            let h = false;
            for (let y = y0; y <= y1 && !h; y++) h = hit(x, y);
            if (!h) continue;
            if (x - last > 14) { if (s >= 0) runs.push([s, last]); s = x; }
            last = x;
          }
          if (s >= 0) runs.push([s, last]);
          return { y: y0, runs };
        });
      }, `data:image/png;base64,${Buffer.from(await res.body()).toString("base64")}`);
      const inside = ink.every((l) => l.runs.every(([a, b]) => a >= 44 && b <= 596));
      check("R6", "signed square card: footer text inside the 544 px box, no overprint", ink.length >= 2 && inside, JSON.stringify(ink));
    }
    await ctx.close();
  }

  await browser.close();
  const fails = results.filter((r) => r.ok === false);
  console.log(`\n${results.filter((r) => r.ok).length} PASS, ${fails.length} FAIL, ${results.filter((r) => r.ok === null).length} SKIP`);
  process.exit(fails.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
