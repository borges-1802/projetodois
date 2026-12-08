import { defineConfig } from "vitest/config";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.test.local", quiet: true });

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Os testes de banco compartilham o mesmo Postgres: um arquivo por vez.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
