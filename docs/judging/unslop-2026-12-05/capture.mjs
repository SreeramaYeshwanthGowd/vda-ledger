import { chromium } from "file:///Users/sreerama/IDEAS/vda-ledger-demo/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://vda-ledger.vercel.app";
const WALLET = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const FY = "2026-27";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "shots");
const PW = "/Users/sreerama/IDEAS/vda-ledger-demo/node_modules/playwright";

fs.mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log(new Date().toISOString(), ...a);

async function launchCtx(browser, { width, height = 900, colorScheme, dpr = 2 }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: dpr,
    colorScheme,
    locale: "en-IN",
  });
  ctx.setDefaultTimeout(180_000);
  const page = await ctx.newPage();
  page.setDefaultTimeout(180_000);
  page.on("pageerror", (e) => log("pageerror", e.message));
  return { ctx, page };
}

async function fontsReady(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  // Let astryx theme apply data-theme from the preferred scheme
  await page.waitForTimeout(400);
}

async function shot(page, name, opts = {}) {
  const dest = path.join(OUT, name);
  await fontsReady(page);
  await page.screenshot({ path: dest, type: "png", ...opts });
  const st = fs.statSync(dest);
  log("saved", name, `${(st.size / 1024).toFixed(0)}KB`);
  return dest;
}

async function scrollTo(page, locator, offset = 72) {
  await locator.first().waitFor({ state: "visible", timeout: 30_000 });
  await locator.first().evaluate((el, off) => {
    el.scrollIntoView({ block: "start" });
    window.scrollBy(0, -off);
  }, offset);
  await page.waitForTimeout(350);
}

async function waitAnswer(page) {
  await page.getByText(/You owe about|No tax due|No swaps found|You don't owe/i).first().waitFor({ timeout: 180_000 });
  // Share row appears once estimates have landed
  const share = page.getByRole("button", { name: "Share on X" });
  try {
    await share.waitFor({ timeout: 45_000 });
  } catch {
    log("warn: Share on X did not appear (estimates may still be running)");
  }
  await page.waitForTimeout(1500);
}

async function runBusyReport(page) {
  const url = `${BASE}/?wallet=${WALLET}&fy=${FY}`;
  log("goto report", url, "scheme", await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  // If the auto-run from query didn't start, click the sample button.
  const answering = page.getByText(/You owe about|Reading every swap|Reading swaps/i).first();
  try {
    await answering.waitFor({ timeout: 15_000 });
  } catch {
    log("auto-run didn't start, clicking sample");
    await page.getByRole("button", { name: "Try a busy memecoin trader" }).click();
  }
  await waitAnswer(page);
}

async function shotAround(page, locator, name, pad = 24) {
  const el = locator.first();
  await el.waitFor({ state: "visible", timeout: 15_000 });
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await el.boundingBox();
  if (!box) {
    await shot(page, name);
    return;
  }
  const vp = page.viewportSize();
  const x = Math.max(0, Math.floor(box.x - pad));
  const y = Math.max(0, Math.floor(box.y - pad));
  const width = Math.min(vp.width - x, Math.ceil(box.width + pad * 2));
  const height = Math.min(vp.height - y, Math.ceil(box.height + pad * 2));
  await shot(page, name, { clip: { x, y, width, height } });
}

async function findUnusualPrice(page) {
  const badge = page.getByText("unusual price", { exact: true });
  if (await badge.count()) {
    if (await badge.first().isVisible()) return badge.first();
  }
  const tokens = page.getByRole("button", { name: /^Expand (?!.+ sale on ).+$/ });
  const n = await tokens.count();
  log("token expand buttons", n);
  for (let i = 0; i < n; i++) {
    const btn = tokens.nth(i);
    const name = (await btn.getAttribute("aria-label")) || (await btn.innerText());
    try {
      if ((await btn.getAttribute("aria-expanded")) === "true") continue;
      await btn.click({ timeout: 5_000 });
    } catch (e) {
      log("expand failed", name, e.message);
      continue;
    }
    // Badges render with the sale rows under the token
    try {
      await badge.first().waitFor({ state: "visible", timeout: 600 });
      log("found unusual price under", name);
      return badge.first();
    } catch {
      // collapse again to keep the tree small? leave open; continue
    }
    if (i > 0 && i % 25 === 0) log("expanded", i, "of", n);
  }
  return null;
}

async function saveBinary(ctx, url, name) {
  const res = await ctx.request.get(url);
  const dest = path.join(OUT, name);
  const buf = Buffer.from(await res.body());
  fs.writeFileSync(dest, buf);
  log("downloaded", name, res.status(), `${(buf.length / 1024).toFixed(0)}KB`, "ctype", res.headers()["content-type"]);
  return dest;
}

async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const notes = [];

  // ----- 1440 light: home + report + verify + blink + cards -----
  const light = await launchCtx(browser, { width: 1440, height: 900, colorScheme: "light" });
  log("home 1440 light");
  await light.page.goto(BASE, { waitUntil: "networkidle", timeout: 60_000 });
  await shot(light.page, "home-1440-light.png", { fullPage: true });

  log("busy report 1440 light");
  await runBusyReport(light.page);
  const answerHead = light.page.getByRole("heading", { name: /Your answer|You owe/i }).first();
  // The headline is often a sentence, not a heading named "Your answer". Prefer the owe text.
  const owe = light.page.getByText(/You owe about|No tax due|You don't owe/i).first();
  await scrollTo(light.page, owe, 80);
  await shot(light.page, "result-answer-1440-light.png");

  // Sold everything box
  const sold = light.page.getByText("If you sold everything you hold today");
  try {
    await sold.first().waitFor({ state: "visible", timeout: 30_000 });
    await scrollTo(light.page, sold, 72);
    // clip the card: walk up? just viewport around the heading
    const soldCard = sold.first().locator("xpath=ancestor::*[contains(@class,'') or true][1]");
    // take a tall viewport shot starting at the heading
    await shot(light.page, "result-sold-today-1440-light.png");
    notes.push("sold-today: visible on busy wallet FY 2026-27");
  } catch {
    log("sold-today panel not visible");
    notes.push("sold-today: NOT visible (holdings may have failed)");
  }

  // Unusual price badge
  log("searching unusual price badge");
  const breakdown = light.page.getByRole("heading", { name: /Where the number comes from/i });
  try {
    await scrollTo(light.page, breakdown, 72);
  } catch {
    log("breakdown heading not found");
  }
  const unusual = await findUnusualPrice(light.page);
  if (unusual) {
    await unusual.scrollIntoViewIfNeeded();
    await light.page.waitForTimeout(400);
    // wider context: scroll so the badge sits mid-viewport
    await unusual.evaluate((el) => {
      const y = el.getBoundingClientRect().top + window.scrollY - 280;
      window.scrollTo(0, Math.max(0, y));
    });
    await light.page.waitForTimeout(300);
    await shot(light.page, "result-unusual-price-1440-light.png");
    notes.push("unusual-price: found and captured");
  } else {
    log("unusual price badge not found");
    notes.push("unusual-price: NOT found after expanding token rows");
  }

  // Share card via API + share page
  log("fetch share link");
  let shareUrl = null;
  try {
    const share = await light.page.evaluate(async ({ wallet, fy }) => {
      const res = await fetch(`/api/share?${new URLSearchParams({ wallet, fy })}`);
      const body = await res.json();
      return { ok: res.ok, status: res.status, body };
    }, { wallet: WALLET, fy: FY });
    log("share api", JSON.stringify(share).slice(0, 500));
    if (share.ok && share.body?.url) {
      shareUrl = share.body.url;
      notes.push(`share-url: ${shareUrl}`);
    } else {
      notes.push(`share-api failed: ${JSON.stringify(share).slice(0, 300)}`);
    }
  } catch (e) {
    notes.push(`share-api error: ${e.message}`);
  }

  // Default OG cards (unsigned question)
  await saveBinary(light.ctx, `${BASE}/api/actions/tax/card`, "og-card-square.png");
  await saveBinary(light.ctx, `${BASE}/api/actions/tax/card?wide=1`, "og-card-wide.png");

  if (shareUrl) {
    const u = new URL(shareUrl);
    const cardQs = u.searchParams.toString();
    await saveBinary(light.ctx, `${BASE}/api/actions/tax/card?${cardQs}`, "og-card-signed-square.png");
    await saveBinary(light.ctx, `${BASE}/api/actions/tax/card?${cardQs}&wide=1`, "og-card-signed-wide.png");
    log("share page", shareUrl);
    await light.page.goto(shareUrl, { waitUntil: "networkidle", timeout: 60_000 });
    await shot(light.page, "share-page-1440-light.png", { fullPage: true });
  }

  // Verify
  log("verify empty");
  await light.page.goto(`${BASE}/verify`, { waitUntil: "networkidle", timeout: 60_000 });
  await shot(light.page, "verify-empty-1440-light.png", { fullPage: true });
  log("verify sample proof");
  const sampleBtn = light.page.getByRole("button", { name: "Try a sample proof" });
  await sampleBtn.waitFor({ state: "visible", timeout: 20_000 });
  await sampleBtn.click();
  await light.page.getByText(/Verified|Not verified|isn't valid/i).first().waitFor({ timeout: 60_000 });
  await light.page.waitForTimeout(800);
  await shot(light.page, "verify-sample-1440-light.png", { fullPage: true });

  // Blink
  log("blink page");
  await light.page.goto(`${BASE}/blink`, { waitUntil: "networkidle", timeout: 60_000 });
  await shot(light.page, "blink-1440-light.png", { fullPage: true });
  try {
    await light.page.getByRole("button", { name: "Use a sample wallet" }).click();
    await light.page.getByRole("button", { name: /so far$/ }).click();
    await light.page.getByText(/You owe about|No tax due|No swaps/i).first().waitFor({ timeout: 120_000 });
    await light.page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth >= 0));
    await light.page.waitForTimeout(600);
    await shot(light.page, "blink-sample-1440-light.png", { fullPage: true });
  } catch (e) {
    log("blink sample failed", e.message);
    notes.push(`blink-sample failed: ${e.message}`);
  }

  await light.ctx.close();

  // ----- 1440 dark: home, result, verify, blink -----
  const dark = await launchCtx(browser, { width: 1440, height: 900, colorScheme: "dark" });
  log("home 1440 dark");
  await dark.page.goto(BASE, { waitUntil: "networkidle", timeout: 60_000 });
  await dark.page.waitForTimeout(500);
  const isDark = await dark.page.evaluate(() => document.documentElement.getAttribute("data-theme") || getComputedStyle(document.documentElement).colorScheme);
  log("dark theme attr", isDark);
  notes.push(`dark-theme-attr: ${isDark}`);
  await shot(dark.page, "home-1440-dark.png", { fullPage: true });

  log("busy report 1440 dark");
  await runBusyReport(dark.page);
  await scrollTo(dark.page, dark.page.getByText(/You owe about|No tax due|You don't owe/i), 80);
  await shot(dark.page, "result-answer-1440-dark.png");
  const soldD = dark.page.getByText("If you sold everything you hold today");
  try {
    await soldD.first().waitFor({ state: "visible", timeout: 20_000 });
    await scrollTo(dark.page, soldD, 72);
    await shot(dark.page, "result-sold-today-1440-dark.png");
  } catch {
    log("sold-today dark not visible");
  }

  await dark.page.goto(`${BASE}/verify?sample=1`, { waitUntil: "networkidle", timeout: 60_000 });
  try {
    await dark.page.getByText(/Verified|Not verified/i).first().waitFor({ timeout: 60_000 });
  } catch {}
  await dark.page.waitForTimeout(600);
  await shot(dark.page, "verify-sample-1440-dark.png", { fullPage: true });

  await dark.page.goto(`${BASE}/blink`, { waitUntil: "networkidle", timeout: 60_000 });
  await shot(dark.page, "blink-1440-dark.png", { fullPage: true });
  await dark.ctx.close();

  // ----- 390 mobile light -----
  const mob = await launchCtx(browser, { width: 390, height: 844, colorScheme: "light", dpr: 2 });
  log("home 390 light");
  await mob.page.goto(BASE, { waitUntil: "networkidle", timeout: 60_000 });
  await shot(mob.page, "home-390-light.png", { fullPage: true });

  log("busy report 390 light");
  await runBusyReport(mob.page);
  await scrollTo(mob.page, mob.page.getByText(/You owe about|No tax due|You don't owe/i), 64);
  await shot(mob.page, "result-answer-390-light.png");
  const soldM = mob.page.getByText("If you sold everything you hold today");
  try {
    await soldM.first().waitFor({ state: "visible", timeout: 20_000 });
    await scrollTo(mob.page, soldM, 56);
    await shot(mob.page, "result-sold-today-390-light.png");
  } catch {
    log("sold-today mobile not visible");
  }

  await mob.page.goto(`${BASE}/verify?sample=1`, { waitUntil: "networkidle", timeout: 60_000 });
  try {
    await mob.page.getByText(/Verified|Not verified/i).first().waitFor({ timeout: 60_000 });
  } catch {}
  await mob.page.waitForTimeout(600);
  await shot(mob.page, "verify-sample-390-light.png", { fullPage: true });

  await mob.page.goto(`${BASE}/blink`, { waitUntil: "networkidle", timeout: 60_000 });
  await shot(mob.page, "blink-390-light.png", { fullPage: true });
  await mob.ctx.close();

  // ----- 390 dark home only (confirm theme) -----
  const mobd = await launchCtx(browser, { width: 390, height: 844, colorScheme: "dark", dpr: 2 });
  log("home 390 dark");
  await mobd.page.goto(BASE, { waitUntil: "networkidle", timeout: 60_000 });
  await mobd.page.waitForTimeout(500);
  await shot(mobd.page, "home-390-dark.png", { fullPage: true });
  await mobd.ctx.close();

  await browser.close();
  fs.writeFileSync(path.join(OUT, "_notes.json"), JSON.stringify({ at: new Date().toISOString(), notes, files: fs.readdirSync(OUT) }, null, 2));
  log("DONE notes:", notes.join(" | "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
