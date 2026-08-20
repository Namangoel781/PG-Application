import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    env: {
      DATABASE_URL: process.env.DATABASE_URL || "postgresql://postgres:test@localhost:6543/postgres",
      APP_DATABASE_URL: process.env.APP_DATABASE_URL || "postgresql://app_user:test@localhost:6543/postgres",
      JWT_SECRET: process.env.JWT_SECRET || "test-jwt-secret-for-vitest-testing-only-32chars",
    },
  },
});

