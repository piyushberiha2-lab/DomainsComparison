/**
 * Cloudflare Workers Entry Point (Express + Node.js Compatibility)
 *
 * Uses `httpServerHandler` from `cloudflare:node` and injects Worker secrets
 * (`MONGODB_URI`, `GEMINI_API_KEY`, `ALLOWED_ORIGIN`) cleanly on first request.
 */

import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

const app = createApp({
  beforeApi: async (_req, _res, next) => {
    try {
      const secretKeys = [
        'ALLOWED_ORIGIN',
        'GEMINI_API_KEY',
        'DYNADOT_API_KEY',
        'SPACESHIP_API_KEY',
        'SPACESHIP_API_SECRET',
        'NAMECOM_USERNAME',
        'NAMECOM_API_TOKEN'
      ];
      for (const k of secretKeys) {
        if (env?.[k] && !process.env[k]) {
          process.env[k] = String(env[k]);
        }
      }
      if (env?.MONGODB_URI) {
        process.env.MONGODB_URI = String(env.MONGODB_URI);
        await connectDB(String(env.MONGODB_URI));
      } else {
        process.env.DISABLE_MONGO = 'true';
      }
      next();
    } catch (err) {
      next(err);
    }
  }
});

export default httpServerHandler(app);
