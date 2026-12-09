/**
 * Cloudflare Workers Entry Point — Native Web Fetch Router
 *
 * Avoids Express 4 / body-parser / iconv-lite (`require_streams`) compatibility errors
 * on Cloudflare Workers while sharing the exact same domainEngine, storage, and MongoClient layers.
 */

import { connectDB, getMongoStatus } from './config/db.js';
import {
  buildLiveDeals,
  checkDomainAvailability,
  checkSpaceshipAvailability,
  engineCache,
  fetchAllLiveVendorPricing,
  fetchDynadotPricing,
  fetchFxRates,
  fetchNamecomPricing,
  fetchPorkbunPricing,
  fetchSpaceshipPricing,
  inspectDomainDetails,
  syncPricesWithGemini
} from './services/domainEngine.js';
import {
  addCartDomains,
  clearCartDomains,
  deleteScanHistory,
  getCartDomains,
  getPreferences,
  getScanHistory,
  removeCartDomain,
  savePreferences,
  saveScanHistory
} from './services/storage.js';

const DOMAIN_REGEX = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

const SECRET_KEYS = [
  'ALLOWED_ORIGIN',
  'GEMINI_API_KEY',
  'DYNADOT_API_KEY',
  'SPACESHIP_API_KEY',
  'SPACESHIP_API_SECRET',
  'NAMECOM_USERNAME',
  'NAMECOM_API_TOKEN'
];

function getCorsHeaders(request) {
  const raw = String(process.env.ALLOWED_ORIGIN || '*').trim();
  const origin = request.headers.get('Origin') || '';
  let allowOrigin = '*';

  if (raw && raw !== '*') {
    const allowlist = raw.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
    const cleanOrigin = origin.replace(/\/+$/, '');
    if (cleanOrigin && (allowlist.includes(cleanOrigin) || cleanOrigin.endsWith('.pages.dev') || cleanOrigin.endsWith('.workers.dev'))) {
      allowOrigin = origin;
    } else if (allowlist[0]) {
      allowOrigin = allowlist[0];
    }
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-gemini-api-key'
  };
}

function jsonResponse(request, status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...getCorsHeaders(request)
    }
  });
}

async function readJsonBody(request) {
  try {
    const text = await request.text();
    return text ? JSON.parse(text) : {};
  } catch {
    return null;
  }
}

async function hydrateWorkerEnv(env = {}) {
  for (const key of SECRET_KEYS) {
    if (env?.[key] && !process.env[key]) {
      process.env[key] = String(env[key]);
    }
  }
  if (env?.MONGODB_URI) {
    process.env.MONGODB_URI = String(env.MONGODB_URI);
    await connectDB(String(env.MONGODB_URI));
  } else if (env?.DISABLE_MONGO === 'true' || !process.env.MONGODB_URI) {
    process.env.DISABLE_MONGO = 'true';
  }
}

export async function handleWorkerRequest(request, env = {}) {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;
  const method = request.method.toUpperCase();

  if (!pathname.startsWith('/api')) {
    if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  }

  await hydrateWorkerEnv(env);

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(request) });
  }

  try {
    if (pathname === '/api/health' && method === 'GET') {
      return jsonResponse(request, 200, {
        ok: true,
        service: 'TLDScout MERN',
        version: '2.0.0',
        runtime: 'cloudflare-worker',
        storage: getMongoStatus(),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        vendorsConfigured: {
          porkbun: true,
          dynadot: Boolean(process.env.DYNADOT_API_KEY),
          namecom: Boolean(process.env.NAMECOM_USERNAME && process.env.NAMECOM_API_TOKEN),
          spaceship: Boolean(process.env.SPACESHIP_API_KEY && process.env.SPACESHIP_API_SECRET)
        },
        cacheEntries: engineCache.stats()
      });
    }

    if (pathname === '/api/domains/check' && method === 'GET') {
      const domain = String(searchParams.get('domain') || '').trim().toLowerCase();
      if (!DOMAIN_REGEX.test(domain)) {
        return jsonResponse(request, 400, { ok: false, error: 'Invalid domain parameter' });
      }
      return jsonResponse(request, 200, await checkDomainAvailability(domain));
    }

    if (pathname === '/api/domains/inspect' && method === 'GET') {
      const domain = String(searchParams.get('domain') || '').trim().toLowerCase();
      if (!DOMAIN_REGEX.test(domain)) {
        return jsonResponse(request, 400, { ok: false, error: 'Invalid domain parameter' });
      }
      return jsonResponse(request, 200, await inspectDomainDetails(domain));
    }

    if (pathname === '/api/pricing/porkbun' && method === 'GET') {
      const data = await fetchPorkbunPricing();
      return jsonResponse(request, data.ok ? 200 : 502, data);
    }

    if (pathname === '/api/pricing/dynadot' && method === 'GET') {
      const data = await fetchDynadotPricing();
      return jsonResponse(request, data.ok ? 200 : data.configured ? 502 : 400, data);
    }

    if (pathname === '/api/pricing/namecom' && method === 'GET') {
      const data = await fetchNamecomPricing();
      return jsonResponse(request, data.ok ? 200 : data.configured ? 502 : 400, data);
    }

    if (pathname === '/api/pricing/spaceship' && method === 'GET') {
      const data = await fetchSpaceshipPricing();
      return jsonResponse(request, data.ok ? 200 : data.configured ? 502 : 400, data);
    }

    if (pathname === '/api/pricing/live' && method === 'GET') {
      return jsonResponse(request, 200, await fetchAllLiveVendorPricing());
    }

    if (pathname === '/api/pricing/fx' && method === 'GET') {
      const data = await fetchFxRates();
      return jsonResponse(request, data.ok ? 200 : 502, data);
    }

    if (pathname === '/api/deals' && method === 'GET') {
      const extFilter = String(searchParams.get('ext') || '').trim().toLowerCase();
      const vendorFilter = String(searchParams.get('vendor') || '').trim().toLowerCase();
      let deals = await buildLiveDeals();
      if (extFilter && extFilter !== 'all') {
        deals = deals.filter((d) => d.extensions.includes(extFilter));
      }
      if (vendorFilter && vendorFilter !== 'all') {
        deals = deals.filter((d) => d.vendorId === vendorFilter);
      }
      deals.sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime());
      return jsonResponse(request, 200, { ok: true, count: deals.length, deals });
    }

    if (pathname === '/api/domains/spaceship' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse(request, 400, { ok: false, error: 'Invalid JSON body' });
      const domains = Array.isArray(body.domains) ? body.domains : [];
      const data = await checkSpaceshipAvailability(domains);
      return jsonResponse(request, data.ok ? 200 : data.configured ? 502 : 400, data);
    }

    if (pathname === '/api/pricing/sync' && method === 'POST') {
      const apiKey = String(request.headers.get('x-gemini-api-key') || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        return jsonResponse(request, 400, {
          ok: false,
          error: 'GEMINI_API_KEY not configured. Set GEMINI_API_KEY in Worker secrets to enable Search Grounding.'
        });
      }
      const body = await readJsonBody(request);
      if (!body) return jsonResponse(request, 400, { ok: false, error: 'Invalid JSON body' });
      const tlds = Array.isArray(body.tlds)
        ? body.tlds.filter((t) => typeof t === 'string' && t.startsWith('.')).slice(0, 5)
        : [];
      const vendorIds = Array.isArray(body.vendorIds) ? body.vendorIds.slice(0, 20) : [];
      if (tlds.length === 0) {
        return jsonResponse(request, 400, { ok: false, error: 'No valid TLDs provided' });
      }
      const result = await syncPricesWithGemini({ tlds, vendorIds, apiKey });
      return jsonResponse(request, result.status || (result.ok ? 200 : 502), result);
    }

    /* Cart Routes */
    if (pathname === '/api/cart' && method === 'GET') {
      return jsonResponse(request, 200, { ok: true, items: await getCartDomains() });
    }
    if (pathname === '/api/cart' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse(request, 400, { ok: false, error: 'Invalid JSON body' });
      const domains = Array.isArray(body.domains) ? body.domains : body.domain ? [body.domain] : [];
      const valid = domains.filter((d) => DOMAIN_REGEX.test(String(d || '').trim()));
      if (valid.length === 0) {
        return jsonResponse(request, 400, { ok: false, error: 'Provide at least one valid domain' });
      }
      return jsonResponse(request, 201, { ok: true, items: await addCartDomains(valid) });
    }
    if (pathname === '/api/cart' && method === 'DELETE') {
      return jsonResponse(request, 200, { ok: true, items: await clearCartDomains() });
    }
    if (pathname.startsWith('/api/cart/') && method === 'DELETE') {
      const domain = decodeURIComponent(pathname.slice('/api/cart/'.length));
      return jsonResponse(request, 200, { ok: true, items: await removeCartDomain(domain) });
    }

    /* History Routes */
    if (pathname === '/api/history' && method === 'GET') {
      return jsonResponse(request, 200, { ok: true, items: await getScanHistory(25) });
    }
    if (pathname === '/api/history' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body || !Array.isArray(body.domains) || body.domains.length === 0) {
        return jsonResponse(request, 400, { ok: false, error: 'domains array is required' });
      }
      return jsonResponse(request, 201, { ok: true, item: await saveScanHistory(body) });
    }
    if (pathname.startsWith('/api/history/') && method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/history/'.length));
      return jsonResponse(request, 200, { ok: true, items: await deleteScanHistory(id) });
    }

    /* Preferences Routes */
    if (pathname === '/api/preferences' && method === 'GET') {
      return jsonResponse(request, 200, { ok: true, preferences: await getPreferences() });
    }
    if (pathname === '/api/preferences' && method === 'PUT') {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse(request, 400, { ok: false, error: 'Invalid JSON body' });
      return jsonResponse(request, 200, { ok: true, preferences: await savePreferences(body) });
    }

    return jsonResponse(request, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    return jsonResponse(request, 500, { ok: false, error: err?.message || 'Internal server error' });
  }
}

export default {
  fetch: handleWorkerRequest
};
