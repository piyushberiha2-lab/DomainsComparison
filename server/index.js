import 'dotenv/config';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { buildLiveDeals, fetchAllLiveVendorPricing } from './services/domainEngine.js';

const PORT = Number(process.env.PORT || 5000);

function start() {
  const app = createApp();
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`TLDScout MERN API & Web Server listening on http://127.0.0.1:${PORT}`);
    // Connect DB and pre-warm live Porkbun/Cloudflare pricing & deals in background
    connectDB().catch(() => {});
    fetchAllLiveVendorPricing()
      .then((res) => {
        const pb = res.vendors?.porkbun;
        const sp = res.vendors?.spaceship;
        const cf = res.vendors?.cloudflare;
        console.log(
          `[Live Pricing] Porkbun=${pb?.ok ? pb.count + ' TLDs' : pb?.error}, Spaceship=${sp?.ok ? sp.count + ' TLDs' : sp?.error}, Cloudflare=${cf?.ok ? cf.count + ' TLDs' : cf?.error}`
        );
        return buildLiveDeals();
      })
      .catch(() => {});
  });
}

start();
