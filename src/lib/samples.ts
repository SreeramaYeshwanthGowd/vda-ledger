/** Public wallets with real swap histories, so anyone (judges included) can try the app without a wallet. */
export const SAMPLES = [
  { label: "Try a casual trader", address: "BhBRmCozjt62kQhuKEn8cKKhdN3MrYbR6GJkXN4Seodv" },
  { label: "Try a busy memecoin trader", address: "H4osqQzpS9NMywUemGAdytntePEtP1ZvSrsSoW1bVRRC" },
];

export const SAMPLE_WALLETS = new Set(SAMPLES.map((s) => s.address));
