import { CURRENCY_META } from '@shared/catalog.js';

export function formatMoney(usdAmount, currency = 'USD', fxRates = {}) {
  const meta = CURRENCY_META[currency] || CURRENCY_META.USD;
  const rate = fxRates[currency] || meta.fallbackRate || 1;
  const converted = Number(usdAmount || 0) * rate;
  if (currency === 'JPY') {
    return `${meta.symbol}${Math.round(converted).toLocaleString()}`;
  }
  return `${meta.symbol}${converted.toFixed(2)}`;
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  return true;
}

export function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
