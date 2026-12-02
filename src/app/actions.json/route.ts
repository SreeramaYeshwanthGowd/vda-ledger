import { actionJson, preflight } from "@/lib/actions";

// Tells blink clients that vda-ledger.vercel.app/tax is a Solana Action.
export function GET() {
  return actionJson({ rules: [{ pathPattern: "/tax", apiPath: "/api/actions/tax" }] });
}

export const OPTIONS = preflight;
