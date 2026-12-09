import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { apiRouter } from './routes/api.js';

let clientDistDir = '';
try {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  clientDistDir = path.resolve(__dirname, '..', 'client', 'dist');
} catch {
  clientDistDir = '';
}

function buildCorsOptions() {
  const raw = String(process.env.ALLOWED_ORIGIN || '').trim();
  if (!raw || raw === '*') {
    return { origin: '*' };
  }
  const allowlist = raw.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  return {
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const clean = origin.replace(/\/+$/, '');
      if (allowlist.includes(clean) || clean.endsWith('.pages.dev')) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    }
  };
}

export function createApp({ beforeApi } = {}) {
  const app = express();

  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: '512kb' }));

  if (typeof beforeApi === 'function') {
    app.use('/api', beforeApi);
  }

  app.use('/api', apiRouter);

  try {
    if (clientDistDir && fs.existsSync(clientDistDir)) {
      app.use(express.static(clientDistDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        res.sendFile(path.join(clientDistDir, 'index.html'));
      });
    }
  } catch {
    // Edge runtime (Cloudflare Workers) serves API routes only; Cloudflare Pages serves frontend
  }

  app.use((err, _req, res, _next) => {
    console.error('[Server Error]', err);
    res.status(500).json({ ok: false, error: err?.message || 'Internal server error' });
  });

  return app;
}
