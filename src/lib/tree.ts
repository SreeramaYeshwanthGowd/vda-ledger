import type { TaxReport, VdaRow } from "./tax";

/**
 * The report as a zoomable tree, following the C4 idea of levels:
 *   token  (what you traded)      -> rolls up every sale of that token
 *   sale   (one swap)             -> rolls up the purchase lots it used
 *   lot    (one Schedule VDA line)-> acquisition date and cost from FIFO
 * Each sale links to its Solana transaction, the evidence at the bottom of the stack.
 */
export interface TreeNode extends Record<string, unknown> {
  id: string;
  level: "token" | "sale" | "lot";
  label: string;
  mint: string;
  sales: number;
  amount: number;
  acquiredOn: string | null;
  transferredOn: string | null;
  costInr: number;
  considerationInr: number;
  incomeInr: number;
  lossInr: number;
  unknownCost: boolean;
  txHash: string | null;
  flags?: string[];
  children?: TreeNode[];
}

const round2 = (x: number) => Math.round(x * 100) / 100;

function sum(rows: VdaRow[]) {
  const costInr = round2(rows.reduce((a, r) => a + r.costInr, 0));
  const considerationInr = round2(rows.reduce((a, r) => a + r.considerationInr, 0));
  const gain = considerationInr - costInr;
  return {
    amount: rows.reduce((a, r) => a + r.amount, 0),
    costInr,
    considerationInr,
    // Income is judged per Schedule VDA line, so a sale's income is the sum of its lines' income.
    incomeInr: round2(rows.reduce((a, r) => a + r.incomeInr, 0)),
    lossInr: round2(rows.reduce((a, r) => a + Math.min(0, r.gainInr), 0)),
    unknownCost: rows.some((r) => r.costSource === "unknown"),
    gain,
  };
}

function lotNode(r: VdaRow, i: number): TreeNode {
  return {
    id: `${r.swapId}:${r.mint}:${i}`,
    level: "lot",
    label:
      r.costSource === "unknown" ? "Unknown purchase" : r.costSource === "manual" ? "Your entered cost" : r.costSource === "estimate" ? "Estimated cost" : "Bought",
    mint: r.mint,
    sales: 1,
    amount: r.amount,
    acquiredOn: r.acquiredOn,
    transferredOn: r.transferredOn,
    costInr: r.costInr,
    considerationInr: r.considerationInr,
    incomeInr: r.incomeInr,
    lossInr: Math.min(0, r.gainInr),
    unknownCost: r.costSource === "unknown",
    txHash: null,
  };
}

export function buildTree(report: TaxReport): TreeNode[] {
  const byToken = new Map<string, VdaRow[]>();
  for (const r of report.rows) {
    const list = byToken.get(r.mint) ?? [];
    list.push(r);
    byToken.set(r.mint, list);
  }

  const tokens: TreeNode[] = [];
  for (const [mint, rows] of byToken) {
    const bySale = new Map<string, VdaRow[]>();
    for (const r of rows) {
      const list = bySale.get(r.swapId) ?? [];
      list.push(r);
      bySale.set(r.swapId, list);
    }
    const sales: TreeNode[] = [...bySale.entries()].map(([swapId, lines]) => {
      const s = sum(lines);
      const first = lines[0];
      return {
        id: `${mint}:${swapId}`,
        level: "sale",
        label: `Sold ${first.transferredOn}`,
        mint,
        sales: 1,
        amount: s.amount,
        acquiredOn: lines.length === 1 ? first.acquiredOn : null,
        transferredOn: first.transferredOn,
        costInr: s.costInr,
        considerationInr: s.considerationInr,
        incomeInr: s.incomeInr,
        lossInr: s.lossInr,
        unknownCost: s.unknownCost,
        txHash: first.txHash,
        flags: first.flags,
        children: lines.length > 1 ? lines.map(lotNode) : undefined,
      };
    });
    sales.sort((a, b) => (b.transferredOn ?? "").localeCompare(a.transferredOn ?? ""));
    const t = sum(rows);
    tokens.push({
      id: mint,
      level: "token",
      label: rows[0].symbol,
      mint,
      sales: sales.length,
      amount: t.amount,
      acquiredOn: null,
      transferredOn: null,
      costInr: t.costInr,
      considerationInr: t.considerationInr,
      incomeInr: t.incomeInr,
      lossInr: t.lossInr,
      unknownCost: t.unknownCost,
      txHash: null,
      children: sales,
    });
  }
  return tokens.sort((a, b) => b.incomeInr - a.incomeInr || b.considerationInr - a.considerationInr);
}
