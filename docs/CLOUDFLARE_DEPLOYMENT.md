# Free MERN Stack Deployment Guide (Cloudflare Pages + Workers + MongoDB Atlas)

This repository is pre-configured to deploy for **$0/month** without buying a domain name:

| Layer | Platform | URL / Tier | Entry / Config |
|---|---|---|---|
| **MongoDB** | MongoDB Atlas | Free M0 Cluster (512 MB) | `MONGODB_URI` secret |
| **Express + Node.js** | Cloudflare Workers | `https://tldscout-api.<your-subdomain>.workers.dev` | [wrangler.jsonc](../wrangler.jsonc), [server/worker.js](../server/worker.js) |
| **React (Vite)** | Cloudflare Pages | `https://<your-project>.pages.dev` | [client/vite.config.js](../client/vite.config.js), [client/public/_redirects](../client/public/_redirects) |

---

## Step 1: Set Up MongoDB Atlas (Free M0)

1. Create a free account on **MongoDB Atlas** and deploy a **Free M0** cluster.
2. Under **Network Access**, add `0.0.0.0/0` (*Allow Access from Anywhere*) so Cloudflare Workers edge IPs can connect.
3. Under **Database Access**, create a database user with a username and password.
4. Click **Connect -> Drivers** and copy your `MONGODB_URI` connection string (e.g. `mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/tldscout?retryWrites=true&w=majority`).

---

## Step 2: Deploy Express Backend to Cloudflare Workers

The codebase already uses:
- Native **`mongodb` driver (`v6.15+`)** in [server/config/db.js](../server/config/db.js) and [server/services/storage.js](../server/services/storage.js) (instead of Mongoose) for minimal Worker startup/CPU overhead.
- **`httpServerHandler` (`cloudflare:node`)** in [server/worker.js](../server/worker.js).
- **HTTPS DoH fallback** in [server/services/domainEngine.js](../server/services/domainEngine.js) so `/api/domains/check` and `/api/domains/inspect` work on Cloudflare's edge without raw UDP sockets.

Run from the project root:

```bash
# 1. Authenticate Wrangler with your Cloudflare account
npx wrangler login

# 2. Set secrets (never hardcode these in source files)
npx wrangler secret put MONGODB_URI
npx wrangler secret put ALLOWED_ORIGIN   # e.g. https://tldscout.pages.dev (or * while testing)

# Optional: enable Gemini Search-Grounded live price sync
npx wrangler secret put GEMINI_API_KEY

# 3. Deploy the Worker
npm run deploy:api
```

Copy the live `https://tldscout-api.<your-subdomain>.workers.dev` URL printed in the terminal.

---

## Step 3: Deploy React Frontend to Cloudflare Pages

1. Push this repository to GitHub or GitLab.
2. Open **Cloudflare Dashboard -> Workers & Pages -> Create application -> Pages -> Connect to Git**.
3. Configure the build settings:
   - **Build command**: `npm run build`
   - **Build output directory**: `client/dist`
4. Under **Environment Variables**, add:
   - `VITE_API_URL` = `https://tldscout-api.<your-subdomain>.workers.dev`
5. Click **Save and Deploy**. Your React app will be live at `https://<your-project>.pages.dev` (with automatic SPA routing via [client/public/_redirects](../client/public/_redirects)).
6. Once you have your `*.pages.dev` URL, update your Worker CORS allowlist if needed:
   ```bash
   npx wrangler secret put ALLOWED_ORIGIN
   # Enter: https://<your-project>.pages.dev
   ```
