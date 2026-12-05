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

/** The Indian financial year (1 April to 31 March) of a dd/mm/yyyy date. */
function fyOfDdmmyyyy(date: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date.trim());
  if (!m) return null;
  const start = Number(m[2]) >= 4 ? Number(m[3]) : Number(m[3]) - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** The financial years of the sales in an ITR file (its "Date of Transfer" column), sorted. None for a file with no sales. */
export function yearsInItrCsv(csv: string): string[] {
  const years = new Set<string>();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const fy = fyOfDdmmyyyy(line.split(",")[2] ?? "");
    if (fy) years.add(fy);
  }
  return [...years].sort();
}

/**
 * A record made with "Record on Solana", checked from its transaction alone: did it succeed, is there a VDA Ledger memo,
 * was it signed by `opts.wallet` (when the reviewer names one), do the file's sales fall in the memo's year
 * (`opts.fileYears`, from yearsInItrCsv), and is `fileSha256` the file it names. The first thing wrong is the reason.
 * Null `fileSha256`: no file to compare yet.
 */
export function checkRecord(
  tx: AnchorTx,
  fileSha256: string | null,
  opts: { wallet?: string | null; fileYears?: string[] } = {},
): AnchorCheck & { wallet?: string; fy?: string } {
  if (!tx.ok) return { ok: false, reason: "The transaction failed on chain." };
  const parsed = tx.memo ? parseAnchorMemo(tx.memo) : null;
  if (!parsed) return { ok: false, reason: "The transaction has no VDA Ledger memo." };
  const fy = parsed.fy;
  const expected = opts.wallet?.trim();
  if (expected && !tx.signers.includes(expected)) return { ok: false, wallet: tx.signers[0], fy, reason: `Signed by wallet ${tx.signers[0]}, not ${expected}.` };
  const wallet = expected || tx.signers[0];
  const years = opts.fileYears ?? [];
  if (years.some((y) => y !== fy)) return { ok: false, wallet, fy, reason: `The file's sales are in FY ${years.join(" and ")}, but the memo names FY ${fy}.` };
  if (fileSha256 === null) return { ok: true, wallet, fy, reason: `Recorded by wallet ${wallet}. Add the ITR file to check it's the same one.` };
  if (parsed.sha256 !== fileSha256)
    return {
      ok: false,
      wallet,
      fy,
      reason:
        "This isn't the file recorded. The wallet may have traded since, or the report used a typed price or Business income. The full-report link that comes with the record rebuilds the exact file.",
    };
  return { ok: true, wallet, fy, reason: `The file matches the record signed by wallet ${wallet}.` };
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
