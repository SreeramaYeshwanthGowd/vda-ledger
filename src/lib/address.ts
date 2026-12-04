import bs58 from "bs58";

// Wallet-address checks shared by the browser and the API routes. The browser uses addressProblem()
// to say what's wrong at once, in words that point at the usual mix-ups.

/** A Solana address is 32 bytes written in base58: usually 43 or 44 characters. */
export function isAddress(a: string): boolean {
  try {
    return bs58.decode(a).length === 32;
  } catch {
    return false;
  }
}

const COPY_HINT = "Copy it straight from your wallet: in Phantom or Solflare, tap your account name at the top.";

/** What's wrong with `input` as a Solana wallet address, in plain words; null if it is one. */
export function addressProblem(input: string): string | null {
  const a = input.trim();
  if (isAddress(a)) return null;
  if (!a) return "Paste a Solana wallet address, or try one of the sample wallets.";
  if (/^0x[0-9a-f]{40}$/i.test(a)) return "That's an Ethereum-style address (it starts with 0x). VDA Ledger reads Solana wallets only.";
  if (/^[\w-]+\.sol$/i.test(a)) return `That's a .sol name. Paste the wallet address it points to instead. ${COPY_HINT}`;
  if (/[\s,;]/.test(a)) return "Paste one address per box. For a second wallet, use \"+ Add another wallet you own\".";
  if (a.length < 32) return `That's too short for a Solana address, which is 32 to 44 characters. ${COPY_HINT}`;
  let bytes = -1;
  try {
    bytes = bs58.decode(a).length;
  } catch {
    // Not base58 at all.
  }
  if (bytes === 64) return `That's a transaction ID, not a wallet address. ${COPY_HINT}`;
  if (bytes > 0) return `That address looks cut short or has extra characters. ${COPY_HINT}`;
  if (/[0OIl]/.test(a)) return `Solana addresses never contain 0 (zero), O, I or l, so there's a typo somewhere. ${COPY_HINT}`;
  return `That doesn't look like a Solana address. ${COPY_HINT}`;
}
