// Settings from the environment. Copying .env.example to .env.local (the README's setup step)
// leaves every optional setting present but empty, so an empty value has to mean "not set".
// Reading them with `??` would keep the empty string: RATE_LIMIT_PER_HOUR= became a limit of 0,
// and SOLANA_RPC_URL= an RPC address of "".

/** The value of an environment variable, or undefined when it's missing or empty. */
export function env(name: string): string | undefined {
  const v = process.env[name];
  return v ? v : undefined;
}

/** A whole number above zero, or `fallback` when the setting is empty or isn't one. */
export function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}
