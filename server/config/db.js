import { MongoClient } from 'mongodb';

let client = null;
let db = null;
let mongoConnected = false;
let lastMongoError = null;
let lastAttemptedUri = null;
let connectingPromise = null;

/**
 * Connects using the native MongoDB driver (v6.15+), compatible with both
 * standard Node.js servers and Cloudflare Workers (nodejs_compat).
 */
export async function connectDB(uriOverride) {
  const uri = uriOverride || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tldscout';

  if (!uri || process.env.DISABLE_MONGO === 'true') {
    mongoConnected = false;
    lastMongoError = 'MongoDB disabled by configuration';
    return false;
  }

  if (mongoConnected && db && lastAttemptedUri === uri) {
    return true;
  }

  if (connectingPromise && lastAttemptedUri === uri) {
    return connectingPromise;
  }

  lastAttemptedUri = uri;
  connectingPromise = (async () => {
    try {
      client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 2500,
        connectTimeoutMS: 2500
      });
      await client.connect();
      db = client.db();
      await db.command({ ping: 1 });
      mongoConnected = true;
      lastMongoError = null;
      console.log(`[MongoDB] Connected: ${db.databaseName}`);
      return true;
    } catch (err) {
      mongoConnected = false;
      db = null;
      lastMongoError = err?.message || 'Unable to connect to MongoDB';
      console.warn(`[MongoDB] Offline (${lastMongoError}). Using fallback store.`);
      return false;
    } finally {
      connectingPromise = null;
    }
  })();

  return connectingPromise;
}

export function getDb() {
  return mongoConnected ? db : null;
}

export function isMongoConnected() {
  return Boolean(mongoConnected && db);
}

export function getMongoStatus() {
  return {
    connected: isMongoConnected(),
    mode: isMongoConnected() ? 'mongodb' : 'fallback',
    error: isMongoConnected() ? null : lastMongoError
  };
}
