import { actionJson, preflight } from "@/lib/actions";

// Tells blink clients that vda-ledger.vercel.app/tax is a Solana Action.
export function GET() {
  return actionJson({
    rules: [
      { pathPattern: "/tax", apiPath: "/api/actions/tax" },
      // The API paths map to themselves, so a client handed an /api/actions/... link directly still resolves it.
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  });
}

export const OPTIONS = preflight;
