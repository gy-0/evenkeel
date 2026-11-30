import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { origin, primaryPort } from "./e2e/test-servers";

// Each process serves this worktree's build with its own DB, even when lanes start simultaneously.
function server(port: number, thin: boolean) {
  return {
    command: 'if [ -x .venv/bin/python ]; then PY=.venv/bin/python; elif [ -x .venv/bin/python3.13 ]; then PY=.venv/bin/python3.13; else PY=python3; fi; exec "$PY" -m uvicorn plainsight.app:app --host 127.0.0.1 --port "$PW_SERVER_PORT"',
    cwd: "../backend",
    url: origin(port) + "/api/health",
    reuseExistingServer: false,
    env: {
      PW_SERVER_PORT: String(port),
      PLAINSIGHT_STATIC: fileURLToPath(new URL("./dist", import.meta.url)),
      PLAINSIGHT_DATABASE_URL: "sqlite:///" + join(tmpdir(), `plainsight-e2e-${port}-${randomUUID()}.db`),
      PLAINSIGHT_ALLOW_SQLITE: "1", PLAINSIGHT_SEAL_KEY: "e2e-only", PLAINSIGHT_DEMO_HISTORY_DAYS: thin ? "35" : "",
      PLAINSIGHT_LLM_API_KEY: "", DEEPSEEK_API_KEY: "", PLAID_ENV: "sandbox", PLAID_CLIENT_ID: "", PLAID_SECRET: "",
      DODO_PAYMENTS_ENV: "test", DODO_PAYMENTS_API_KEY: "", DODO_PAYMENTS_WEBHOOK_KEY: "", DODO_PRODUCT_MONTHLY: "", DODO_PRODUCT_YEARLY: "",
      PLAINSIGHT_PLUS_USERS: "", PLAINSIGHT_OWNER_KEY: "", PLAINSIGHT_OPERATOR_IDS: "", CRON_SECRET: "", PLAINSIGHT_VAPID_PRIVATE: "",
    },
  };
}

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  // Two specs read exact rendered geometry and intercept the close response; under CI's parallel
  // load they flake on timing, not on behaviour. Assertions stay strict — the retry reruns the
  // whole test, it never weakens one. Locally they stay single-shot so a real regression fails fast.
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: origin(primaryPort),
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [server(primaryPort, false), server(primaryPort + 1, true)],
});
