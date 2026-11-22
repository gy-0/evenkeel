import { defineConfig } from "@playwright/test";

// Runs against the real FastAPI app serving the built frontend: `npm run build` first.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: {
    baseURL: "http://127.0.0.1:8765",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: "python3 -m uvicorn plainsight.app:app --port 8765",
    cwd: "../backend",
    url: "http://127.0.0.1:8765/api/health",
    reuseExistingServer: false,
    env: { PLAINSIGHT_LLM_API_KEY: "", DEEPSEEK_API_KEY: "", PLAID_CLIENT_ID: "", PLAID_SECRET: "" },
  },
});
