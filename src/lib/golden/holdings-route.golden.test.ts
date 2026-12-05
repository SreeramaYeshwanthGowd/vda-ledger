import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Golden fixture for GET /api/holdings (what the wallets hold now, for "if you sold today"): what it accepts, and how a
// Coingecko failure reaches the browser. A key problem (401/403) is the server's, so the browser sees 502; a status
// the person can act on (429 busy, 400) passes through.

vi.mock("server-only", () => ({}));
const loadHoldings = vi.fn();
vi.mock("@/lib/report-data", async () => ({ isAddress: (await import("@/lib/address")).isAddress, MAX_WALLETS: 3, loadHoldings: (w: string[]) => loadHoldings(w) }));
const { GET } = await import("@/app/api/holdings/route");
const { CoingeckoError } = await import("@/lib/coingecko");

const A = "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC";
const B = "BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv";
const C = "8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV";
const D = "So11111111111111111111111111111111111111112";
let ip = 0;
const get = async (wallets: string) => {
  const res = await GET(new NextRequest(`http://localhost/api/holdings?wallets=${encodeURIComponent(wallets)}`, { headers: { "x-forwarded-for": `192.0.2.${++ip}` } }));
  return [res.status, await res.json()];
};

beforeEach(() => loadHoldings.mockReset());

describe("golden: /api/holdings", () => {
  it("one to three wallets, repeats counted once", async () => {
    loadHoldings.mockResolvedValue({ balances: [] });
    expect(await get(` ${A} , ${A},${B}`)).toEqual([200, { balances: [] }]);
    expect(loadHoldings).toHaveBeenCalledWith([A, B]);
  });

  it("refuses none, more than three, or anything that isn't an address", async () => {
    for (const w of ["", `${A},${B},${C},${D}`, `${A},abc`]) expect(await get(w)).toEqual([400, { error: "Bad wallet address." }]);
    expect(loadHoldings).not.toHaveBeenCalled();
  });

  it("Coingecko failures: busy passes through, a key problem is the server's (502)", async () => {
    const msg = { error: "Couldn't read what the wallet holds right now." };
    loadHoldings.mockRejectedValueOnce(new CoingeckoError("rate limited", 429));
    expect(await get(A)).toEqual([429, msg]);
    loadHoldings.mockRejectedValueOnce(new CoingeckoError("bad key", 401));
    expect(await get(A)).toEqual([502, msg]);
    loadHoldings.mockRejectedValueOnce(new Error("RPC down"));
    expect(await get(A)).toEqual([502, msg]);
  });
});
