# TLDScout Pro — Code Analysis & MERN Architecture Documentation

## 1. Analysis of the Original Prototype (`TLDScout` Single-File HTML)

The original code was a single ~1,100-line standalone HTML file containing inline Tailwind CDN configuration, an inline script IIFE, hardcoded pricing tables, and browser-only network requests.

### Strengths Identified
- Clear bulk-honest pricing philosophy (`includeConditionalPromos` off by default so `$1` single-domain or 3-year lock-in promos do not mislead bulk buyers).
- Proper handling of 2-year minimum registration rules (`.ai`).
- Multi-vendor Split Cart optimization comparing split checkout against single-vendor totals.
- Multi-currency conversion and rich RDAP/DNS inspection modal.

### Critical Bugs & Limitations Found

| # | Area | Problem in Original Code | Impact |
|---|---|---|---|
| 1 | **Availability False Positives** | `checkDomainLiveAvailability()` checked Google & Cloudflare DoH `NS` records first and immediately returned `available` whenever both returned `NXDOMAIN` (`Status: 3`), **before** querying RDAP. | Registered domains that are parked, on `clientHold`/`serverHold`, or have no configured nameservers were falsely reported as **Available**. |
| 2 | **Network Errors Marked as Taken** | On DoH/RDAP timeout or failure, the function fell through to `return { status: 'taken', sourceLabel: 'Zone Delegated' }`. | Transient network failures silently showed domains as **Taken** with no way to distinguish errors or retry. |
| 3 | **Subdomain Parsing Bug** | `extractTld(domain)` used `lower.indexOf('.')` instead of `lastIndexOf('.')`. | Subdomains like `blog.smartlivingpath.com` produced `.smartlivingpath.com` as the TLD instead of `.com`, breaking pricing lookup. |
| 4 | **Porkbun API CORS Block** | Browser `fetch('https://api.porkbun.com/api/json/v3/pricing/get')` fails in browsers because Porkbun's API does not emit `Access-Control-Allow-Origin` headers. | Live Porkbun pricing silently failed in browser-only mode. |
| 5 | **Broken Gemini API Calls** | `LiveVendorPriceEngine.syncTldsFromWeb()` hardcoded `const apiKey = ''` and executed 3 exponential backoff retries (`1s + 2s + 4s`). | Every TLD sync wasted ~7 seconds retrying guaranteed `400/403` errors and failed silently. |
| 6 | **DOM Thrashing (`O(N²)`)** | `spawnWorker()` called `UI.renderResultsTable()` after every single domain completion, rebuilding the entire `<tbody>` via `innerHTML`. | Scanning large lists caused UI flicker, lost scroll/focus state, and unnecessary CPU work. |
| 7 | **Synthetic Pricing Presented as Real** | `computeRealisticCustomPrice()` generated prices for unknown TLDs via string hashing (`hash % 14`) without distinguishing estimates from verified prices. | Users could mistake synthetic fallback estimates for verified registrar quotes. |
| 8 | **Zero Persistence & Single-File Coupling** | All state lived in an in-memory IIFE object; UI, data, network, and Tailwind runtime CDN were coupled in one file. | Refreshing the page wiped the Split Cart, vendor presets, and scan history. |

---

## 2. What Was Built & Improved (MERN Stack Architecture)

The application has been refactored into a clean, modular **MERN Stack (MongoDB, Express, React, Node.js)** application with shared pure-JS domain logic and automated tests.

### Directory Structure

```text
e:\DomainsComparison\
├── package.json                     # Root scripts (start, dev, build, test)
├── .env.example                     # PORT, MONGODB_URI, GEMINI_API_KEY
├── shared/                          # Shared pure ES modules (used by Server, Client & Tests)
│   ├── catalog.js                   # 15 registrars, 13 core TLDs, baselines, currencies
│   ├── parser.js                    # Fixed domain/subdomain/CSV/keyword parser
│   └── pricing.js                   # 1Y/3Y/5Y TCO engine, confidence badges, split-cart optimizer
├── server/                          # Express + Node.js + MongoDB (Mongoose)
│   ├── index.js                     # Server bootstrap
│   ├── app.js                       # Express middleware, CORS, static dist serving
│   ├── config/db.js                 # Mongoose connector with graceful offline detection
│   ├── models/
│   │   ├── SavedDomain.js           # Split Cart schema
│   │   ├── ScanHistory.js           # Bulk scan snapshot schema
│   │   └── UserPreference.js        # User settings schema
│   ├── services/
│   │   ├── domainEngine.js          # IANA RDAP bootstrap + Node DNS + Porkbun/FX/Gemini proxies + TTL cache
│   │   └── storage.js               # Unified repository (MongoDB primary + local JSON fallback)
│   └── routes/api.js                # REST API endpoints (/api/*)
├── client/                          # React 18 + Vite frontend
│   ├── index.html
│   ├── vite.config.js               # /api proxy to Express + @shared alias
│   └── src/
│       ├── App.jsx                  # State, concurrent scan queue, keyboard shortcuts
│       ├── main.jsx
│       ├── styles/app.css           # Self-contained Light + Dark theme CSS (no Tailwind CDN)
│       ├── services/api.js          # Typed REST client
│       ├── utils/format.js          # Currency formatting, clipboard, file download
│       └── components/
│           ├── Header.jsx           # Storage badge, Live Sync, Theme toggle, API Logs
│           ├── SearchPanel.jsx      # Bulk textarea, CSV/TXT upload, TLD pills, Datamuse ideas
│           ├── ResultsTable.jsx     # Row-level 15-vendor drawer, confidence badges, retry button
│           ├── VendorMatrix.jsx     # 15-vendor matrix, 3 spotlight cards, 5-Yr TCO, perk filters
│           ├── SplitCart.jsx        # Multi-vendor cart optimizer + CSV/JSON/Markdown export
│           ├── ScanHistory.jsx      # Persistent scan history tab with 1-click reload
│           ├── InspectorDrawer.jsx  # Slide-over RDAP + DNS (A/AAAA/NS/MX/TXT/SOA) viewer
│           └── SettingsModal.jsx    # MERN diagnostics, theme & optional Gemini API key
└── tests/                           # Node built-in test runner suite (`node --test`)
    ├── parser.test.js
    ├── pricing.test.js
    └── api.test.js
```

---

## 3. Detailed Improvements Implemented

### A. Authoritative Domain Availability Engine (`server/services/domainEngine.js`)
1. **IANA RDAP Bootstrap**: Fetches and caches `https://data.iana.org/rdap/dns.json` (24h TTL) to resolve each TLD directly to its authoritative registry RDAP server before falling back to `rdap.org`.
2. **RDAP-First + DNS Cross-Check**:
   - `RDAP 200` -> `taken` (`RDAP Registered`, confidence: `verified`).
   - `RDAP 404` + no active DNS -> `available` (`RDAP 404 Verified`, confidence: `verified`).
   - `RDAP 404` + active DNS -> `taken` (`DNS Delegated (RDAP 404)`, confidence: `likely`).
   - RDAP unsupported (certain ccTLDs) -> checks native Node `dns.Resolver` (`1.1.1.1`, `8.8.8.8`) for `NS`, `SOA`, and `A` records.
   - Network failures / timeouts -> returns `status: 'error'` with a **Retry** button in the UI instead of falsely marking as `taken`.

### B. CORS-Free Server Proxies & Caching
- **Porkbun v3 API Proxy (`/api/pricing/porkbun`)**: Runs server-side over HTTPS, normalizing 400+ live TLDs with a 6-hour TTL cache.
- **FX Proxy (`/api/pricing/fx`)**: Fetches Frankfurter ECB rates (with fallback to currency CDN) with a 1-hour TTL cache.
- **Optional Gemini Sync (`/api/pricing/sync`)**: Validates that `GEMINI_API_KEY` (server `.env`) or `x-gemini-api-key` (client Settings modal) is present before calling Gemini, returning a clear `400` diagnostic instead of wasting 7 seconds on unauthenticated retries.

### C. Fixed Domain & Subdomain Parser (`shared/parser.js`)
- Uses `MULTI_PART_SUFFIXES` (expanded to 15 common suffixes like `.co.uk`, `.com.au`, `.co.in`, `.co.jp`, `.com.sg`) and `lastIndexOf('.')` so subdomains like `blog.smartlivingpath.com` and `shop.brand.co.uk` normalize cleanly to `smartlivingpath.com` and `brand.co.uk`.
- Strips CSV quotes, URL schemes, ports, paths, and email prefixes before validation.

### D. Transparent Pricing & 5-Year TCO (`shared/pricing.js`)
- Added **5-Year TCO** alongside 1st-year checkout and 3-year TCO.
- Added `priceConfidence` (`live`, `verified`, `baseline`, `estimated`) so custom unknown TLDs are explicitly badged `Est.` rather than presented as live quotes.
- Extracted `optimizeSplitCart()` into a pure, unit-tested function used by both UI and tests.

### E. MongoDB Persistence + Resilient JSON Fallback (`server/services/storage.js`)
- Defines three Mongoose models (`SavedDomain`, `ScanHistory`, `UserPreference`).
- Automatically detects whether MongoDB is reachable (`serverSelectionTimeoutMS: 2500`). If MongoDB is offline, it transparently persists Cart, Scan History, and Preferences to `server/data/db.json` and displays the active storage mode in the Header and Settings modal.

### F. React 18 + Self-Contained CSS (`client/`)
- Replaced Tailwind runtime CDN with a lightweight CSS variable design system (`client/src/styles/app.css`) supporting **Light and Dark themes** with zero external style dependencies.
- Added a **Scan History** tab (`ScanHistory.jsx`), **Settings & Diagnostics** modal (`SettingsModal.jsx`), and **Markdown export** alongside CSV and JSON in `SplitCart.jsx`.
