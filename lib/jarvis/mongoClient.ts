// lib/jarvis/mongoClient.ts
import { MongoClient } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var __jarvis_mongo: { client: MongoClient | null; promise: Promise<MongoClient> | null } | undefined;
}

function cache() {
  if (!globalThis.__jarvis_mongo) {
    globalThis.__jarvis_mongo = { client: null, promise: null };
  }
  return globalThis.__jarvis_mongo;
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("mongo_not_configured");

  const c = cache();
  if (c.client) return c.client;
  if (c.promise) return c.promise;

  c.promise = MongoClient.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  }).then((client) => {
    c.client = client;
    c.promise = null;
    return client;
  });
  return c.promise;
}
