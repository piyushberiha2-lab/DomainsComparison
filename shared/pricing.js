import { CORE_TLDS, KNOWN_CUSTOM_BASELINES, REGISTRARS } from './catalog.js';
import { extractTld } from './parser.js';

export function getMinYearsForTld(tld) {
  const found = CORE_TLDS.find((c) => c.ext === tld);
  return found ? found.minYears : 1;
}

export function computeFallbackCustomPrice(registrarId, tld) {
  const known = KNOWN_CUSTOM_BASELINES[tld];
  let hash = 0;
  for (let i = 0; i < tld.length; i++) {
    hash = (hash * 31 + tld.charCodeAt(i)) % 997;
  }
  const baseFirst = known ? known.baseFirst : 9.49 + (hash % 14);
  const baseRenew = known ? known.baseRenew : baseFirst + 5.0 + (hash % 8);

  const multipliers = {
    spaceship:   { f: 0.90, r: 0.92, code: 'Auto-Applied' },
    sav:         { f: 0.92, r: 0.93, code: 'Auto-Applied' },
    porkbun:     { f: 0.94, r: 0.95, code: 'Auto-Applied' },
    cloudflare:  { f: 0.98, r: 0.88, code: 'AT-COST' },
    dynadot:     { f: 0.97, r: 0.97, code: 'Auto-Applied' },
    namecom:     { f: 1.01, r: 1.15, code: 'Auto-Applied' },
    seekahost:   { f: 1.03, r: 1.12, code: 'Direct Rate' },
    namesilo:    { f: 1.02, r: 1.00, code: 'Direct Rate' },
    namecheap:   { f: 0.96, r: 1.18, code: 'Direct Rate' },
    hostinger:   { f: 0.95, r: 1.22, code: 'Direct Rate' },
    bigrock:     { f: 0.98, r: 1.16, code: 'Direct Rate' },
    godaddy:     { f: 1.10, r: 1.42, code: 'Direct Rate' }
  };

  const m = multipliers[registrarId] || { f: 1, r: 1, code: 'Direct Rate' };
  return {
    first: Number((baseFirst * m.f).toFixed(2)),
    condPromo: null,
    renew: Number((baseRenew * m.r).toFixed(2)),
    code: m.code,
    isEstimated: !known
  };
}

export function getRankedOffersForTld(tld, options = {}) {
  const {
    rankMode = 'firstYear',
    enabledRegistrars = new Set(REGISTRARS.map((r) => r.id)),
    liveVendorPrices = new Map(),
    includeConditionalPromos = false
  } = options;

  const minYears = getMinYearsForTld(tld);
  const isCore = CORE_TLDS.some((c) => c.ext === tld);
  const offers = [];

  for (const reg of REGISTRARS) {
    if (!enabledRegistrars.has(reg.id)) continue;

    const liveOverride = liveVendorPrices.get(`${reg.id}:${tld}`);
    const baseRaw = isCore ? reg.pricing[tld] : computeFallbackCustomPrice(reg.id, tld);

    if (!liveOverride && !baseRaw) continue;

    const stdFirst = liveOverride?.first ?? baseRaw.first;
    const renewUsd = liveOverride?.renew ?? baseRaw.renew;
    const condPromo = liveOverride ? (liveOverride.condPromo ?? null) : (baseRaw?.condPromo ?? null);

    const usingCondPromo = Boolean(includeConditionalPromos && condPromo && condPromo < stdFirst);
    const effectiveAnnualFirst = usingCondPromo ? condPromo : stdFirst;

    const initialCheckoutUsd =
      minYears === 2
        ? Number((effectiveAnnualFirst * 2).toFixed(2))
        : Number(effectiveAnnualFirst.toFixed(2));

    const tco3Usd =
      minYears === 2
        ? Number((effectiveAnnualFirst * 2 + renewUsd).toFixed(2))
        : Number((effectiveAnnualFirst + renewUsd * 2).toFixed(2));

    const tco5Usd =
      minYears === 2
        ? Number((effectiveAnnualFirst * 2 + renewUsd * 3).toFixed(2))
        : Number((effectiveAnnualFirst + renewUsd * 4).toFixed(2));

    const hikePct =
      effectiveAnnualFirst > 0
        ? Math.round(((renewUsd - effectiveAnnualFirst) / effectiveAnnualFirst) * 100)
        : 0;

    let priceConfidence = 'verified';
    let sourceLabel = reg.id === 'cloudflare' ? 'Wholesale' : 'Verified 2026';

    if (liveOverride) {
      priceConfidence = 'live';
      sourceLabel = liveOverride.source || 'Live API';
    } else if (!isCore) {
      priceConfidence = baseRaw?.isEstimated ? 'estimated' : 'baseline';
      sourceLabel = baseRaw?.isEstimated ? 'Estimated' : 'Baseline';
    }

    offers.push({
      registrar: reg,
      tld,
      minYears,
      stdFirstUsd: stdFirst,
      condPromoUsd: condPromo,
      usingCondPromo,
      annualFirstUsd: effectiveAnnualFirst,
      initialCheckoutUsd,
      renewUsd,
      tco3Usd,
      tco5Usd,
      hikePct,
      priceConfidence,
      sourceLabel,
      isLiveApi: Boolean(liveOverride),
      code: usingCondPromo
        ? (liveOverride?.promoCode || liveOverride?.code || baseRaw?.code || 'Promo Applied')
        : (liveOverride?.code || (condPromo ? 'Standard Bulk' : baseRaw?.code || 'Direct Rate'))
    });
  }

  offers.sort((a, b) => {
    if (rankMode === 'renewal') return a.renewUsd - b.renewUsd;
    if (rankMode === 'tco3') return a.tco3Usd - b.tco3Usd;
    if (rankMode === 'tco5') return a.tco5Usd - b.tco5Usd;
    return a.initialCheckoutUsd - b.initialCheckoutUsd;
  });

  return offers;
}

export function optimizeSplitCart(domains, options = {}) {
  const list = Array.from(domains || []);
  let splitInitialTotal = 0;
  let splitTco3Total = 0;
  let splitTco5Total = 0;
  const vendorBuckets = new Map();

  for (const domain of list) {
    const tld = extractTld(domain);
    const best = getRankedOffersForTld(tld, options)[0];
    if (!best) continue;

    splitInitialTotal += best.initialCheckoutUsd;
    splitTco3Total += best.tco3Usd;
    splitTco5Total += best.tco5Usd;

    const bucket = vendorBuckets.get(best.registrar.id) || {
      registrar: best.registrar,
      items: [],
      subtotalInitial: 0,
      subtotalTco3: 0,
      subtotalTco5: 0
    };
    bucket.items.push({ domain, offer: best });
    bucket.subtotalInitial = Number((bucket.subtotalInitial + best.initialCheckoutUsd).toFixed(2));
    bucket.subtotalTco3 = Number((bucket.subtotalTco3 + best.tco3Usd).toFixed(2));
    bucket.subtotalTco5 = Number((bucket.subtotalTco5 + best.tco5Usd).toFixed(2));
    vendorBuckets.set(best.registrar.id, bucket);
  }

  const enabledRegistrars = options.enabledRegistrars || new Set(REGISTRARS.map((r) => r.id));
  const singleVendorTotals = [];

  for (const reg of REGISTRARS) {
    if (!enabledRegistrars.has(reg.id)) continue;
    let canSupportAll = true;
    let sumInitial = 0;
    let sumTco3 = 0;

    for (const domain of list) {
      const offer = getRankedOffersForTld(extractTld(domain), options).find((o) => o.registrar.id === reg.id);
      if (!offer) {
        canSupportAll = false;
        break;
      }
      sumInitial += offer.initialCheckoutUsd;
      sumTco3 += offer.tco3Usd;
    }

    if (canSupportAll) {
      singleVendorTotals.push({
        registrar: reg,
        sumInitial: Number(sumInitial.toFixed(2)),
        sumTco3: Number(sumTco3.toFixed(2))
      });
    }
  }

  singleVendorTotals.sort((a, b) => a.sumInitial - b.sumInitial);
  const cheapestSingle = singleVendorTotals[0] || null;
  const highestSingle = singleVendorTotals[singleVendorTotals.length - 1] || null;

  return {
    count: list.length,
    splitInitialTotal: Number(splitInitialTotal.toFixed(2)),
    splitTco3Total: Number(splitTco3Total.toFixed(2)),
    splitTco5Total: Number(splitTco5Total.toFixed(2)),
    vendorBuckets: Array.from(vendorBuckets.values()),
    cheapestSingle,
    highestSingle,
    savingsVsCheapestSingle: cheapestSingle
      ? Math.max(0, Number((cheapestSingle.sumInitial - splitInitialTotal).toFixed(2)))
      : 0,
    savingsVsHighestSingle: highestSingle
      ? Math.max(0, Number((highestSingle.sumInitial - splitInitialTotal).toFixed(2)))
      : 0
  };
}

export function buildCheckoutUrl(registrar, domain) {
  return registrar.urlTemplate.replace('{domain}', encodeURIComponent(domain));
}
