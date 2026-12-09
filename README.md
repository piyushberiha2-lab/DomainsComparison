# TLDScout Pro (MERN Stack)

Real-time bulk domain availability checker and 15-vendor live pricing comparison suite built with **MongoDB, Express, React, and Node.js**.

## Key Features

- **Authoritative Availability Engine**: Combines IANA RDAP bootstrap (`data.iana.org/rdap/dns.json`) with native Node.js DNS (`NS`, `SOA`, `A`) checks to eliminate false-positive "available" results on parked/unconfigured domains.
- **CORS-Free Express Proxies**: Server-side proxies for Porkbun Public Pricing API v3 (`400+` TLDs), live Frankfurter ECB FX rates, and optional Gemini Google Search Grounding price verification.
- **15-Vendor Price Comparison & TCO**: Compares 1st-year checkout (including 2-year minimums like `.ai`), annual renewals, renewal hike %, 3-year TCO, and 5-year TCO, with bulk-honest pricing (excluding $1 single-domain traps by default).
- **MongoDB + Graceful JSON Fallback**: Persists your Split Cart, Scan History, and User Preferences in MongoDB via Mongoose (`SavedDomain`, `ScanHistory`, `UserPreference`), and automatically falls back to `server/data/db.json` if MongoDB is offline.
- **Modern React + Vite UI**: Light & Dark theme support, expandable 15-vendor per-row drawers, RDAP/DNS Inspector slide-over, Scan History reloader, and CSV/JSON/Markdown exports.

## Quick Start

1. **Install dependencies** (already installed if cloned locally):
   ```bash
   npm install
   ```
2. **Configure environment (optional)**:
   Copy `.env.example` to `.env` if you want to customize `PORT`, `MONGODB_URI`, or `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
3. **Build the React frontend & start production server**:
   ```bash
   npm run build
   npm start
   ```
   Then open `http://127.0.0.1:5000`.

4. **Development mode (Express API + Vite HMR)**:
   ```bash
   npm run dev
   ```
   - Express API: `http://127.0.0.1:5000`
   - Vite React Dev Server: `http://127.0.0.1:5173`

5. **Run automated tests**:
   ```bash
   npm test
   ```

## Documentation

- [docs/CLOUDFLARE_DEPLOYMENT.md](docs/CLOUDFLARE_DEPLOYMENT.md) — Free deployment guide for Cloudflare Pages (React), Cloudflare Workers (Express + `cloudflare:node`), and MongoDB Atlas M0.
- [docs/ARCHITECTURE_AND_ANALYSIS.md](docs/ARCHITECTURE_AND_ANALYSIS.md) — Code analysis of the original prototype, bugs fixed, and MERN architecture details.
- [docs/VENDOR_API_KEYS_GUIDE.md](docs/VENDOR_API_KEYS_GUIDE.md) — Step-by-step guide to obtaining real-time API keys and feeds for all 10 vendors (Spaceship, Dynadot, SeekaHost, GoDaddy, Namecheap, BigRock, Name.com, Porkbun, Hostinger, Cloudflare).
