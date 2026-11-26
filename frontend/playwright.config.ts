import { defineConfig } from "@playwright/test";

// Runs against the real FastAPI app serving the built frontend: `npm run build` first.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:8765",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [
    {
      command: "if [ -x .venv/bin/python ]; then PY=.venv/bin/python; elif [ -x .venv/bin/python3.13 ]; then PY=.venv/bin/python3.13; else PY=python3; fi; $PY -m uvicorn plainsight.app:app --port 8765",
      cwd: "../backend",
      url: "http://localhost:8765/api/health",
      reuseExistingServer: false,
      env: { PLAINSIGHT_LLM_API_KEY: "", DEEPSEEK_API_KEY: "", PLAID_CLIENT_ID: "", PLAID_SECRET: "", PLAINSIGHT_SEAL_KEY: "e2e-only", PLAINSIGHT_DATABASE_URL: `sqlite:///${process.env.TMPDIR || "/tmp"}/plainsight-e2e-${Date.now()}.db` },
    },
    {
      // A second copy with the demo history cut to what a first bank link returns; thin-data states run against it.
      command: "if [ -x .venv/bin/python ]; then PY=.venv/bin/python; elif [ -x .venv/bin/python3.13 ]; then PY=.venv/bin/python3.13; else PY=python3; fi; PLAINSIGHT_DEMO_HISTORY_DAYS=35 $PY -m uvicorn plainsight.app:app --port 8766",
      cwd: "../backend",
      url: "http://localhost:8766/api/health",
      reuseExistingServer: false,
      env: { PLAINSIGHT_LLM_API_KEY: "", DEEPSEEK_API_KEY: "", PLAID_CLIENT_ID: "", PLAID_SECRET: "", PLAINSIGHT_SEAL_KEY: "e2e-only", PLAINSIGHT_DATABASE_URL: `sqlite:///${process.env.TMPDIR || "/tmp"}/plainsight-e2e-thin-${Date.now()}.db` },
    },
  ],
});
