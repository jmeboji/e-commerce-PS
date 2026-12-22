import { defineConfig, devices } from "@playwright/test";

// The browser tests drive the real shop (3000) and admin app (3001) against
// the real services, so they share databases and queues. One test at a time.
//
// Locally they reuse whatever is already running (and start the rest);
// in CI everything starts fresh. Either way, tests only create and delete
// their own products and accounts: real stock is never ordered.
const isCI = !!process.env.CI;

// Services run from source with tsx; the two Next apps need a production
// build first (CI builds them; locally run `pnpm build` in apps/web and
// apps/admin, or have them running already).
const service = (name: string, port: number) => ({
  command: `pnpm --dir ../services/${name} exec tsx src/index.ts`,
  url: `http://localhost:${port}/health`,
  reuseExistingServer: !isCI,
  timeout: 60_000,
});

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: isCI ? 1 : 0,
  // Locally the tests share the machine with seven servers, two workers and
  // the installed Chrome, which can take a minute to start on a modest
  // laptop; CI's bundled Chromium starts in seconds, so it gets tighter
  // limits where slowness would mean a real problem.
  timeout: isCI ? 90_000 : 180_000,
  expect: { timeout: isCI ? 15_000 : 30_000 },
  forbidOnly: isCI,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./global-setup.ts",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      // Playwright's bundled Chromium doesn't support older macOS (e.g. 13);
      // locally use the installed Google Chrome instead.
      use: { ...devices["Desktop Chrome"], ...(isCI ? {} : { channel: "chrome" }) },
    },
  ],
  webServer: [
    service("users", 4001),
    service("products", 4002),
    service("cart", 4003),
    service("orders", 4004),
    service("inventory", 4005),
    { command: "pnpm --dir ../apps/web start", url: "http://localhost:3000", reuseExistingServer: !isCI, timeout: 60_000 },
    { command: "pnpm --dir ../apps/admin start", url: "http://localhost:3001/login", reuseExistingServer: !isCI, timeout: 60_000 },
  ],
});
