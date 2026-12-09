import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getDb, isMongoConnected } from '../config/db.js';
import { extractTld } from '../../shared/parser.js';

let defaultDbFile = '';
try {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  defaultDbFile = path.join(__dirname, '..', 'data', 'db.json');
} catch {
  defaultDbFile = '';
}

const memoryStore = { cart: [], history: [], preferences: null };

function getFallbackPath() {
  return process.env.FALLBACK_DB_PATH || defaultDbFile;
}

async function readLocalStore() {
  const filePath = getFallbackPath();
  if (!filePath) return memoryStore;
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      cart: Array.isArray(parsed.cart) ? parsed.cart : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      preferences: parsed.preferences || null
    };
  } catch {
    return memoryStore;
  }
}

async function writeLocalStore(data) {
  memoryStore.cart = data.cart;
  memoryStore.history = data.history;
  memoryStore.preferences = data.preferences;

  const filePath = getFallbackPath();
  if (!filePath) return;
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // In edge runtimes (e.g. Cloudflare Workers without fs write access), keep in-memory state
  }
}

/**
 * Cart Repository (MongoDB native driver + resilient fallback)
 */
export async function getCartDomains() {
  if (isMongoConnected()) {
    return getDb().collection('saveddomains').find({}).sort({ createdAt: -1 }).toArray();
  }
  const store = await readLocalStore();
  return store.cart;
}

export async function addCartDomains(domains = []) {
  const normalized = domains
    .map((d) => String(d || '').toLowerCase().trim())
    .filter(Boolean);

  if (normalized.length === 0) return getCartDomains();

  if (isMongoConnected()) {
    const now = new Date();
    const ops = normalized.map((domain) => ({
      updateOne: {
        filter: { domain },
        update: {
          $setOnInsert: {
            domain,
            tld: extractTld(domain),
            preferredRegistrar: '',
            notes: '',
            createdAt: now
          },
          $set: { updatedAt: now }
        },
        upsert: true
      }
    }));
    await getDb().collection('saveddomains').bulkWrite(ops);
    return getCartDomains();
  }

  const store = await readLocalStore();
  const existingSet = new Set(store.cart.map((c) => c.domain));
  for (const domain of normalized) {
    if (!existingSet.has(domain)) {
      store.cart.unshift({
        _id: crypto.randomUUID(),
        domain,
        tld: extractTld(domain),
        preferredRegistrar: '',
        notes: '',
        createdAt: new Date().toISOString()
      });
      existingSet.add(domain);
    }
  }
  await writeLocalStore(store);
  return store.cart;
}

export async function removeCartDomain(domain) {
  const target = String(domain || '').toLowerCase().trim();
  if (isMongoConnected()) {
    await getDb().collection('saveddomains').deleteOne({ domain: target });
    return getCartDomains();
  }
  const store = await readLocalStore();
  store.cart = store.cart.filter((item) => item.domain !== target);
  await writeLocalStore(store);
  return store.cart;
}

export async function clearCartDomains() {
  if (isMongoConnected()) {
    await getDb().collection('saveddomains').deleteMany({});
    return [];
  }
  const store = await readLocalStore();
  store.cart = [];
  await writeLocalStore(store);
  return [];
}

/**
 * Scan History Repository
 */
export async function getScanHistory(limit = 20) {
  if (isMongoConnected()) {
    return getDb().collection('scanhistories').find({}).sort({ createdAt: -1 }).limit(limit).toArray();
  }
  const store = await readLocalStore();
  return store.history.slice(0, limit);
}

export async function saveScanHistory(entry) {
  const domains = Array.isArray(entry.domains) ? entry.domains.slice(0, 250) : [];
  const availableCount = domains.filter((d) => d.status === 'available').length;
  const takenCount = domains.filter((d) => d.status === 'taken').length;

  const doc = {
    title: String(entry.title || `Scan (${domains.length} domains)`).slice(0, 120),
    domainsCount: domains.length,
    availableCount,
    takenCount,
    domains,
    createdAt: new Date()
  };

  if (isMongoConnected()) {
    const res = await getDb().collection('scanhistories').insertOne(doc);
    return { _id: res.insertedId, ...doc };
  }

  const store = await readLocalStore();
  const item = {
    _id: crypto.randomUUID(),
    ...doc,
    createdAt: doc.createdAt.toISOString()
  };
  store.history.unshift(item);
  store.history = store.history.slice(0, 30);
  await writeLocalStore(store);
  return item;
}

export async function deleteScanHistory(id) {
  if (isMongoConnected()) {
    const { ObjectId } = await import('mongodb');
    const filter = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    await getDb().collection('scanhistories').deleteOne(filter);
    return getScanHistory();
  }
  const store = await readLocalStore();
  store.history = store.history.filter((h) => h._id !== id);
  await writeLocalStore(store);
  return store.history;
}

/**
 * User Preferences Repository
 */
export async function getPreferences() {
  if (isMongoConnected()) {
    return getDb().collection('userpreferences').findOne({ profileKey: 'default' });
  }
  const store = await readLocalStore();
  return store.preferences;
}

export async function savePreferences(prefs) {
  const clean = {
    profileKey: 'default',
    theme: prefs.theme === 'dark' ? 'dark' : 'light',
    currency: String(prefs.currency || 'USD'),
    rankMode: String(prefs.rankMode || 'firstYear'),
    includeConditionalPromos: Boolean(prefs.includeConditionalPromos),
    expandFullDomains: Boolean(prefs.expandFullDomains),
    concurrency: Math.min(10, Math.max(2, Number(prefs.concurrency || 6))),
    enabledRegistrars: Array.isArray(prefs.enabledRegistrars) ? prefs.enabledRegistrars : [],
    updatedAt: new Date().toISOString()
  };

  if (isMongoConnected()) {
    await getDb()
      .collection('userpreferences')
      .updateOne({ profileKey: 'default' }, { $set: clean }, { upsert: true });
    return clean;
  }

  const store = await readLocalStore();
  store.preferences = clean;
  await writeLocalStore(store);
  return store.preferences;
}
