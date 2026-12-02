import { defineConfig } from "vitest/config";

// Отдельный конфиг, чтобы unit-тесты не поднимали Cloudflare Vite plugin.
export default defineConfig({
  test: {
    include: ["shared/**/*.test.ts", "worker/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
  },
});
