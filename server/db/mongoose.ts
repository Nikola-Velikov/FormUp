import "server-only";
import mongoose from "mongoose";
import { requireEnv } from "@/server/config/env";

type MongooseCache = {
  connection: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};

const globalWithMongoose = globalThis as typeof globalThis & {
  __formupMongoose?: MongooseCache;
};

const cache = globalWithMongoose.__formupMongoose ?? {
  connection: null,
  promise: null,
};

if (process.env.NODE_ENV !== "production") {
  globalWithMongoose.__formupMongoose = cache;
}

mongoose.set("strictQuery", true);
// All query filters are assembled by server code after Zod/identifier validation.
// Mongoose's global sanitizeFilter option rewrites legitimate operators such as
// {$gt: date} to {$eq: {$gt: date}}, which then causes CastError for Date fields.
// Keep strictQuery enabled and never pass request objects directly as filters.
mongoose.set("sanitizeFilter", false);

export async function connectToDatabase() {
  if (cache.connection) return cache.connection;
  if (!cache.promise) {
    cache.promise = mongoose
      .connect(requireEnv("MONGODB_URI"), {
        maxPoolSize: 10,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 8_000,
        socketTimeoutMS: 30_000,
        autoIndex: process.env.NODE_ENV !== "production",
      })
      .catch((error) => {
        cache.promise = null;
        throw error;
      });
  }
  cache.connection = await cache.promise;
  return cache.connection;
}

export async function disconnectFromDatabase() {
  if (process.env.NODE_ENV !== "test") return;
  await mongoose.disconnect();
  cache.connection = null;
  cache.promise = null;
}
