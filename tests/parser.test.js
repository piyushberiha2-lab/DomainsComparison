import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTargetList,
  extractLabel,
  extractTld,
  sanitizeToken,
  toRegistrableDomain
} from '../shared/parser.js';

test('extractTld handles standard TLDs, subdomains, and multi-part ccTLDs', () => {
  assert.equal(extractTld('smartlivingpath.com'), '.com');
  assert.equal(extractTld('blog.smartlivingpath.com'), '.com');
  assert.equal(extractTld('shop.brand.co.uk'), '.co.uk');
  assert.equal(extractTld('portal.company.com.au'), '.com.au');
});

test('toRegistrableDomain strips subdomains cleanly while preserving multi-part suffixes', () => {
  assert.equal(toRegistrableDomain('api.v2.example.com'), 'example.com');
  assert.equal(toRegistrableDomain('www.shop.brand.co.uk'), 'brand.co.uk');
  assert.equal(extractLabel('blog.smartlivingpath.info'), 'smartlivingpath');
});

test('sanitizeToken strips URLs, ports, paths, and CSV quotes', () => {
  assert.equal(sanitizeToken('"https://www.Example.COM:8443/path?a=1"'), 'example.com');
  assert.equal(sanitizeToken('user@mail.domain.io'), 'mail.domain.io');
});

test('buildTargetList parses mixed domains, URLs, and keywords without duplicates', () => {
  const raw = `
    https://www.smartlivingpath.com/home
    blog.smartlivingpath.com
    "restorelivingpath.info"
    freshidea
  `;

  const withoutSelected = buildTargetList(raw, { selectedTlds: new Set(), expandFullDomains: false });
  assert.deepEqual(
    withoutSelected.targets.map((t) => t.domain),
    ['smartlivingpath.com', 'restorelivingpath.info']
  );

  const withSelected = buildTargetList(raw, {
    selectedTlds: new Set(['.ai', '.dev']),
    expandFullDomains: false
  });
  assert.deepEqual(
    withSelected.targets.map((t) => t.domain),
    ['smartlivingpath.com', 'restorelivingpath.info', 'freshidea.ai', 'freshidea.dev']
  );
});
