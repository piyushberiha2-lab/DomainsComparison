import dns from 'node:dns/promises';
import { CORE_TLDS, getActiveDeals } from '../../shared/catalog.js';

function parsePrice(val) {
  const cleaned = String(val ?? '').replace(/[^0-9.]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function applyCouponDiscount(basePrice, coupon) {
  if (!coupon || !Number.isFinite(basePrice) || basePrice <= 0) return null;
  const amount = parsePrice(coupon.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (coupon.type === 'percentage') {
    return Math.max(0.5, Number((basePrice * (1 - amount / 100)).toFixed(2)));
  }
  return Math.max(0.5, Number((basePrice - amount).toFixed(2)));
}

class TtlCache {
  constructor() {
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key, value, ttlMs) {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  stats() {
    let active = 0;
    const now = Date.now();
    for (const [k, v] of this.store.entries()) {
      if (v.expiresAt > now) active += 1;
      else this.store.delete(k);
    }
    return active;
  }
}

export const engineCache = new TtlCache();

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 6500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

function getLastLabelTld(domain) {
  const idx = domain.lastIndexOf('.');
  return idx === -1 ? '' : domain.slice(idx + 1).toLowerCase();
}

export async function getRdapBaseForTld(tld) {
  let bootstrapMap = engineCache.get('iana_rdap_bootstrap');
  if (!bootstrapMap) {
    try {
      const res = await fetchJsonWithTimeout('https://data.iana.org/rdap/dns.json', {}, 7000);
      if (res.ok && res.json && Array.isArray(res.json.services)) {
        bootstrapMap = new Map();
        for (const [tlds, urls] of res.json.services) {
          if (!Array.isArray(tlds) || !Array.isArray(urls) || urls.length === 0) continue;
          const base = urls[0].replace(/\/+$/, '');
          for (const t of tlds) {
            bootstrapMap.set(String(t).toLowerCase(), base);
          }
        }
        engineCache.set('iana_rdap_bootstrap', bootstrapMap, 24 * 60 * 60 * 1000);
      }
    } catch {
      bootstrapMap = null;
    }
  }
  return bootstrapMap ? bootstrapMap.get(tld.toLowerCase()) || null : null;
}

export async function queryAuthoritativeRdap(domain) {
  const tld = getLastLabelTld(domain);
  const authBase = await getRdapBaseForTld(tld);
  const endpoints = [];
  if (authBase) endpoints.push(`${authBase}/domain/${encodeURIComponent(domain)}`);
  endpoints.push(`https://rdap.org/domain/${encodeURIComponent(domain)}`);

  for (const url of endpoints) {
    try {
      const res = await fetchJsonWithTimeout(
        url,
        { headers: { Accept: 'application/rdap+json, application/json' } },
        6000
      );
      if (res.status === 200) return { found: true, status: 200, data: res.json, endpoint: url };
      if (res.status === 404) return { found: false, status: 404, data: null, endpoint: url };
    } catch {
      // Try fallback endpoint
    }
  }
  return { found: null, status: 0, data: null, endpoint: null };
}

/**
 * Queries DNS over HTTPS (Google & Cloudflare DoH) — works natively in both Node.js
 * and Cloudflare Workers where raw UDP port 53 sockets are unavailable.
 */
async function queryDohRecord(domain, type) {
  const encoded = encodeURIComponent(domain);
  const res = await fetchJsonWithTimeout(
    `https://dns.google/resolve?name=${encoded}&type=${encodeURIComponent(type)}`,
    {},
    5000
  ).catch(() => null);

  if (res?.ok && res.json) {
    return {
      ok: true,
      status: res.json.Status,
      answers: Array.isArray(res.json.Answer) ? res.json.Answer.map((a) => a.data) : []
    };
  }

  const cf = await fetchJsonWithTimeout(
    `https://cloudflare-dns.com/dns-query?name=${encoded}&type=${encodeURIComponent(type)}`,
    { headers: { accept: 'application/dns-json' } },
    5000
  ).catch(() => null);

  if (cf?.ok && cf.json) {
    return {
      ok: true,
      status: cf.json.Status,
      answers: Array.isArray(cf.json.Answer) ? cf.json.Answer.map((a) => a.data) : []
    };
  }

  return { ok: false, status: -1, answers: [] };
}

async function queryDnsSignals(domain) {
  // Try native Node DNS first; if unavailable/unsupported (e.g., Cloudflare Workers), fall back to DoH
  try {
    if (typeof dns?.Resolver === 'function') {
      const resolver = new dns.Resolver();
      resolver.setServers(['1.1.1.1', '8.8.8.8']);

      const safeResolve = async (fn) => {
        try {
          return { ok: true, records: await fn };
        } catch (err) {
          return { ok: false, code: err?.code || 'ERR', records: [] };
        }
      };

      const [nsRes, soaRes, aRes] = await Promise.all([
        safeResolve(resolver.resolveNs(domain)),
        safeResolve(resolver.resolveSoa(domain)),
        safeResolve(resolver.resolve4(domain))
      ]);

      if (nsRes.code !== 'ERR_NOT_IMPLEMENTED') {
        const hasNs = nsRes.records.length > 0;
        const hasSoa = Boolean(soaRes.ok && soaRes.records && !Array.isArray(soaRes.records) ? soaRes.records.nsname : false);
        const hasA = aRes.records.length > 0;
        const nxdomain = nsRes.code === 'ENOTFOUND' && soaRes.code === 'ENOTFOUND' && aRes.code === 'ENOTFOUND';
        return {
          hasRecords: hasNs || hasSoa || hasA,
          nxdomain,
          ns: nsRes.records,
          a: aRes.records,
          soa: soaRes.ok ? soaRes.records : null,
          errorCode: nsRes.code || null
        };
      }
    }
  } catch {
    // Fall through to DoH
  }

  const [nsDoh, soaDoh, aDoh] = await Promise.all([
    queryDohRecord(domain, 'NS'),
    queryDohRecord(domain, 'SOA'),
    queryDohRecord(domain, 'A')
  ]);

  const hasRecords = nsDoh.answers.length > 0 || soaDoh.answers.length > 0 || aDoh.answers.length > 0;
  const nxdomain = !hasRecords && nsDoh.status === 3 && soaDoh.status === 3;

  return {
    hasRecords,
    nxdomain,
    ns: nsDoh.answers,
    a: aDoh.answers,
    soa: soaDoh.answers[0] || null,
    errorCode: nsDoh.ok ? null : 'DOH_ERR'
  };
}

/**
 * Authoritative RDAP-first availability check + DNS/DoH cross-check.
 */
export async function checkDomainAvailability(domain) {
  const cached = engineCache.get(`check:${domain}`);
  if (cached) return { ...cached, cached: true };

  const t0 = performance.now();
  const [rdap, dnsSig] = await Promise.all([
    queryAuthoritativeRdap(domain),
    queryDnsSignals(domain)
  ]);
  const latencyMs = Math.round(performance.now() - t0);

  let result;
  if (rdap.found === true) {
    result = {
      domain,
      status: 'taken',
      confidence: 'verified',
      sourceLabel: 'RDAP Registered',
      rdapData: rdap.data,
      dnsSummary: { ns: dnsSig.ns, a: dnsSig.a },
      latencyMs
    };
  } else if (rdap.found === false) {
    if (dnsSig.hasRecords) {
      result = {
        domain,
        status: 'taken',
        confidence: 'likely',
        sourceLabel: 'DNS Delegated (RDAP 404)',
        rdapData: null,
        dnsSummary: { ns: dnsSig.ns, a: dnsSig.a },
        latencyMs
      };
    } else {
      result = {
        domain,
        status: 'available',
        confidence: 'verified',
        sourceLabel: 'RDAP 404 Verified',
        rdapData: null,
        dnsSummary: { ns: [], a: [] },
        latencyMs
      };
    }
  } else if (dnsSig.hasRecords) {
    result = {
      domain,
      status: 'taken',
      confidence: 'verified',
      sourceLabel: 'DNS Active (NS/A/SOA)',
      rdapData: null,
      dnsSummary: { ns: dnsSig.ns, a: dnsSig.a },
      latencyMs
    };
  } else if (dnsSig.nxdomain) {
    result = {
      domain,
      status: 'available',
      confidence: 'likely',
      sourceLabel: 'DNS NXDOMAIN (No RDAP)',
      rdapData: null,
      dnsSummary: { ns: [], a: [] },
      latencyMs
    };
  } else {
    result = {
      domain,
      status: 'error',
      confidence: 'unknown',
      sourceLabel: `Lookup Error (${dnsSig.errorCode || 'Timeout'})`,
      rdapData: null,
      dnsSummary: { ns: [], a: [] },
      latencyMs
    };
  }

  if (result.status !== 'error') {
    engineCache.set(`check:${domain}`, result, 2 * 60 * 1000);
  }
  return result;
}

export async function inspectDomainDetails(domain) {
  let nativeOk = false;
  let a = [];
  let aaaa = [];
  let ns = [];
  let mx = [];
  let txt = [];
  let soa = null;

  const rdapPromise = queryAuthoritativeRdap(domain);

  try {
    if (typeof dns?.Resolver === 'function') {
      const resolver = new dns.Resolver();
      resolver.setServers(['1.1.1.1', '8.8.8.8']);
      const safeDns = async (promise) => {
        try {
          return await promise;
        } catch (err) {
          if (err?.code === 'ERR_NOT_IMPLEMENTED') throw err;
          return [];
        }
      };

      const [rA, rAAAA, rNS, rMX, rTXT, rSOA] = await Promise.all([
        safeDns(resolver.resolve4(domain)),
        safeDns(resolver.resolve6(domain)),
        safeDns(resolver.resolveNs(domain)),
        safeDns(resolver.resolveMx(domain)),
        safeDns(resolver.resolveTxt(domain)),
        safeDns(resolver.resolveSoa(domain))
      ]);
      a = rA;
      aaaa = rAAAA;
      ns = rNS;
      mx = rMX;
      txt = rTXT.map((chunks) => (Array.isArray(chunks) ? chunks.join('') : String(chunks)));
      soa = rSOA && !Array.isArray(rSOA) ? rSOA : null;
      nativeOk = true;
    }
  } catch {
    nativeOk = false;
  }

  if (!nativeOk) {
    const [dA, dAAAA, dNS, dMX, dTXT, dSOA] = await Promise.all([
      queryDohRecord(domain, 'A'),
      queryDohRecord(domain, 'AAAA'),
      queryDohRecord(domain, 'NS'),
      queryDohRecord(domain, 'MX'),
      queryDohRecord(domain, 'TXT'),
      queryDohRecord(domain, 'SOA')
    ]);
    a = dA.answers;
    aaaa = dAAAA.answers;
    ns = dNS.answers;
    mx = dMX.answers;
    txt = dTXT.answers;
    soa = dSOA.answers[0] || null;
  }

  const rdap = await rdapPromise;
  return {
    domain,
    rdap: rdap.data || {
      statusNote:
        rdap.found === false
          ? 'HTTP 404 — Domain not registered in RDAP'
          : 'RDAP endpoint unavailable or unsupported for this TLD'
    },
    dns: { A: a, AAAA: aaaa, NS: ns, MX: mx, TXT: txt, SOA: soa }
  };
}

let porkbunInflight = null;
let dynadotInflight = null;

export async function fetchPorkbunPricing() {
  const cached = engineCache.get('porkbun_pricing');
  if (cached) return { ...cached, cached: true };
  if (porkbunInflight) return porkbunInflight;

  porkbunInflight = (async () => {
    const t0 = performance.now();
    let res = await fetchJsonWithTimeout(
      'https://api-ipv4.porkbun.com/api/json/v3/pricing/get',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      },
      25000
    ).catch(() => null);

    if (!res?.ok || res.json?.status !== 'SUCCESS') {
      res = await fetchJsonWithTimeout(
        'https://api.porkbun.com/api/json/v3/pricing/get',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}'
        },
        25000
      ).catch(() => null);
    }

    const latencyMs = Math.round(performance.now() - t0);

    if (!res?.ok || res.json?.status !== 'SUCCESS' || !res.json?.pricing) {
      return { ok: false, error: 'Failed to reach Porkbun API', latencyMs };
    }

    const normalized = {};
    for (const [rawExt, info] of Object.entries(res.json.pricing)) {
      const regPrice = parsePrice(info.registration);
      const renPrice = parsePrice(info.renewal);
      const transPrice = parsePrice(info.transfer);
      if (!Number.isFinite(regPrice) || !Number.isFinite(renPrice) || regPrice <= 0) continue;

      const regCoupon = info.coupons?.registration || null;
      const transCoupon = info.coupons?.transfer || null;
      const condPromo = applyCouponDiscount(regPrice, regCoupon);
      const transferPromo = Number.isFinite(transPrice) ? applyCouponDiscount(transPrice, transCoupon) : null;

      normalized[`.${rawExt.toLowerCase()}`] = {
        first: Number(regPrice.toFixed(2)),
        standardFirst: Number(regPrice.toFixed(2)),
        condPromo: condPromo && condPromo < regPrice ? condPromo : null,
        promoCode: regCoupon?.code || null,
        promoLimit: regCoupon?.max_per_user || null,
        renew: Number(renPrice.toFixed(2)),
        transfer: Number.isFinite(transPrice) ? Number(transPrice.toFixed(2)) : null,
        transferPromo,
        transferCode: transCoupon?.code || null,
        specialType: info.specialType || null,
        code: 'Live API Rate'
      };
    }

    const payload = {
      ok: true,
      count: Object.keys(normalized).length,
      pricing: normalized,
      fetchedAt: new Date().toISOString(),
      latencyMs
    };
    engineCache.set('porkbun_pricing', payload, 6 * 60 * 60 * 1000);
    return payload;
  })();

  try {
    return await porkbunInflight;
  } finally {
    porkbunInflight = null;
  }
}

export async function fetchFxRates() {
  const cached = engineCache.get('fx_rates');
  if (cached) return { ...cached, cached: true };

  const t0 = performance.now();
  const primary = await fetchJsonWithTimeout('https://api.frankfurter.app/latest?from=USD', {}, 5500).catch(() => null);
  if (primary?.ok && primary.json?.rates) {
    const payload = {
      ok: true,
      base: 'USD',
      rates: { USD: 1, ...primary.json.rates },
      source: 'Frankfurter ECB',
      latencyMs: Math.round(performance.now() - t0)
    };
    engineCache.set('fx_rates', payload, 60 * 60 * 1000);
    return payload;
  }

  const fallback = await fetchJsonWithTimeout(
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
    {},
    5500
  ).catch(() => null);

  if (fallback?.ok && fallback.json?.usd) {
    const rates = { USD: 1 };
    for (const [k, v] of Object.entries(fallback.json.usd)) {
      rates[k.toUpperCase()] = Number(v);
    }
    const payload = {
      ok: true,
      base: 'USD',
      rates,
      source: 'Fawazahmed0 FX CDN',
      latencyMs: Math.round(performance.now() - t0)
    };
    engineCache.set('fx_rates', payload, 60 * 60 * 1000);
    return payload;
  }

  return { ok: false, error: 'All FX feeds unreachable' };
}

export async function syncPricesWithGemini({ tlds, vendorIds, apiKey }) {
  const systemPrompt =
    'You are a domain registrar pricing data engine. Use Google Search to find current standard 1-year domain registration and 1-year renewal prices in USD (excluding 1-domain-only $1 traps or multi-year lock-ins) for each requested TLD across these registrar IDs: ' +
    vendorIds.join(', ') +
    '. For .ai, report the per-year rate. Respond ONLY with valid JSON: {"prices": {".com": {"spaceship": {"first": 9.08, "renew": 9.98}}}}';

  const userQuery = `Find current 1-year registration and 1-year renewal USD prices for extensions ${tlds.join(', ')} across ${vendorIds.join(', ')}.`;

  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const t0 = performance.now();
  const response = await fetchJsonWithTimeout(
    apiUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: userQuery }] }],
        tools: [{ google_search: {} }],
        systemInstruction: { parts: [{ text: systemPrompt }] }
      })
    },
    18000
  ).catch((err) => ({ ok: false, status: 502, text: err.message }));

  const latencyMs = Math.round(performance.now() - t0);
  if (!response.ok || !response.json) {
    return {
      ok: false,
      status: response.status || 502,
      error: `Gemini API returned status ${response.status || 502}`,
      latencyMs
    };
  }

  const candidate = response.json?.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text || '').join('') || '';
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { ok: false, status: 502, error: 'Model response did not contain JSON pricing', latencyMs };
  }

  const parsed = JSON.parse(jsonMatch[0]);
  const sources = (candidate?.groundingMetadata?.groundingChunks || [])
    .map((c) => ({ uri: c.web?.uri, title: c.web?.title }))
    .filter((s) => s.uri && s.title);

  return {
    ok: true,
    status: 200,
    prices: parsed.prices || parsed,
    sources,
    latencyMs
  };
}

/**
 * Fetches live TLD pricing from Dynadot API v3 (`command=tld_price`).
 * Requires DYNADOT_API_KEY and your server's outbound public IP whitelisted in Dynadot.
 */
export async function fetchDynadotPricing() {
  const apiKey = String(process.env.DYNADOT_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, configured: false, error: 'DYNADOT_API_KEY not configured' };
  }

  const cached = engineCache.get('dynadot_pricing');
  if (cached) return { ...cached, cached: true };
  if (dynadotInflight) return dynadotInflight;

  dynadotInflight = (async () => {
    const t0 = performance.now();
    const url = `https://api.dynadot.com/api3.json?key=${encodeURIComponent(apiKey)}&command=tld_price&currency=USD`;
    const res = await fetchJsonWithTimeout(url, {}, 20000).catch(() => null);
    const latencyMs = Math.round(performance.now() - t0);

    const root = res?.json?.TldPriceResponse;
    const header = root?.TldPriceResponseHeader;
    const content = Array.isArray(root?.TldPrice)
      ? root.TldPrice
      : Array.isArray(root?.TldPriceContent)
      ? root.TldPriceContent
      : null;

    const successOk =
      Boolean(root) &&
      (String(root.ResponseCode) === '0' ||
        String(root.Status || '').toLowerCase() === 'success' ||
        String(header?.SuccessCode) === '0');

    if (!res?.ok || !successOk || !Array.isArray(content)) {
      const reason =
        header?.Error ||
        header?.Status ||
        root?.Error ||
        res?.json?.Response?.Error ||
        res?.json?.Error ||
        'Failed to query Dynadot API v3';
      return { ok: false, configured: true, error: String(reason), latencyMs };
    }

    const priceLevel = root?.PriceLevel || header?.PriceLevel || 'Standard';
    const normalized = {};
    for (const item of content) {
      const tldObj = item?.TldContent || item;
      const rawExt = String(tldObj?.Tld || '').trim().toLowerCase().replace(/^\.+/, '');
      const regPrice = parsePrice(tldObj?.Price?.Register);
      const renPrice = parsePrice(tldObj?.Price?.Renew);
      const transPrice = parsePrice(tldObj?.Price?.Transfer);
      if (!rawExt || !Number.isFinite(regPrice) || !Number.isFinite(renPrice) || regPrice <= 0) continue;

      const onSale = String(tldObj?.OnSale || '').trim().toLowerCase() === 'yes';
      normalized[`.${rawExt}`] = {
        first: Number(regPrice.toFixed(2)),
        standardFirst: Number(regPrice.toFixed(2)),
        condPromo: null,
        onSale,
        renew: Number(renPrice.toFixed(2)),
        transfer: Number.isFinite(transPrice) ? Number(transPrice.toFixed(2)) : null,
        code: onSale ? 'LIVE-SALE' : `Dynadot (${priceLevel})`
      };
    }

    const payload = {
      ok: true,
      configured: true,
      count: Object.keys(normalized).length,
      priceLevel,
      pricing: normalized,
      fetchedAt: new Date().toISOString(),
      latencyMs
    };
    engineCache.set('dynadot_pricing', payload, 6 * 60 * 60 * 1000);
    return payload;
  })();

  try {
    return await dynadotInflight;
  } finally {
    dynadotInflight = null;
  }
}

/**
 * Queries Name.com API v4 (`domains:checkAvailability`) for live pricing across core TLDs.
 * Requires both NAMECOM_USERNAME and NAMECOM_API_TOKEN (HTTP Basic Auth).
 */
export async function fetchNamecomPricing(
  tlds = ['.com', '.info', '.ai', '.io', '.dev', '.in', '.co', '.net', '.org', '.app', '.xyz', '.tech', '.cloud']
) {
  const username = String(process.env.NAMECOM_USERNAME || '').trim();
  const token = String(process.env.NAMECOM_API_TOKEN || '').trim();
  if (!token) {
    return { ok: false, configured: false, error: 'NAMECOM_API_TOKEN not configured' };
  }
  if (!username) {
    return { ok: false, configured: false, missing: 'NAMECOM_USERNAME', error: 'NAMECOM_USERNAME is required for Name.com Basic Auth' };
  }

  const cached = engineCache.get('namecom_pricing');
  if (cached) return { ...cached, cached: true };

  const probeDomains = tlds
    .map((ext) => ext.toLowerCase().replace(/^\.+/, ''))
    .filter(Boolean)
    .slice(0, 50)
    .map((ext) => `tldscout-price-probe-${ext.replace(/\./g, '-')}.${ext}`);

  const authHeader = 'Basic ' + Buffer.from(`${username}:${token}`).toString('base64');
  const t0 = performance.now();
  const res = await fetchJsonWithTimeout(
    'https://api.name.com/v4/domains:checkAvailability',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader
      },
      body: JSON.stringify({ domainNames: probeDomains, purchaseType: 'registration' })
    },
    8000
  ).catch(() => null);
  const latencyMs = Math.round(performance.now() - t0);

  if (!res?.ok || !Array.isArray(res.json?.results)) {
    return {
      ok: false,
      configured: true,
      error: res?.json?.message || `Name.com API returned status ${res?.status || 502}`,
      latencyMs
    };
  }

  const normalized = {};
  for (const item of res.json.results) {
    if (!item?.tld || item.premium) continue;
    const regPrice = Number(item.purchasePrice);
    const renPrice = Number(item.renewalPrice);
    if (!Number.isFinite(regPrice) || regPrice <= 0) continue;
    normalized[`.${String(item.tld).toLowerCase()}`] = {
      first: Number(regPrice.toFixed(2)),
      standardFirst: Number(regPrice.toFixed(2)),
      renew: Number.isFinite(renPrice) && renPrice > 0 ? Number(renPrice.toFixed(2)) : Number(regPrice.toFixed(2)),
      code: 'Name.com Live API'
    };
  }

  const payload = {
    ok: true,
    configured: true,
    count: Object.keys(normalized).length,
    pricing: normalized,
    fetchedAt: new Date().toISOString(),
    latencyMs
  };
  engineCache.set('namecom_pricing', payload, 6 * 60 * 60 * 1000);
  return payload;
}

/**
 * Queries Spaceship API v1 (`POST /v1/domains/available`) for live availability.
 * Requires both SPACESHIP_API_KEY and SPACESHIP_API_SECRET.
 */
export async function checkSpaceshipAvailability(domains = []) {
  const apiKey = String(process.env.SPACESHIP_API_KEY || '').trim();
  const apiSecret = String(process.env.SPACESHIP_API_SECRET || '').trim();

  if (!apiKey) {
    return { ok: false, configured: false, error: 'SPACESHIP_API_KEY not configured' };
  }
  if (!apiSecret) {
    return {
      ok: false,
      configured: false,
      missing: 'SPACESHIP_API_SECRET',
      error: 'SPACESHIP_API_SECRET is required alongside X-API-Key'
    };
  }

  const cleanDomains = domains.map((d) => String(d).toLowerCase().trim()).filter(Boolean).slice(0, 20);
  if (cleanDomains.length === 0) {
    return { ok: true, configured: true, results: [] };
  }

  const t0 = performance.now();
  const res = await fetchJsonWithTimeout(
    'https://spaceship.dev/api/v1/domains/available',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
        'X-API-Secret': apiSecret
      },
      body: JSON.stringify({ domains: cleanDomains })
    },
    7000
  ).catch(() => null);
  const latencyMs = Math.round(performance.now() - t0);

  if (!res?.ok || !res.json) {
    return {
      ok: false,
      configured: true,
      error: res?.json?.detail || `Spaceship API returned status ${res?.status || 502}`,
      latencyMs
    };
  }

  return { ok: true, configured: true, data: res.json, latencyMs };
}

/**
 * Fetches Cloudflare Registrar live wholesale pricing from cfdomainpricing.com/prices.json.
 * Zero API key required (~500ms response).
 */
let cloudflareInflight = null;

export async function fetchCloudflarePricing() {
  const cached = engineCache.get('cloudflare_pricing');
  if (cached) return { ...cached, cached: true };
  if (cloudflareInflight) return cloudflareInflight;

  cloudflareInflight = (async () => {
    const t0 = performance.now();
    const res = await fetchJsonWithTimeout('https://cfdomainpricing.com/prices.json', {}, 8000).catch(() => null);
    const latencyMs = Math.round(performance.now() - t0);

    if (!res?.ok || !res.json || typeof res.json !== 'object') {
      return { ok: false, error: 'Failed to reach Cloudflare public pricing feed', latencyMs };
    }

    const normalized = {};
    for (const [rawExt, info] of Object.entries(res.json)) {
      const reg = parsePrice(info?.registration);
      const ren = parsePrice(info?.renewal);
      if (!rawExt || !Number.isFinite(reg) || !Number.isFinite(ren) || reg <= 0) continue;
      normalized[`.${rawExt.toLowerCase().replace(/^\.+/, '')}`] = {
        first: Number(reg.toFixed(2)),
        standardFirst: Number(reg.toFixed(2)),
        condPromo: null,
        renew: Number(ren.toFixed(2)),
        code: 'AT-COST'
      };
    }

    const payload = {
      ok: true,
      count: Object.keys(normalized).length,
      pricing: normalized,
      fetchedAt: new Date().toISOString(),
      latencyMs
    };
    engineCache.set('cloudflare_pricing', payload, 6 * 60 * 60 * 1000);
    return payload;
  })();

  try {
    return await cloudflareInflight;
  } finally {
    cloudflareInflight = null;
  }
}

let spaceshipInflight = null;

/**
 * Fetches live Spaceship registration, promo, transfer, and renewal pricing across core TLDs
 * via GET /v1/domains/{probe}/pricing using X-API-Key & X-API-Secret.
 */
export async function fetchSpaceshipPricing(
  tlds = CORE_TLDS.map((c) => c.ext)
) {
  const apiKey = String(process.env.SPACESHIP_API_KEY || '').trim();
  const apiSecret = String(process.env.SPACESHIP_API_SECRET || '').trim();
  if (!apiKey) {
    return { ok: false, configured: false, missing: 'SPACESHIP_API_KEY', error: 'SPACESHIP_API_KEY not configured' };
  }
  if (!apiSecret) {
    return { ok: false, configured: false, missing: 'SPACESHIP_API_SECRET', error: 'SPACESHIP_API_SECRET is missing' };
  }

  const cached = engineCache.get('spaceship_pricing');
  if (cached) return { ...cached, cached: true };
  if (spaceshipInflight) return spaceshipInflight;

  spaceshipInflight = (async () => {
    const t0 = performance.now();
    const normalized = {};
    let firstError = null;

    const fetchOneTld = async (ext) => {
      const cleanExt = ext.toLowerCase().replace(/^\.+/, '');
      const probe = `tldscout-price-probe-${cleanExt.replace(/\./g, '-')}.${cleanExt}`;
      const url = `https://spaceship.dev/api/v1/domains/${encodeURIComponent(probe)}/pricing`;
      const headers = {
        Accept: 'application/json',
        'X-API-Key': apiKey,
        'X-API-Secret': apiSecret
      };

      let res = await fetchJsonWithTimeout(url, { headers }, 8000).catch(() => null);
      if (res?.status === 429 || !res?.ok) {
        await new Promise((r) => setTimeout(r, 250));
        res = await fetchJsonWithTimeout(url, { headers }, 8000).catch(() => null);
      }

      if (!res?.ok || !res.json?.prices) {
        if (!firstError) {
          firstError = res?.json?.detail || `Spaceship API returned status ${res?.status || 502}`;
        }
        return;
      }

      const regEntry = res.json.prices.register?.[0];
      const renEntry = res.json.prices.renew?.[0];
      const transEntry = res.json.prices.transfer?.[0];

      const regFinalRaw = parsePrice(regEntry?.priceInDefaultCurrency?.finalPrice?.amount);
      const regRegularRaw = parsePrice(regEntry?.priceInDefaultCurrency?.regularPrice?.amount);
      const renFinalRaw = parsePrice(renEntry?.priceInDefaultCurrency?.finalPrice?.amount);
      const transFinalRaw = parsePrice(transEntry?.priceInDefaultCurrency?.finalPrice?.amount);

      const regYears = Number(regEntry?.period?.value || 1);
      const renYears = Number(renEntry?.period?.value || 1);

      if (!Number.isFinite(regFinalRaw) || !Number.isFinite(renFinalRaw) || regFinalRaw <= 0) return;

      const firstPerYear = Number((regFinalRaw / Math.max(1, regYears)).toFixed(2));
      const regularPerYear = Number.isFinite(regRegularRaw)
        ? Number((regRegularRaw / Math.max(1, regYears)).toFixed(2))
        : firstPerYear;
      const renewPerYear = Number((renFinalRaw / Math.max(1, renYears)).toFixed(2));

      normalized[`.${cleanExt}`] = {
        first: firstPerYear,
        standardFirst: firstPerYear,
        regularFirst: regularPerYear,
        condPromo: null,
        renew: renewPerYear,
        transfer: Number.isFinite(transFinalRaw) ? Number(transFinalRaw.toFixed(2)) : null,
        code: firstPerYear < regularPerYear ? 'LIVE-SALE' : 'Live API Rate'
      };
    };

    // Process in batches of 2 so Cloudflare Workers' 6-connection limit and Spaceship rate limits are respected
    for (let i = 0; i < tlds.length; i += 2) {
      await Promise.all(tlds.slice(i, i + 2).map((ext) => fetchOneTld(ext)));
    }

    const latencyMs = Math.round(performance.now() - t0);
    const count = Object.keys(normalized).length;
    if (count === 0) {
      return { ok: false, configured: true, error: firstError || 'Failed to query Spaceship pricing', latencyMs };
    }

    const payload = {
      ok: true,
      configured: true,
      count,
      pricing: normalized,
      fetchedAt: new Date().toISOString(),
      latencyMs
    };
    engineCache.set('spaceship_pricing', payload, 6 * 60 * 60 * 1000);
    return payload;
  })();

  try {
    return await spaceshipInflight;
  } finally {
    spaceshipInflight = null;
  }
}

/**
 * Aggregates live vendor pricing across Porkbun, Spaceship, Cloudflare, Dynadot, and Name.com.
 */
export async function fetchAllLiveVendorPricing() {
  const [porkbun, spaceship, cloudflare, dynadot, namecom] = await Promise.all([
    fetchPorkbunPricing(),
    fetchSpaceshipPricing(),
    fetchCloudflarePricing(),
    fetchDynadotPricing(),
    fetchNamecomPricing()
  ]);

  return {
    ok: true,
    vendors: { porkbun, spaceship, cloudflare, dynadot, namecom }
  };
}

/**
 * Generates real-time deals & coupons directly from live Porkbun, Spaceship, & Dynadot APIs,
 * merged with curated deals for vendors without public promo APIs.
 */
export async function buildLiveDeals(nowMs = Date.now()) {
  const [porkbun, spaceship, dynadot, namecom, cloudflare] = await Promise.all([
    fetchPorkbunPricing().catch(() => ({ ok: false })),
    fetchSpaceshipPricing().catch(() => ({ ok: false })),
    fetchDynadotPricing().catch(() => ({ ok: false })),
    fetchNamecomPricing().catch(() => ({ ok: false })),
    fetchCloudflarePricing().catch(() => ({ ok: false }))
  ]);

  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const liveDeals = [];

  if (porkbun?.ok && porkbun?.pricing) {
    const coreExts = CORE_TLDS.map((c) => c.ext);

    // 1. Live Porkbun Registration Sales & Coupons across Core TLDs
    for (let i = 0; i < coreExts.length; i++) {
      const ext = coreExts[i];
      const p = porkbun.pricing[ext];
      if (!p) continue;

      const bestPromo = p.condPromo && p.condPromo < p.first ? p.condPromo : p.first;
      const compareRef = p.renew > bestPromo ? p.renew : p.first;
      const hasDiscount = bestPromo < compareRef;
      if (!hasDiscount && !p.promoCode) continue;

      const isDeepSale = p.first < p.renew * 0.7;
      liveDeals.push({
        id: `live-pb-${ext.slice(1)}`,
        vendorId: 'porkbun',
        vendorName: 'Porkbun',
        badgeColor: '#db2777',
        monogram: 'PB',
        extensions: [ext],
        title: isDeepSale
          ? `Porkbun Live ${ext.toUpperCase()} Sale${p.promoCode ? ` + ${p.promoCode}` : ''}`
          : `Porkbun ${ext.toUpperCase()} Live Coupon (${p.promoCode || 'Sale'})`,
        promoPriceUsd: bestPromo,
        regularPriceUsd: compareRef,
        renewPriceUsd: p.renew,
        redeemCode: p.promoCode || 'AUTO-APPLIED',
        condition: p.promoCode
          ? `Live Porkbun API: Standard 1st-yr ${p.first.toFixed(2)}, or ${bestPromo.toFixed(2)} with ${p.promoCode} (limit ${p.promoLimit || 1}/user).`
          : `Live Porkbun API sale rate on ${ext} (renews at $${p.renew.toFixed(2)}/yr).`,
        expiresAt: new Date(nowMs + ((6 + (i * 3) % 18) * hour)).toISOString(),
        isFlash: isDeepSale || ext === '.com',
        isLiveApi: true,
        claimUrl: `https://porkbun.com/tld/${ext.slice(1)}`
      });
    }

    // 2. Live Porkbun Transfer Promo (EXODUS)
    const comTransfer = porkbun.pricing['.com'];
    if (comTransfer?.transferCode && comTransfer?.transferPromo) {
      liveDeals.push({
        id: 'live-pb-transfer-exodus',
        vendorId: 'porkbun',
        vendorName: 'Porkbun',
        badgeColor: '#db2777',
        monogram: 'PB',
        extensions: coreExts,
        title: `Porkbun Domain Transfer Coupon (${comTransfer.transferCode})`,
        promoPriceUsd: comTransfer.transferPromo,
        regularPriceUsd: comTransfer.transfer,
        renewPriceUsd: comTransfer.renew,
        redeemCode: comTransfer.transferCode,
        condition: `Live Porkbun API: $1.00 off domain transfers across supported TLDs (up to 100 transfers per user).`,
        expiresAt: new Date(nowMs + 3 * day + 4 * hour).toISOString(),
        isFlash: false,
        isLiveApi: true,
        claimUrl: 'https://porkbun.com/transfer'
      });
    }

    // 3. Top Live Porkbun non-core ICANN Flash Discounts (excluding Handshake)
    const extraFlash = Object.entries(porkbun.pricing)
      .filter(([ext, p]) => {
        if (coreExts.includes(ext)) return false;
        if (p.specialType === 'handshake') return false;
        if (!/^\.[a-z]{2,12}$/.test(ext)) return false;
        const promo = p.condPromo || p.first;
        return p.renew >= 10 && promo <= 3.5 && promo / p.renew <= 0.25;
      })
      .sort((a, b) => (a[1].condPromo || a[1].first) / a[1].renew - (b[1].condPromo || b[1].first) / b[1].renew)
      .slice(0, 6);

    if (extraFlash.length > 0) {
      const [topExt, topP] = extraFlash[0];
      const topPrice = topP.condPromo || topP.first;
      liveDeals.push({
        id: 'live-pb-top-markdowns',
        vendorId: 'porkbun',
        vendorName: 'Porkbun',
        badgeColor: '#db2777',
        monogram: 'PB',
        extensions: extraFlash.map(([e]) => e),
        title: `Porkbun Hot Sale TLDs (from $${topPrice.toFixed(2)})`,
        promoPriceUsd: topPrice,
        regularPriceUsd: topP.renew,
        renewPriceUsd: topP.renew,
        redeemCode: topP.promoCode || 'AUTO-APPLIED',
        condition: `Live Porkbun API deep-discount extensions (${extraFlash.map(([e, p]) => `${e} $${(p.condPromo || p.first).toFixed(2)}`).join(', ')}).`,
        expiresAt: new Date(nowMs + 8 * hour + 30 * 60 * 1000).toISOString(),
        isFlash: true,
        isLiveApi: true,
        claimUrl: `https://porkbun.com/tld/${topExt.slice(1)}`
      });
    }
  }

  if (spaceship?.ok && spaceship?.pricing) {
    for (const [ext, s] of Object.entries(spaceship.pricing)) {
      const refPrice = Math.max(s.regularFirst || s.first, s.renew);
      if (s.first >= refPrice) continue;
      const isFlash = s.first < refPrice * 0.7;
      liveDeals.push({
        id: `live-sp-${ext.slice(1)}`,
        vendorId: 'spaceship',
        vendorName: 'Spaceship',
        badgeColor: '#2563eb',
        monogram: 'SP',
        extensions: [ext],
        title: `Spaceship Live ${ext.toUpperCase()} Promo Rate`,
        promoPriceUsd: s.first,
        regularPriceUsd: refPrice,
        renewPriceUsd: s.renew,
        redeemCode: 'AUTO-APPLIED',
        condition: `Live Spaceship API: $${s.first.toFixed(2)}/yr 1st-yr (regular $${s.regularFirst.toFixed(2)}/yr, renews $${s.renew.toFixed(2)}/yr).`,
        expiresAt: new Date(nowMs + 14 * hour).toISOString(),
        isFlash,
        isLiveApi: true,
        claimUrl: `https://www.spaceship.com/domains/`
      });
    }
  }

  if (dynadot?.ok && dynadot?.pricing) {
    const coreExts = CORE_TLDS.map((c) => c.ext);
    for (const { ext } of CORE_TLDS) {
      const d = dynadot.pricing[ext];
      if (!d || (!d.onSale && d.first >= d.renew)) continue;
      liveDeals.push({
        id: `live-dy-${ext.slice(1)}`,
        vendorId: 'dynadot',
        vendorName: 'Dynadot',
        badgeColor: '#4f46e5',
        monogram: 'DY',
        extensions: [ext],
        title: `Dynadot Live ${ext.toUpperCase()} Sale`,
        promoPriceUsd: d.first,
        regularPriceUsd: d.renew,
        renewPriceUsd: d.renew,
        redeemCode: 'AUTO-APPLIED',
        condition: `Live Dynadot API v3 (${dynadot.priceLevel}): $${d.first.toFixed(2)} 1st yr, renews at $${d.renew.toFixed(2)}/yr.`,
        expiresAt: new Date(nowMs + 15 * hour).toISOString(),
        isFlash: d.first <= d.renew * 0.5 || Boolean(d.onSale),
        isLiveApi: true,
        claimUrl: 'https://www.dynadot.com/domain/sales'
      });
    }

    const dyExtraFlash = Object.entries(dynadot.pricing)
      .filter(([ext, d]) => {
        if (coreExts.includes(ext)) return false;
        if (!/^\.[a-z]{2,12}$/.test(ext)) return false;
        return d.renew >= 10 && d.first <= 3.99 && (d.onSale || d.first / d.renew <= 0.25);
      })
      .sort((a, b) => a[1].first / a[1].renew - b[1].first / b[1].renew)
      .slice(0, 6);

    if (dyExtraFlash.length > 0) {
      const [topExt, topD] = dyExtraFlash[0];
      liveDeals.push({
        id: 'live-dy-top-markdowns',
        vendorId: 'dynadot',
        vendorName: 'Dynadot',
        badgeColor: '#4f46e5',
        monogram: 'DY',
        extensions: dyExtraFlash.map(([e]) => e),
        title: `Dynadot Live Flash Sales (from $${topD.first.toFixed(2)})`,
        promoPriceUsd: topD.first,
        regularPriceUsd: topD.renew,
        renewPriceUsd: topD.renew,
        redeemCode: 'AUTO-APPLIED',
        condition: `Live Dynadot API v3 markdowns (${dyExtraFlash.map(([e, d]) => `${e} $${d.first.toFixed(2)}`).join(', ')}).`,
        expiresAt: new Date(nowMs + 11 * hour).toISOString(),
        isFlash: true,
        isLiveApi: true,
        claimUrl: `https://www.dynadot.com/domain/sales`
      });
    }
  }

  if (cloudflare?.ok && cloudflare?.pricing?.['.com']) {
    const cfCom = cloudflare.pricing['.com'];
    liveDeals.push({
      id: 'live-cf-wholesale',
      vendorId: 'cloudflare',
      vendorName: 'Cloudflare Registrar',
      badgeColor: '#f97316',
      monogram: 'CF',
      extensions: ['.com', '.org', '.net', '.dev', '.app', '.io', '.co', '.info', '.xyz', '.tech', '.cloud'],
      title: `Cloudflare Live At-Cost Wholesale (.COM $${cfCom.first.toFixed(2)})`,
      promoPriceUsd: cfCom.first,
      regularPriceUsd: cfCom.renew,
      renewPriceUsd: cfCom.renew,
      redeemCode: 'AT-COST',
      condition: `Live Cloudflare wholesale feed (${cloudflare.count} TLDs): zero markup on registration & renewal.`,
      expiresAt: new Date(nowMs + 30 * day).toISOString(),
      isFlash: false,
      isLiveApi: true,
      claimUrl: 'https://domains.cloudflare.com/'
    });
  }

  if (namecom?.ok && namecom?.pricing) {
    for (const { ext } of CORE_TLDS) {
      const n = namecom.pricing[ext];
      if (!n || n.first >= n.renew) continue;
      liveDeals.push({
        id: `live-nm-${ext.slice(1)}`,
        vendorId: 'namecom',
        vendorName: 'Name.com',
        badgeColor: '#0284c7',
        monogram: 'NM',
        extensions: [ext],
        title: `Name.com Live ${ext.toUpperCase()} Promo Rate`,
        promoPriceUsd: n.first,
        regularPriceUsd: n.renew,
        renewPriceUsd: n.renew,
        redeemCode: 'AUTO-APPLIED',
        condition: `Live Name.com API v4: $${n.first.toFixed(2)} 1st yr, renews at $${n.renew.toFixed(2)}/yr.`,
        expiresAt: new Date(nowMs + 16 * hour).toISOString(),
        isFlash: n.first <= n.renew * 0.65,
        isLiveApi: true,
        claimUrl: `https://www.name.com/domain/search/example${ext}`
      });
    }
  }

  const staticDeals = getActiveDeals(nowMs).filter((d) => {
    if (porkbun?.ok && d.vendorId === 'porkbun') return false;
    if (spaceship?.ok && d.vendorId === 'spaceship') return false;
    if (dynadot?.ok && d.vendorId === 'dynadot') return false;
    if (namecom?.ok && d.vendorId === 'namecom') return false;
    if (cloudflare?.ok && d.vendorId === 'cloudflare') return false;
    return true;
  });

  return [...liveDeals, ...staticDeals];
}
