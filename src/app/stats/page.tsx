import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { readStats } from "@/lib/stats";
import StatsView from "@/components/StatsView";

export const metadata: Metadata = {
  title: "Usage · VDA Ledger",
  description: "How many wallets have been checked with VDA Ledger, and every tax report recorded on Solana, each one checkable on Solscan.",
};

async function Live() {
  await connection(); // fresh numbers on every visit
  return <StatsView stats={await readStats()} />;
}

export default function StatsPage() {
  return (
    <Suspense>
      <Live />
    </Suspense>
  );
}
