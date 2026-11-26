import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./",
  testMatch: ["**/*.spec.ts", "**/*.e2e.ts"],
  testIgnore: ["**/node_modules/**", "**/.next/**", "**/src/**"],
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3099",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run start -- -p 3099 -H 127.0.0.1",
    url: "http://127.0.0.1:3099",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
