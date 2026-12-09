# Real-Time Vendor API Keys & Integration Guide (All 10 Registrars)

This guide explains how to obtain API keys (or public/partner feeds) for every one of your 10 selected registrars so your Express backend (`server/services/`) can pull real-time domain prices, promo offers, and live availability.

> **Security Tip:** Never put registrar API keys in React (`client/`). Always store them in `.env` on the Node/Express server (`server/`) and expose only sanitized prices/availability over `/api/*`.

---

## Summary Matrix

| # | Vendor | API Key Needed for Pricing? | Availability / Order API | Difficulty / Requirements |
|---|---|---|---|---|
| 1 | **Porkbun** | **No** (Public Pricing API) / **Yes** for availability | `api.porkbun.com/api/json/v3` | Instant (free account) |
| 2 | **Dynadot** | **Yes** (API v3 Key) | `api.dynadot.com/api3.json` | Easy (free account + IP whitelist) |
| 3 | **Name.com** | **Yes** (Username + API Token) | `api.name.com/v4` | Easy (free account, 2FA + API token) |
| 4 | **Spaceship** | **Yes** (API Key + Secret) | `spaceship.dev/api/v1` | Easy (Spaceship account -> API Manager) |
| 5 | **Cloudflare** | **Yes** (API Token + Account ID) | `api.cloudflare.com/client/v4` | Easy (at-cost pricing, registrar transfer/check) |
| 6 | **BigRock** | **Yes** (Reseller ID + Key) | LogicBoxes `httpapi.com/api` | Medium (BigRock Reseller account + IP whitelist) |
| 7 | **Namecheap** | **Yes** (API User + Key + IP) | `api.namecheap.com/xml.response` | Medium (requires ~$50 balance or 20+ domains) |
| 8 | **GoDaddy** | **Yes** (Key + Secret) | `api.godaddy.com/v1` | Restricted (availability API now requires 10+ or 50+ domains) |
| 9 | **SeekaHost** | No public retail pricing API | WHMCS / Partner Affiliate | Manual feed / WHMCS reseller API |
| 10 | **Hostinger** | No public retail domain-pricing API | Affiliate / Partner feed | Partner / Impact affiliate feed or scraper/sync |

---

## Step-by-Step: How to Get Each Vendor's API Key

### 1. Porkbun (Already Live in TLDScout!)
- **Public Pricing (No Key Required)**:
  - `POST https://api.porkbun.com/api/json/v3/pricing/get` returns all 400+ TLDs with live registration, renewal, transfer, and coupon prices. TLDScout already proxies and caches this automatically.
- **Availability / Domain Check Key**:
  1. Log into Porkbun -> **Account** -> **API Access**.
  2. Generate your `API Key` and `Secret API Key`.
  3. Enable API access per domain (or account-wide for checks via `/api/json/v3/domain/checkDomain/{domain}`).

### 2. Dynadot
1. Log into Dynadot -> **Tools** -> **API** (or **Account** -> **API Settings**).
2. Enable API access and generate your **API Key**.
3. Add your server's outbound public IPv4 address to the **IP Whitelist**.
4. **Endpoints to use**:
   - Domain check + pricing: `https://api.dynadot.com/api3.json?key=YOUR_KEY&command=search&domain0=example.com&show_price=1`
   - Full TLD price list: `command=tld_price` (returns live registration, renewal, and transfer prices).

### 3. Name.com (API v4)
1. Log into Name.com -> **Account** -> **Settings** -> **API Token** (under Security/Developer).
2. Enable 2FA if required, then click **Generate New Token**.
3. Copy your **Username** and **API Token** (HTTP Basic Auth).
4. **Endpoints to use**:
   - Bulk availability + live price check (up to 50 domains per call):
     `POST https://api.name.com/v4/domains:checkAvailability` with `{"domainNames": ["example.com", "example.ai"]}` — returns `purchasable`, `purchasePrice`, `renewalPrice`, and `premium`.

### 4. Spaceship
1. Log into Spaceship -> launch **API Manager** from the Launchpad (or **Profile -> API**).
2. Click **Create API Key** -> select scopes (`domains:read`, `domains:check`).
3. Copy your `X-API-Key` and `X-API-Secret`.
4. **Endpoints to use**:
   - Availability & pricing: `POST https://spaceship.dev/api/v1/domains/available` with `{"domains": ["example.com"]}` (or `GET /v1/domains/{domain}/available`).
   - Also supports checking promo/premium flags in real time.

### 5. Cloudflare Registrar
1. Log into Cloudflare Dashboard -> **My Profile** -> **API Tokens** -> **Create Token**.
2. Use a custom token with **Account -> Registrar: Domains (Read)** permission and note your **Account ID** from the dashboard URL.
3. **Endpoints to use**:
   - `GET https://api.cloudflare.com/client/v4/accounts/{account_id}/registrar/domains/{domain_name}`
   - *Note*: Cloudflare always bills **ICANN wholesale + registry cost** (0% markup), so prices only change when registries (Verisign, PIR, Identity Digital) adjust wholesale fees.

### 6. BigRock (LogicBoxes / ResellerClub Platform)
BigRock runs on the **LogicBoxes** platform, so retail accounts don't have an API—you need a free **BigRock Reseller** account:
1. Sign up at BigRock Reseller (`reseller.bigrock.in` or ResellerClub).
2. Go to **Settings -> API** -> generate your **API Key** and note your **Reseller ID**.
3. Whitelist your server IP address.
4. **Endpoints to use**:
   - Live customer pricing for all TLDs:
     `GET https://httpapi.com/api/products/customer-price.json?auth-userid=ID&api-key=KEY`
   - Live promo/coupon pricing:
     `GET https://httpapi.com/api/products/reseller-promo-price.json`
   - Domain availability:
     `GET https://httpapi.com/api/domains/available.json?auth-userid=ID&api-key=KEY&domain-name=example&tlds=com&tlds=in`

### 7. Namecheap
1. Log into Namecheap -> **Profile -> Tools -> Business & Dev -> Namecheap API Access**.
2. Toggle **API Access** ON.
   - *Account requirement*: Namecheap normally requires either **$50+ account balance**, **$50+ spent in the last 2 years**, or **20+ domains** in your account (you can also ask Live Support to enable API access for testing, or use `api.sandbox.namecheap.com` for free!).
3. Whitelist your server's IPv4 address.
4. **Endpoints to use**:
   - Live TLD pricing & promos: `namecheap.users.getPricing` (`ProductType=DOMAIN`, `ActionName=REGISTER` / `RENEW`).
   - Bulk availability (up to 50 domains): `namecheap.domains.check`.

### 8. GoDaddy
1. Go to `https://developer.godaddy.com/keys` -> create a **Production** API Key & Secret.
2. *Important restriction*: GoDaddy recently restricted the `GET /v1/domains/available` production endpoint to accounts holding **10+ or 50+ active domains** (lower-tier accounts get `403` on availability, though OTE sandbox works for testing).
3. **Alternative for live GoDaddy promos**: Use GoDaddy's **Affiliate / Commission Junction (CJ)** product feed or **Gemini Search Grounding** (`GEMINI_API_KEY` in `.env`) to refresh GoDaddy's public promo/renewal rates without needing 50 domains in a GoDaddy account.

### 9. SeekaHost
- SeekaHost uses a **WHMCS** billing portal (`portal.seekahost.co` / `seekahost.in`) and does not publish an open retail pricing REST API.
- **How to get real-time updates**:
  1. **If you are a SeekaHost Reseller / Partner**: Use WHMCS `GetTLDPricing` API (`includes/api.php` with `identifier` + `secret`).
  2. **Otherwise**: Update SeekaHost promos via a scheduled server job using **Affiliate Feed** or **Gemini Search Grounding** (`/api/pricing/sync` with `GEMINI_API_KEY`).

### 10. Hostinger
- Hostinger's public API (`developers.hostinger.com`) focuses on VPS/hosting management and does **not** expose an unauthenticated retail domain-pricing or coupon API.
- **How to get real-time updates**:
  1. Join the **Hostinger Affiliate / Partner Program** (Impact.com) to pull official promo codes and regional pricing sheets.
  2. Or configure `GEMINI_API_KEY` in `.env` so `/api/pricing/sync` checks Hostinger's live domain pricing pages on demand.

---

## Bonus: One-Key Shortcut for All Vendors Without 10 Separate Approvals
If you don't want to meet Namecheap's 20-domain threshold or GoDaddy's 50-domain threshold:
1. Keep **Porkbun** (free public pricing API — already active) + **Dynadot** + **Name.com** + **Spaceship** (all 3 give instant API access to normal accounts).
2. Add a single free/low-cost **`GEMINI_API_KEY`** in `.env` for `/api/pricing/sync` (Google Search Grounding) to fetch live pricing & flash promo codes for **GoDaddy, Hostinger, SeekaHost, BigRock, Namecheap, and Cloudflare** on demand!
