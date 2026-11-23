import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const kernelEntry = fileURLToPath(new URL("./packages/flow-defense-core/src/index.ts", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@kiroween/flow-defense-core": kernelEntry
    }
  },
  test: {
    include: ["tests/apps/**/*.test.ts"],
    environment: "node"
  }
});
