import { env } from "./env";

// Fixture mode (VDA_FIXTURES=1): the app runs without a Coingecko key or any network call, on hand-made data in the
// API's own response shapes, for one synthetic wallet. For trying the app and for CI; never real or recorded data.
// The expected figures for this wallet are worked out by hand in src/lib/golden/fixture-mode.golden.test.ts.

export const fixturesOn = () => env("VDA_FIXTURES") === "1";

/** A made-up wallet (base58 of a SHA-256), with five swaps in FY 2026-27. */
export const FIXTURE_WALLET = "8PRDLHrvtzRvnschf85BoiG9etWqw2Wact5DjBHTXavV";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL = "So11111111111111111111111111111111111111112";
const FIXA = "7e1RJUCyaqVg6ULxZysgaJGLZGE2KAtf71k2CDSMMhBx";
const FIXB = "9sbB8hYWANQSXmfVx9HDUeoH7YxgV2KBQbjPJErdjPQi";

/** One trade in the shape of /onchain/networks/solana/wallets/{address}/trades. */
const trade = (n: number, time: string, from: string, to: string, fromAmount: number, toAmount: number, priceFrom: number, priceTo: number) => ({
  id: `fixture-${n}`,
  type: "trade",
  attributes: {
    pool_address: `fixture-pool-${from === USDC ? to : from}`,
    pool_dex: "fixture",
    block_timestamp: time,
    tx_hash: `fixture-tx-${n}`,
    kind: from === USDC ? "buy" : "sell",
    from_token_address: from,
    to_token_address: to,
    from_token_amount: String(fromAmount),
    to_token_amount: String(toAmount),
    price_from_in_usd: String(priceFrom),
    price_to_in_usd: String(priceTo),
    volume_in_usd: String(fromAmount * priceFrom),
    is_anomalous: false,
  },
});

const TRADES = [
  trade(1, "2026-04-10T05:00:00Z", USDC, FIXA, 1000, 10_000_000, 1, 0.0001),
  trade(2, "2026-05-10T05:00:00Z", FIXA, USDC, 5_000_000, 1500, 0.0003, 1),
  trade(3, "2026-06-10T05:00:00Z", FIXA, USDC, 5_000_000, 300, 0.00006, 1),
  trade(4, "2026-07-10T05:00:00Z", USDC, FIXB, 500, 2000, 1, 0.25),
  trade(5, "2026-08-10T05:00:00Z", FIXB, USDC, 2000, 900, 0.45, 1),
];

const TOKENS: Record<string, { symbol: string; usd: string }> = {
  [USDC]: { symbol: "USDC", usd: "1" },
  [WSOL]: { symbol: "SOL", usd: "150" },
  [FIXA]: { symbol: "FIXA", usd: "0.00005" },
  [FIXB]: { symbol: "FIXB", usd: "0.3" },
};

/** Flat rates: ₹85 per US dollar (and per USDC/USDT), ₹12,750 per SOL. */
const INR_PER: Record<string, number> = { "usd-coin": 85, tether: 85, solana: 12_750 };

const minuteMs = (s: string | null) => (s ? Date.parse(`${s}Z`) : NaN);

/** The response Coingecko would give for `path`, from the fixture data. */
export function fixtureResponse(path: string): unknown {
  const [route, query = ""] = path.split("?");
  const q = new URLSearchParams(query);
  let m: RegExpExecArray | null;
  if ((m = /^\/onchain\/networks\/solana\/wallets\/([^/]+)\/trades$/.exec(route))) {
    const from = minuteMs(q.get("from"));
    const to = minuteMs(q.get("to")) + 59_999;
    const data = m[1] === FIXTURE_WALLET ? TRADES.filter((t) => Date.parse(t.attributes.block_timestamp) >= from && Date.parse(t.attributes.block_timestamp) <= to) : [];
    return { data, meta: { next_cursor: null } };
  }
  if (/^\/onchain\/networks\/solana\/wallets\/[^/]+\/transfers$/.test(route)) return { data: [], meta: { next_cursor: null } };
  if ((m = /^\/coins\/([^/]+)\/market_chart\/range$/.exec(route))) {
    const inr = INR_PER[m[1]];
    return { prices: inr ? [[Date.parse("2025-01-01T00:00:00Z"), inr]] : [] };
  }
  if (/^\/onchain\/networks\/solana\/tokens\/[^/]+\/ohlcv\/day$/.test(route)) return { data: { attributes: { ohlcv_list: [] } } };
  if ((m = /^\/onchain\/networks\/solana\/tokens\/multi\/(.+)$/.exec(route))) {
    return { data: m[1].split(",").filter((a) => TOKENS[a]).map((a) => ({ attributes: { address: a, symbol: TOKENS[a].symbol, image_url: "missing.png", total_reserve_in_usd: "1000000" } })) };
  }
  if ((m = /^\/onchain\/simple\/networks\/solana\/token_price\/(.+)$/.exec(route))) {
    return { data: { attributes: { token_prices: Object.fromEntries(m[1].split(",").filter((a) => TOKENS[a]).map((a) => [a, TOKENS[a].usd])) } } };
  }
  throw new Error(`No fixture for ${route}`);
}

/** What the synthetic wallet holds now: the USDC left after its swaps (1,000 in, -1,000 +1,500 +300 -500 +900 = 1,200). */
export function fixtureBalances(wallet: string): Map<string, number> {
  return wallet === FIXTURE_WALLET ? new Map([[USDC, 1200]]) : new Map();
}
