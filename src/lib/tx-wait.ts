// A transaction that was just sent can take a few seconds before Solana answers for it: until then a read says "not
// found" (404). The /verify page waits for it instead of calling it a failure.

export interface TxRead {
  status: number;
  body: unknown;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Reads until the answer isn't a 404, or `forMs` (20 s) has gone by: one read every `everyMs` (4 s), so six at most.
 * `onPending` runs before each wait, so the page can say "Sent, confirming…". Any other status is the answer at once.
 */
export async function readTxConfirmed(
  read: () => Promise<TxRead>,
  opts: { forMs?: number; everyMs?: number; onPending?: () => void; sleep?: (ms: number) => Promise<void> } = {},
): Promise<TxRead> {
  const forMs = opts.forMs ?? 20_000;
  const everyMs = opts.everyMs ?? 4_000;
  const sleep = opts.sleep ?? wait;
  for (let waited = 0; ; waited += everyMs) {
    const r = await read();
    if (r.status !== 404 || waited + everyMs > forMs) return r;
    opts.onPending?.();
    await sleep(everyMs);
  }
}
