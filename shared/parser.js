import { MULTI_PART_SUFFIXES } from './catalog.js';

/**
 * Extracts the TLD / public suffix from a domain name.
 * Fixes the original indexOf('.') bug by checking multi-part suffixes first
 * and otherwise using lastIndexOf('.').
 */
export function extractTld(domain) {
  const lower = String(domain || '').toLowerCase().trim();
  if (!lower) return '.com';

  for (const multi of MULTI_PART_SUFFIXES) {
    if (lower.endsWith(multi) && lower.length > multi.length) {
      return multi;
    }
  }

  const lastDot = lower.lastIndexOf('.');
  if (lastDot === -1) return '.com';
  return lower.slice(lastDot);
}

/**
 * Normalizes a hostname with subdomains down to its registrable domain (SLD + TLD).
 * Example: "blog.smartlivingpath.com" -> "smartlivingpath.com"
 */
export function toRegistrableDomain(domain) {
  const lower = String(domain || '').toLowerCase().trim();
  if (!lower || !lower.includes('.')) return lower;

  const tld = extractTld(lower);
  if (!lower.endsWith(tld)) return lower;

  const prefix = lower.slice(0, lower.length - tld.length);
  const labels = prefix.split('.').filter(Boolean);
  if (labels.length === 0) return lower;
  return `${labels[labels.length - 1]}${tld}`;
}

export function extractLabel(domain) {
  const registrable = toRegistrableDomain(domain);
  const tld = extractTld(registrable);
  if (registrable.endsWith(tld)) {
    return registrable.slice(0, registrable.length - tld.length);
  }
  return registrable.split('.')[0] || '';
}

export function sanitizeToken(raw) {
  let s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  s = s.replace(/^["']+|["']+$/g, '').trim();
  s = s.replace(/^https?:\/\//, '');
  if (s.includes('@')) s = s.split('@').pop();
  s = s.replace(/^www\./, '');
  s = s.split('/')[0].split('?')[0].split('#')[0].split(':')[0];
  s = s.replace(/[^a-z0-9.-]/g, '');
  s = s.replace(/^\.+|\.+$/g, '').replace(/\.{2,}/g, '.');
  return s;
}

export function isValidExactDomain(token) {
  if (!token || !token.includes('.') || token.length > 253) return false;
  const parts = token.split('.');
  if (parts.length < 2) return false;
  if (parts.some((p) => !p || p.length > 63 || p.startsWith('-') || p.endsWith('-'))) return false;
  const lastTld = parts[parts.length - 1];
  return lastTld.length >= 2 && /^[a-z]{2,63}$/.test(lastTld);
}

export function isValidKeyword(token) {
  if (!token || token.includes('.') || token.length > 63) return false;
  return /^[a-z0-9-]+$/.test(token) && !token.startsWith('-') && !token.endsWith('-');
}

export function buildTargetList(rawText, options = {}) {
  const { selectedTlds = new Set(), expandFullDomains = false } = options;

  const rawTokens = String(rawText || '')
    .split(/[\n,;|\t\s]+/)
    .map((t) => sanitizeToken(t))
    .filter(Boolean);

  const exactDomains = [];
  const keywords = [];
  const targets = [];
  const seenDomains = new Set();

  const addTarget = (domain) => {
    const normalized = toRegistrableDomain(domain);
    if (!isValidExactDomain(normalized)) return;
    if (!seenDomains.has(normalized)) {
      seenDomains.add(normalized);
      targets.push({ domain: normalized, tld: extractTld(normalized) });
    }
  };

  for (const tok of rawTokens) {
    if (isValidExactDomain(tok)) {
      const registrable = toRegistrableDomain(tok);
      exactDomains.push(registrable);
      addTarget(registrable);

      if (expandFullDomains && selectedTlds.size > 0) {
        const baseLabel = extractLabel(registrable);
        if (baseLabel) {
          for (const ext of selectedTlds) {
            addTarget(`${baseLabel}${ext}`);
          }
        }
      }
    } else if (isValidKeyword(tok)) {
      keywords.push(tok);
      for (const ext of selectedTlds) {
        addTarget(`${tok}${ext}`);
      }
    }
  }

  return { exactDomains, keywords, targets };
}
