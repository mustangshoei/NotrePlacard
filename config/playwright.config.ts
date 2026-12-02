import { defineConfig, devices } from "@playwright/test";

const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: "../tests/e2e",
  outputDir: "../test-results",
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:5173", locale: "fr-FR", timezoneId: "Europe/Paris", ...devices["Desktop Chrome"] },
  webServer: { command: "npm run dev", cwd: "..", url: "http://localhost:5173", reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: "mobile", testIgnore: /captures/, use: { ...devices["Desktop Chrome"], ...MOBILE } },
    { name: "pc", testIgnore: /captures/, use: { ...devices["Desktop Chrome"], ...PC } },
    { name: "captures", testMatch: /captures/, use: { ...devices["Desktop Chrome"] } },
  ],
});
