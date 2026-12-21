import { defineConfig } from "@playwright/test";

// E2E_BASE_URL points the tests at an already running server (for example one started on another port).
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL },
  webServer: {
    command: "npm run dev",
    url: `${baseURL}/api/v1/health`,
    reuseExistingServer: true,
  },
});
