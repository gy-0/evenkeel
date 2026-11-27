import { expect, test } from "@playwright/test";

// AI assistants read /llms.txt to learn what a site is; it must be served as plain text, not the app shell.
test("llms.txt describes Plainsight for AI agents", async ({ request }) => {
  const r = await request.get("/llms.txt");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("text/plain");
  const body = await r.text();
  expect(body).toMatch(/^# Plainsight/);
  expect(body).toContain("safe to spend");
  expect(body).not.toMatch(/ChatGPT|OpenAI|DeepSeek|Copilot|Perplexity|Grok/);   // no AI vendor or competitor names
});
