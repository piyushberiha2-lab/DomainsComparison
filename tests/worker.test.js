import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { handleWorkerRequest } from '../server/worker.js';

let tempDir;

test.before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tldscout-worker-test-'));
  process.env.DISABLE_MONGO = 'true';
  process.env.FALLBACK_DB_PATH = path.join(tempDir, 'db.json');
});

test.after(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('Worker /api/health returns cloudflare-worker runtime and CORS headers', async () => {
  const req = new Request('https://domainscomparison.example.workers.dev/api/health');
  const res = await handleWorkerRequest(req, { DISABLE_MONGO: 'true' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.runtime, 'cloudflare-worker');
});

test('Worker handles OPTIONS CORS preflight and delegates non-API paths to ASSETS', async () => {
  const optReq = new Request('https://domainscomparison.example.workers.dev/api/deals', { method: 'OPTIONS' });
  const optRes = await handleWorkerRequest(optReq, { DISABLE_MONGO: 'true' });
  assert.equal(optRes.status, 204);

  const assetReq = new Request('https://domainscomparison.example.workers.dev/');
  const assetRes = await handleWorkerRequest(assetReq, {
    ASSETS: {
      fetch: async () => new Response('<html>SPA</html>', { status: 200 })
    }
  });
  assert.equal(assetRes.status, 200);
  assert.equal(await assetRes.text(), '<html>SPA</html>');
});

test('Worker cart and deals endpoints operate cleanly via native Fetch Request/Response', async () => {
  const addReq = new Request('https://domainscomparison.example.workers.dev/api/cart', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domains: ['worker-test.com'] })
  });
  const addRes = await handleWorkerRequest(addReq, { DISABLE_MONGO: 'true' });
  assert.equal(addRes.status, 201);
  const addData = await addRes.json();
  assert.ok(addData.items.some((i) => i.domain === 'worker-test.com'));

  const dealsReq = new Request('https://domainscomparison.example.workers.dev/api/deals?ext=.com');
  const dealsRes = await handleWorkerRequest(dealsReq, { DISABLE_MONGO: 'true' });
  assert.equal(dealsRes.status, 200);
  const dealsData = await dealsRes.json();
  assert.equal(dealsData.ok, true);
  assert.ok(dealsData.deals.every((d) => d.extensions.includes('.com')));
});
