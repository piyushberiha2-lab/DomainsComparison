import test from 'node:test';
import assert from 'node:assert/strict';
import { getRankedOffersForTld, optimizeSplitCart } from '../shared/pricing.js';

test('getRankedOffersForTld doubles 1st-year price for 2-year minimum .ai domains', () => {
  const offers = getRankedOffersForTld('.ai', { rankMode: 'firstYear' });
  const spaceship = offers.find((o) => o.registrar.id === 'spaceship');
  assert.ok(spaceship);
  assert.equal(spaceship.minYears, 2);
  assert.equal(spaceship.initialCheckoutUsd, Number((68.98 * 2).toFixed(2)));
  assert.equal(spaceship.tco3Usd, Number((68.98 * 2 + 71.98).toFixed(2)));
  assert.equal(spaceship.tco5Usd, Number((68.98 * 2 + 71.98 * 3).toFixed(2)));
});

test('getRankedOffersForTld excludes conditional promos by default and applies when enabled', () => {
  const bulkHonest = getRankedOffersForTld('.com', { includeConditionalPromos: false });
  const godaddyBulk = bulkHonest.find((o) => o.registrar.id === 'godaddy');
  assert.equal(godaddyBulk.initialCheckoutUsd, 11.99);
  assert.equal(godaddyBulk.usingCondPromo, false);

  const withPromos = getRankedOffersForTld('.com', { includeConditionalPromos: true });
  assert.equal(withPromos[0].initialCheckoutUsd, 4.99);
  assert.equal(withPromos[0].usingCondPromo, true);
});

test('getRankedOffersForTld applies live API overrides, live condPromo, and marks unknown TLDs as estimated', () => {
  const liveMap = new Map([
    [
      'porkbun:.com',
      {
        first: 11.81,
        condPromo: 10.81,
        promoCode: 'AWESOMENESS',
        renew: 11.81,
        source: 'Porkbun Live API',
        code: 'Live API Rate'
      }
    ]
  ]);
  const bulkOffers = getRankedOffersForTld('.com', { liveVendorPrices: liveMap, includeConditionalPromos: false });
  const pbBulk = bulkOffers.find((o) => o.registrar.id === 'porkbun');
  assert.equal(pbBulk.initialCheckoutUsd, 11.81);
  assert.equal(pbBulk.priceConfidence, 'live');

  const promoOffers = getRankedOffersForTld('.com', { liveVendorPrices: liveMap, includeConditionalPromos: true });
  const pbPromo = promoOffers.find((o) => o.registrar.id === 'porkbun');
  assert.equal(pbPromo.initialCheckoutUsd, 10.81);
  assert.equal(pbPromo.code, 'AWESOMENESS');

  const unknownOffers = getRankedOffersForTld('.unicornxyz');
  assert.equal(unknownOffers[0].priceConfidence, 'estimated');
});

test('optimizeSplitCart routes mixed TLDs across lowest-cost vendors and computes savings', () => {
  const plan = optimizeSplitCart(['alpha.com', 'beta.in', 'gamma.org'], {
    rankMode: 'firstYear',
    includeConditionalPromos: false
  });
  assert.equal(plan.count, 3);
  assert.ok(plan.vendorBuckets.length >= 2);
  assert.ok(plan.splitInitialTotal > 0);
  assert.ok(plan.savingsVsHighestSingle >= plan.savingsVsCheapestSingle);
});
