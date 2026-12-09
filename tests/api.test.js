import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

let server;
let baseUrl;
let tempDir;

test.before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tldscout-test-'));
  process.env.DISABLE_MONGO = 'true';
  process.env.FALLBACK_DB_PATH = path.join(tempDir, 'db.json');

  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('GET /api/health returns service metadata and storage fallback mode', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.storage.mode, 'fallback');
});

test('Cart API supports add, list, remove, and clear', async () => {
  let res = await fetch(`${baseUrl}/api/cart`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domains: ['example.com', 'sample.dev'] })
  });
  assert.equal(res.status, 201);
  let data = await res.json();
  assert.equal(data.items.length, 2);

  res = await fetch(`${baseUrl}/api/cart/example.com`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  data = await res.json();
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].domain, 'sample.dev');

  res = await fetch(`${baseUrl}/api/cart`, { method: 'DELETE' });
  assert.equal(res.status, 200);
  data = await res.json();
  assert.equal(data.items.length, 0);
});

test('History & Preferences APIs persist and return updates', async () => {
  const histRes = await fetch(`${baseUrl}/api/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Test Scan',
      domains: [{ domain: 'brand.com', tld: '.com', status: 'available', confidence: 'verified', sourceLabel: 'RDAP 404 Verified' }]
    })
  });
  assert.equal(histRes.status, 201);
  const histJson = await histRes.json();
  assert.equal(histJson.item.availableCount, 1);

  const prefRes = await fetch(`${baseUrl}/api/preferences`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ theme: 'dark', currency: 'INR', rankMode: 'tco3', concurrency: 8 })
  });
  assert.equal(prefRes.status, 200);
  const prefJson = await prefRes.json();
  assert.equal(prefJson.preferences.currency, 'INR');
  assert.equal(prefJson.preferences.theme, 'dark');
});

test('Validation rejects malformed domain check & unconfigured Gemini sync', async () => {
  const checkRes = await fetch(`${baseUrl}/api/domains/check?domain=not_a_valid_domain`);
  assert.equal(checkRes.status, 400);

  const syncRes = await fetch(`${baseUrl}/api/pricing/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tlds: ['.com'], vendorIds: ['spaceship'] })
  });
  assert.equal(syncRes.status, 400);
});

test('GET /api/deals returns sorted offers and supports extension and vendor filtering', async () => {
  const resAll = await fetch(`${baseUrl}/api/deals`);
  assert.equal(resAll.status, 200);
  const allData = await resAll.json();
  assert.equal(allData.ok, true);
  assert.ok(allData.deals.length >= 10);

  const resIn = await fetch(`${baseUrl}/api/deals?ext=.in`);
  const inData = await resIn.json();
  assert.ok(inData.deals.every((d) => d.extensions.includes('.in')));

  const resSp = await fetch(`${baseUrl}/api/deals?vendor=spaceship`);
  const spData = await resSp.json();
  assert.ok(spData.deals.every((d) => d.vendorId === 'spaceship'));
});

test('GET /api/health reports vendorsConfigured booleans and /api/pricing/namecom validates missing username', async () => {
  const prevUser = process.env.NAMECOM_USERNAME;
  const prevToken = process.env.NAMECOM_API_TOKEN;
  const prevSpKey = process.env.SPACESHIP_API_KEY;
  const prevSpSec = process.env.SPACESHIP_API_SECRET;
  try {
    process.env.NAMECOM_USERNAME = '';
    process.env.NAMECOM_API_TOKEN = 'test-token';
    process.env.SPACESHIP_API_KEY = 'test-key';
    process.env.SPACESHIP_API_SECRET = '';

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthData = await healthRes.json();
    assert.equal(healthData.vendorsConfigured.porkbun, true);
    assert.equal(healthData.vendorsConfigured.namecom, false);
    assert.equal(healthData.vendorsConfigured.spaceship, false);

    const nmRes = await fetch(`${baseUrl}/api/pricing/namecom`);
    assert.equal(nmRes.status, 400);
    const nmJson = await nmRes.json();
    assert.equal(nmJson.missing, 'NAMECOM_USERNAME');

    const spRes = await fetch(`${baseUrl}/api/domains/spaceship`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domains: ['example.com'] })
    });
    assert.equal(spRes.status, 400);
    const spJson = await spRes.json();
    assert.equal(spJson.missing, 'SPACESHIP_API_SECRET');
  } finally {
    process.env.NAMECOM_USERNAME = prevUser ?? '';
    process.env.NAMECOM_API_TOKEN = prevToken ?? '';
    process.env.SPACESHIP_API_KEY = prevSpKey ?? '';
    process.env.SPACESHIP_API_SECRET = prevSpSec ?? '';
  }
});
