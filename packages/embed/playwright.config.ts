/* SPDX-License-Identifier: Apache-2.0 */
import { defineConfig } from "@playwright/test";

// Real-browser render gate for the OpenLayers map path (#45). jsdom cannot
// mount OpenLayers, so mapSizing.test.tsx can only assert the CSS cascade; this
// Playwright project loads the committed demo harness (demo/map-sizing.html) in
// headless chromium and asserts the maps actually DREW (non-zero OL canvas +
// non-transparent pixels) in both storeminder host shapes. Guards the
// blank-map class (storeminder #4276/#4277/#4278) from regressing.
const PORT = 5178;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    browserName: "chromium",
    headless: true,
    viewport: { width: 1000, height: 1300 },
  },
  webServer: {
    command: "node ./e2e/serve.mjs",
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
