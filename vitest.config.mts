import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The same "@/…" → src/… mapping as tsconfig.json, so route handlers that import "@/lib/…" can be
// tested (and vi.mock("@/lib/…") stubs the module the route imports).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
