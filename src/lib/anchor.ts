// The report's SHA-256 in a Memo tx signed by the wallet: shows the owner produced that exact
// file, and when. Memo kept short so the fee stays at the minimum:
//   vda-ledger:v1:fy=2026-27:sha256=<hex>

export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export function anchorMemo(fy: string, sha256: string): string {
  return `vda-ledger:v1:fy=${fy}:sha256=${sha256}`;
}

export function parseAnchorMemo(memo: string): { fy: string; sha256: string } | null {
  const m = /vda-ledger:v1:fy=(\d{4}-\d{2}):sha256=([0-9a-f]{64})/.exec(memo);
  return m ? { fy: m[1], sha256: m[2] } : null;
}

/** What the /api/solana/tx route returns about an anchor transaction. */
export interface AnchorTx {
  signature: string;
  memo: string | null;
  signers: string[];
  /** unix seconds */
  blockTime: number | null;
  slot: number;
  ok: boolean;
}

export interface AnchorCheck {
  ok: boolean;
  reason: string;
}

/**
 * Does this transaction anchor one of these files, for this financial year, signed by one of these wallets?
 * Pass [] to skip the file check, and no `fy` to skip the year check.
 */
export function checkAnchor(tx: AnchorTx, wallets: string | string[], fileSha256s: string[], fy?: string | null): AnchorCheck {
  if (!tx.ok) return { ok: false, reason: "The transaction failed on chain." };
  const parsed = tx.memo ? parseAnchorMemo(tx.memo) : null;
  if (!parsed) return { ok: false, reason: "The transaction has no VDA Ledger memo." };
  const owners = typeof wallets === "string" ? [wallets] : wallets;
  if (!tx.signers.some((s) => owners.includes(s))) return { ok: false, reason: "The transaction wasn't signed by a wallet in this report." };
  if (fy && parsed.fy !== fy) return { ok: false, reason: "The memo names a different year." };
  if (fileSha256s.length && !fileSha256s.includes(parsed.sha256)) return { ok: false, reason: "The memo names a different file." };
  return { ok: true, reason: "Recorded on Solana by this wallet." };
}
