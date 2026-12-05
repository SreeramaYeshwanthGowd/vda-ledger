import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// Golden check of the docs against the code (F3): every setting the code reads is in the README's settings
// table and in .env.example, every API route is in the README, and no claim goes further than the data.

const root = path.resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
const source = files(path.join(root, "src")).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f));

const readme = read("README.md");
const settingsTable = readme.slice(readme.indexOf("| Setting |"), readme.indexOf("Tests and a production build"));

describe("golden: docs match the code (F3)", () => {
  it("every setting the code reads is in the README's settings table and .env.example", () => {
    const names = new Set<string>();
    for (const f of source) for (const m of readFileSync(f, "utf8").matchAll(/env\("([A-Z_]+)"\)|process\.env\.([A-Z_]+)/g)) names.add(m[1] ?? m[2]);
    expect(names.size).toBeGreaterThanOrEqual(10);
    const example = read(".env.example");
    for (const n of names) {
      expect(settingsTable, `README settings table lists ${n}`).toContain(n);
      expect(example, `.env.example lists ${n}`).toMatch(new RegExp(`^#?\\s*${n}=`, "m"));
    }
  });

  it("every API route is named in the README", () => {
    const routes = source.filter((f) => f.endsWith("route.ts") || f.endsWith("route.tsx")).map((f) => "/" + path.relative(path.join(root, "src/app"), path.dirname(f)));
    expect(routes).toContain("/api/holdings");
    for (const r of routes) expect(readme, r).toContain(r === "/api/actions/tax/card" || r === "/api/actions/tax/open" ? "/api/actions/tax" : r);
  });

  it("says what Coingecko supplies without claiming more", () => {
    expect(readme).not.toMatch(/Every number comes from Coingecko/i);
    expect(readme).toMatch(/Every price .*comes from Coingecko/);
  });

  it("R1-5: credits Coingecko with the line its guide approves for on-chain data, and names the price it really uses", () => {
    expect(readme.match(/Data provided by Coingecko/g) ?? []).toHaveLength(0);
    expect(readme.match(/lowest market price/g) ?? []).toHaveLength(0);
    expect(readme).toContain("Powered by Coingecko API");
    // R1-13: the fallback uses each candle's low, so the README says so and no longer says "close".
    expect(readme).not.toContain("lowest daily close");
    expect(readme).toContain("*lowest price*");
    expect(readme).toMatch(/daily candles' lows/);
    expect(readme).toMatch(/USDC's rupee price, daily/);
    expect(readme).toMatch(/symbols, logos, pool reserves/);
  });

  it("R1-4: the rules name the open question of one sale over two purchase lots", () => {
    const rules = readme.slice(readme.indexOf("## The rules it applies"), readme.indexOf("## Limits"));
    expect(rules).toMatch(/nets? the lots within one sale/);
  });

  it("R1-14: the Node version the README asks for is in package.json engines and .nvmrc", () => {
    expect(readme).toMatch(/Node 22\.12 or newer/);
    expect(JSON.parse(read("package.json")).engines).toEqual({ node: ">=22.12.0" });
    expect(read(".nvmrc").trim()).toBe("24");
  });

  it("R1-10: the demo script has at most 7 scenes, the number in the first spoken line, the URL and a call to action in the last", () => {
    const script = read("docs/demo-script.md");
    const scenes = script.match(/^## \d+\./gm) ?? [];
    expect(scenes.length).toBeGreaterThanOrEqual(5);
    expect(scenes.length).toBeLessThanOrEqual(7);
    const says = [...script.matchAll(/^\*\*Say:\*\* "(.+)"$/gm)].map((m) => m[1]);
    expect(says).toHaveLength(scenes.length);
    expect(says[0]).toContain("lost over thirty-three lakh");
    expect(says[0]).toContain("five and a half lakh");
    expect(says.at(-1)).toContain("vda-ledger.vercel.app");
    expect(says.at(-1)).toMatch(/\bTry it\b/);
    expect(script).not.toMatch(/usage page/i);
    expect(script).not.toMatch(/\bfree\b/i);
  });

  it("answers 'why not KoinX?' and says sales on an exchange aren't covered", () => {
    expect(readme).toMatch(/KoinX/);
    expect(readme).toMatch(/to an exchange/);
  });
});
