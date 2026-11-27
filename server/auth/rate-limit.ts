import "server-only";
import { createHash } from "node:crypto";
import { connectToDatabase } from "@/server/db/mongoose";
import { RateLimit } from "@/server/db/models";
import { ApiError } from "@/server/http/errors";

export function clientFingerprint(request: Request, scope: string) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const agent = request.headers.get("user-agent") ?? "unknown";
  return createHash("sha256").update(`${scope}:${forwarded}:${agent}`).digest("hex");
}

export async function enforceRateLimit(key: string, limit: number, windowMs: number) {
  await connectToDatabase();
  const now = new Date();
  const resetAt = new Date(Date.now() + windowMs);
  let record = await RateLimit.findOneAndUpdate(
    { key, resetAt: { $gt: now } },
    { $inc: { count: 1 } },
    { returnDocument: "after" },
  );
  if (!record) {
    record = await RateLimit.findOneAndUpdate(
      { key },
      { $set: { count: 1, resetAt } },
      { returnDocument: "after", upsert: true },
    );
  }
  if (record.count > limit) {
    throw new ApiError(429, "RATE_LIMITED", "Направени са твърде много опити. Изчакай и опитай отново.");
  }
}
