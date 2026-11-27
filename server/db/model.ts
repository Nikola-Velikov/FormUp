import "server-only";
import mongoose, { type Model, type Schema } from "mongoose";

export function getModel<T>(name: string, schema: Schema<T>): Model<T> {
  const existing = mongoose.models[name] as Model<T> | undefined;

  if (existing && process.env.NODE_ENV === "production") return existing;

  // Next.js re-evaluates server modules during Fast Refresh, while Mongoose keeps
  // compiled models in its process-wide registry. Recompile in development so a
  // changed strict schema is used immediately instead of retaining stale paths.
  if (existing) mongoose.deleteModel(name);

  return mongoose.model<T>(name, schema);
}
