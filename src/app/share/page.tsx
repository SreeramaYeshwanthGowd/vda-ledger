import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cardIsSigned } from "@/lib/actions";
import { inr } from "@/lib/format";
import SharedResult from "@/components/SharedResult";

// A shared result: the link people post on X or send around. X and other apps read the
// metadata and show the card; people who click see it here, with the way to their own.

type Search = Promise<Record<string, string | string[] | undefined>>;

async function read(searchParams: Search) {
  const raw = await searchParams;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") p.set(k, v);
  if (!(await cardIsSigned(p))) return null;
  return { params: p, fy: p.get("fy")!, tax: Number(p.get("tax")), swaps: Number(p.get("swaps")), wallet: p.get("w") ?? "" };
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const r = await read(searchParams);
  if (!r) return {};
  const title = r.tax > 0 ? `About ${inr(r.tax)} in crypto tax for FY ${r.fy}` : `No crypto tax due for FY ${r.fy}`;
  const description = `Worked out from ${r.swaps} Solana swaps, each priced at the moment it happened, in rupees at that day's rate. Check your own wallet on VDA Ledger.`;
  const image = { url: `/api/actions/tax/card?${r.params}&wide=1`, width: 1200, height: 630 };
  return {
    title: `${title} · VDA Ledger`,
    description,
    openGraph: { title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

async function Shared({ searchParams }: { searchParams: Search }) {
  const r = await read(searchParams);
  if (!r) redirect("/");
  return <SharedResult cardSrc={`/api/actions/tax/card?${r.params}&wide=1`} wallet={r.wallet} fy={r.fy} />;
}

// The query string is only known per request, so that part renders inside Suspense.
export default function SharePage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense>
      <Shared searchParams={searchParams} />
    </Suspense>
  );
}
