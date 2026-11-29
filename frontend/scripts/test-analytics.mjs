// Exercise the shipped Vite module with both sinks enabled, without a network or browser account.
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { build } from 'vite';

const bundle = await build({ configFile: false, logLevel: 'silent',
  define: { 'import.meta.env.VITE_POSTHOG_KEY': JSON.stringify('test'), 'import.meta.env.VITE_POSTHOG_HOST': JSON.stringify('https://collector.invalid') },
  build: { write: false, minify: false, lib: { entry: 'src/analytics.ts', name: 'telemetry', formats: ['iife'] } },
});
const code = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;
function runtime(navigator) {
  const calls = [], listeners = {};
  const env = { navigator, document: { documentElement: { lang: 'zh-CN' } }, crypto,
    window: { location: { href: 'https://example.invalid/private/member-id' }, addEventListener: (k, fn) => { listeners[k] = fn; } },
    fetch: async (url, init) => { calls.push({ url, ...init }); } };
  runInNewContext(code, env);
  return { api: env.telemetry, calls, listeners };
}

test('privacy signals suppress both sinks, including errors', () => {
  for (const n of [{ globalPrivacyControl: true }, { doNotTrack: '1' }]) {
    const { api, calls, listeners } = runtime(n);
    api.track('sample_open'); api.reportErrors();
    assert.equal(calls.length, 0); assert.deepEqual(listeners, {});
  }
});

test('only closed names and language leave the page; no cookies, referrer, sensitive props or error details', () => {
  const n = {}, { api, calls, listeners } = runtime(n);
  api.track('not-an-event'); assert.equal(calls.length, 0);
  api.track('member_close_download', { yearly: 123456, account: 'private-id' });
  api.reportErrors(); listeners.error(new Error('private-error')); listeners.unhandledrejection({ reason: 'private-reason' });
  assert.equal(calls.length, 4);
  assert.equal(calls[0].url, '/api/funnel');
  assert.deepEqual(JSON.parse(calls[0].body), { event: 'member_close_download', lang: 'zh' });
  assert.deepEqual(calls.slice(1).map(c => JSON.parse(c.body).event), ['member_close_download', 'client_error', 'client_rejection']);
  assert.equal(new Set(calls.slice(1).map(c => JSON.parse(c.body).distinct_id)).size, 3);
  for (const c of calls) { assert.equal(c.credentials, 'omit'); assert.equal(c.referrerPolicy, 'no-referrer'); }
  assert.doesNotMatch(JSON.stringify(calls), /private|123456|member-id|stacktrace|current_url/);
  n.globalPrivacyControl = true;
  listeners.error(); api.track('sample_download'); assert.equal(calls.length, 4);
});
