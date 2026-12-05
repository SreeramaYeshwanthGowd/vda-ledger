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

  it("answers 'why not KoinX?' and says sales on an exchange aren't covered", () => {
    expect(readme).toMatch(/KoinX/);
    expect(readme).toMatch(/to an exchange/);
  });
});
