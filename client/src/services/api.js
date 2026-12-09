const API_BASE = String(import.meta.env?.VITE_API_URL || '').replace(/\/+$/, '');

function apiUrl(path) {
  return `${API_BASE}${path}`;
}

async function requestJson(path, options = {}) {
  const res = await fetch(apiUrl(path), options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok && data?.error) {
    const err = new Error(data.error);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return { status: res.status, data };
}

export const ApiClient = {
  getHealth: () => requestJson('/api/health'),
  checkDomain: (domain) => requestJson(`/api/domains/check?domain=${encodeURIComponent(domain)}`),
  inspectDomain: (domain) => requestJson(`/api/domains/inspect?domain=${encodeURIComponent(domain)}`),
  getPorkbunPricing: () => requestJson('/api/pricing/porkbun'),
  getDynadotPricing: () => requestJson('/api/pricing/dynadot'),
  getNamecomPricing: () => requestJson('/api/pricing/namecom'),
  getAllLivePricing: () => requestJson('/api/pricing/live'),
  getFxRates: () => requestJson('/api/pricing/fx'),
  getDeals: () => requestJson('/api/deals'),
  syncGeminiPrices: ({ tlds, vendorIds, apiKey }) =>
    requestJson('/api/pricing/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'x-gemini-api-key': apiKey } : {})
      },
      body: JSON.stringify({ tlds, vendorIds })
    }),

  /* MongoDB / Storage-backed Cart */
  getCart: () => requestJson('/api/cart'),
  addToCart: (domains) =>
    requestJson('/api/cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domains })
    }),
  removeFromCart: (domain) => requestJson(`/api/cart/${encodeURIComponent(domain)}`, { method: 'DELETE' }),
  clearCart: () => requestJson('/api/cart', { method: 'DELETE' }),

  /* MongoDB / Storage-backed Scan History */
  getHistory: () => requestJson('/api/history'),
  saveHistory: (entry) =>
    requestJson('/api/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry)
    }),
  deleteHistory: (id) => requestJson(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  /* MongoDB / Storage-backed User Preferences */
  getPreferences: () => requestJson('/api/preferences'),
  savePreferences: (prefs) =>
    requestJson('/api/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prefs)
    })
};
