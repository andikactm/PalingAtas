import { defineConfig } from "@playwright/test";
const connected =
  process.env.E2E_CONNECTED === "true" ||
  process.env.E2E_GUEST_CLOUD === "true";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://localhost:3317",
    headless: true,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 3317",
    url: "http://localhost:3317",
    reuseExistingServer: false,
    env: {
      DEMO_MODE: connected ? "false" : "true",
      PAYMENT_PROVIDER: connected ? "mock" : "midtrans",
      ...(!connected
        ? {
            NEXT_PUBLIC_SUPABASE_URL: "",
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
            SUPABASE_SERVICE_ROLE_KEY: "",
          }
        : {}),
      NEXT_PUBLIC_APP_URL: "http://localhost:3317",
    },
    timeout: 120000,
  },
  reporter: "list",
});
