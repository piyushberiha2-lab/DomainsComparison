# TLDScout Pro (DomainsComparison — MERN Stack)

Real-time bulk domain availability checker and multi-vendor live pricing comparison suite built with **MongoDB, Express/Cloudflare Workers, React, and Node.js**.

## Key Features

- **Authoritative Availability Engine**: Combines IANA RDAP bootstrap (`data.iana.org/rdap/dns.json`) with DNS/DoH (`NS`, `SOA`, `A`) checks to eliminate false-positive "available" results on parked/unconfigured domains.
- **Live Vendor Pricing & Deals**: Pulls real-time TLD pricing, coupons, and flash offers from **Porkbun**, **Spaceship**, **Dynadot**, **Name.com**, and **Cloudflare Registrar**, plus curated baselines for **GoDaddy**, **Namecheap**, **BigRock**, **Hostinger**, and **SeekaHost**.
- **Multi-Vendor TCO & Split Cart**: Compares 1st-year checkout (including 2-year minimums like `.ai`), annual renewals, renewal hike %, 3-year TCO, and 5-year TCO, with bulk-honest pricing.
- **MongoDB Atlas + Graceful Fallback**: Persists Split Cart, Scan History, and User Preferences using the native `mongodb` driver (`v6.15+`), with automatic fallback when MongoDB is offline.
- **Modern React + Vite UI**: Light & Dark theme support, vendor-grouped Deals & Live Offers with live countdowns, RDAP/DNS Inspector slide-over, Scan History reloader, and CSV/JSON/Markdown exports.

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment (optional)**:
   Copy `.env.example` to `.env` to set `PORT`, `MONGODB_URI`, or vendor API keys.
3. **Build the React frontend & start local server**:
   ```bash
   npm run build
   npm start
   ```
   Then open `http://127.0.0.1:5000`.
4. **Development mode (Express API + Vite HMR)**:
   ```bash
   npm run dev
   ```
5. **Run automated tests**:
   ```bash
   npm test
   ```

## Documentation

- [docs/CLOUDFLARE_DEPLOYMENT.md](docs/CLOUDFLARE_DEPLOYMENT.md) — Free deployment guide for Cloudflare Workers + Static Assets + MongoDB Atlas M0.
- [docs/ARCHITECTURE_AND_ANALYSIS.md](docs/ARCHITECTURE_AND_ANALYSIS.md) — Code analysis of the original prototype, bugs fixed, and MERN architecture details.
- [docs/VENDOR_API_KEYS_GUIDE.md](docs/VENDOR_API_KEYS_GUIDE.md) — Step-by-step guide to obtaining real-time API keys and feeds for all 10 vendors.
