import { expect, test } from "@playwright/test";
import { basePort, origin, primaryPort, thinURL } from "./test-servers";

test("lane selection accepts only a local pair of unprivileged ports", () => {
  expect(basePort(undefined)).toBe(8765);
  for (const port of [1024, 19810, 65534]) expect(basePort(String(port))).toBe(port);
  for (const bad of ["", "0", "1023", "65535", "65536", "01234", " 8765", "8765.0", "1e4", "8765;exit", "localhost:8765"])
    expect(() => basePort(bad)).toThrow(/PW_BASE_PORT/);
});

test("both lane backends use synthetic demo data and no live providers", async ({ request, baseURL }) => {
  expect(baseURL).toBe(origin(primaryPort));
  const counts: number[] = [];
  for (const url of [baseURL!, thinURL]) {
    const health = await request.get(url + "/api/health");
    expect(await health.json()).toMatchObject({ ok: true, ai: false, plaid: false, plaid_env: "sandbox" });
    expect(await (await request.get(url + "/api/billing/status")).json()).toMatchObject({ enabled: false });
    const overview = await request.post(url + "/api/overview", { data: { source: "demo", persona_id: "maya" } });
    expect(overview.ok()).toBeTruthy();
    const data = await overview.json();
    expect(data.source.kind).toBe("demo");
    counts.push(data.transactions.length);
  }
  expect(counts[1]).toBeGreaterThan(0);
  expect(counts[0]).toBeGreaterThan(counts[1]);
});
