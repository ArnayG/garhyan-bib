import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // "server-only" throws outside Next's server build; tests import server code directly.
      "server-only": path.resolve(__dirname, "src/lib/server/__tests__/server-only-stub.ts"),
    },
  },
});
