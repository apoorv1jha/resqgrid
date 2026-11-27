import { existsSync } from "node:fs";
import { chromium, defineConfig, devices } from "@playwright/test";

const e2ePort = process.env.E2E_PORT ?? "3100";
const e2eOrigin = process.env.E2E_ORIGIN ?? `http://localhost:${e2ePort}`;

function resolveBrowserExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  if (existsSync("/usr/bin/chromium")) return "/usr/bin/chromium";
  if (existsSync(chromium.executablePath())) return undefined;
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  return candidates.find((path) => existsSync(path));
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120000,
  expect: {
    timeout: 15000,
  },
  use: {
    baseURL: e2eOrigin,
    actionTimeout: 15000,
    navigationTimeout: 90000,
    trace: "retain-on-failure",
    launchOptions: {
      executablePath: resolveBrowserExecutable(),
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `bun run dev:e2e --port ${e2ePort}`,
    url: `${e2eOrigin}/login`,
    reuseExistingServer: false,
    timeout: 120000,
  },
});
