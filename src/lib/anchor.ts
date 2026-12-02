/**
 * On-chain anchor: the report's SHA-256 written into a Solana Memo transaction signed by
 * the wallet. It proves, without trusting VDA Ledger, that the wallet's owner produced this
 * exact Schedule VDA file, and that it existed at the block time.
 *
 * Memo format (short, so the fee stays at the 5,000-lamport minimum):
 *   vda-ledger:v1:fy=2026-27:sha256=<64 hex chars>
 */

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

/** Does this transaction anchor one of these files, signed by this wallet? Pass [] to skip the file check. */
export function checkAnchor(tx: AnchorTx, address: string, fileSha256s: string[]): AnchorCheck {
  if (!tx.ok) return { ok: false, reason: "The transaction failed on chain." };
  const parsed = tx.memo ? parseAnchorMemo(tx.memo) : null;
  if (!parsed) return { ok: false, reason: "The transaction has no VDA Ledger memo." };
  if (!tx.signers.includes(address)) return { ok: false, reason: "The transaction wasn't signed by this wallet." };
  if (fileSha256s.length && !fileSha256s.includes(parsed.sha256)) return { ok: false, reason: "The memo names a different file." };
  return { ok: true, reason: "Recorded on Solana by this wallet." };
}
