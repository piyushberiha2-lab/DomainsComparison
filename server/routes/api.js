import express from 'express';
import { getMongoStatus } from '../config/db.js';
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
} from '../services/domainEngine.js';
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
} from '../services/storage.js';

const DOMAIN_REGEX = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export const apiRouter = express.Router();

apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'TLDScout MERN',
    version: '2.0.0',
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
});

apiRouter.get('/domains/check', async (req, res, next) => {
  try {
    const domain = String(req.query.domain || '').trim().toLowerCase();
    if (!DOMAIN_REGEX.test(domain)) {
      return res.status(400).json({ ok: false, error: 'Invalid domain parameter' });
    }
    const result = await checkDomainAvailability(domain);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/domains/inspect', async (req, res, next) => {
  try {
    const domain = String(req.query.domain || '').trim().toLowerCase();
    if (!DOMAIN_REGEX.test(domain)) {
      return res.status(400).json({ ok: false, error: 'Invalid domain parameter' });
    }
    const result = await inspectDomainDetails(domain);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/pricing/porkbun', async (_req, res, next) => {
  try {
    const data = await fetchPorkbunPricing();
    res.status(data.ok ? 200 : 502).json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/pricing/dynadot', async (_req, res, next) => {
  try {
    const data = await fetchDynadotPricing();
    res.status(data.ok ? 200 : data.configured ? 502 : 400).json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/pricing/namecom', async (_req, res, next) => {
  try {
    const data = await fetchNamecomPricing();
    res.status(data.ok ? 200 : data.configured ? 502 : 400).json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/pricing/spaceship', async (_req, res, next) => {
  try {
    const data = await fetchSpaceshipPricing();
    res.status(data.ok ? 200 : data.configured ? 502 : 400).json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/pricing/live', async (_req, res, next) => {
  try {
    const data = await fetchAllLiveVendorPricing();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/domains/spaceship', async (req, res, next) => {
  try {
    const domains = Array.isArray(req.body?.domains) ? req.body.domains : [];
    const data = await checkSpaceshipAvailability(domains);
    res.status(data.ok ? 200 : data.configured ? 502 : 400).json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/pricing/fx', async (_req, res, next) => {
  try {
    const data = await fetchFxRates();
    res.status(data.ok ? 200 : 502).json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/deals', async (req, res, next) => {
  try {
    const extFilter = String(req.query.ext || '').trim().toLowerCase();
    const vendorFilter = String(req.query.vendor || '').trim().toLowerCase();
    let deals = await buildLiveDeals();

    if (extFilter && extFilter !== 'all') {
      deals = deals.filter((d) => d.extensions.includes(extFilter));
    }
    if (vendorFilter && vendorFilter !== 'all') {
      deals = deals.filter((d) => d.vendorId === vendorFilter);
    }

    deals.sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime());
    res.json({ ok: true, count: deals.length, deals });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/pricing/sync', async (req, res, next) => {
  try {
    const apiKey = String(req.headers['x-gemini-api-key'] || process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: 'GEMINI_API_KEY not configured. Add one in Settings or .env to enable Search Grounding.'
      });
    }

    const tlds = Array.isArray(req.body?.tlds)
      ? req.body.tlds.filter((t) => typeof t === 'string' && t.startsWith('.')).slice(0, 5)
      : [];
    const vendorIds = Array.isArray(req.body?.vendorIds) ? req.body.vendorIds.slice(0, 20) : [];

    if (tlds.length === 0) {
      return res.status(400).json({ ok: false, error: 'No valid TLDs provided' });
    }

    const result = await syncPricesWithGemini({ tlds, vendorIds, apiKey });
    res.status(result.status || (result.ok ? 200 : 502)).json(result);
  } catch (err) {
    next(err);
  }
});

/* MongoDB / Storage-Backed Split Cart Routes */
apiRouter.get('/cart', async (_req, res, next) => {
  try {
    const items = await getCartDomains();
    res.json({ ok: true, items });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/cart', async (req, res, next) => {
  try {
    const domains = Array.isArray(req.body?.domains)
      ? req.body.domains
      : req.body?.domain
      ? [req.body.domain]
      : [];
    const valid = domains.filter((d) => DOMAIN_REGEX.test(String(d || '').trim()));
    if (valid.length === 0) {
      return res.status(400).json({ ok: false, error: 'Provide at least one valid domain' });
    }
    const items = await addCartDomains(valid);
    res.status(201).json({ ok: true, items });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/cart/:domain', async (req, res, next) => {
  try {
    const items = await removeCartDomain(req.params.domain);
    res.json({ ok: true, items });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/cart', async (_req, res, next) => {
  try {
    const items = await clearCartDomains();
    res.json({ ok: true, items });
  } catch (err) {
    next(err);
  }
});

/* MongoDB / Storage-Backed Scan History Routes */
apiRouter.get('/history', async (_req, res, next) => {
  try {
    const items = await getScanHistory(25);
    res.json({ ok: true, items });
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/history', async (req, res, next) => {
  try {
    if (!Array.isArray(req.body?.domains) || req.body.domains.length === 0) {
      return res.status(400).json({ ok: false, error: 'domains array is required' });
    }
    const item = await saveScanHistory(req.body);
    res.status(201).json({ ok: true, item });
  } catch (err) {
    next(err);
  }
});

apiRouter.delete('/history/:id', async (req, res, next) => {
  try {
    const items = await deleteScanHistory(req.params.id);
    res.json({ ok: true, items });
  } catch (err) {
    next(err);
  }
});

/* MongoDB / Storage-Backed User Preferences Routes */
apiRouter.get('/preferences', async (_req, res, next) => {
  try {
    const preferences = await getPreferences();
    res.json({ ok: true, preferences });
  } catch (err) {
    next(err);
  }
});

apiRouter.put('/preferences', async (req, res, next) => {
  try {
    const preferences = await savePreferences(req.body || {});
    res.json({ ok: true, preferences });
  } catch (err) {
    next(err);
  }
});
