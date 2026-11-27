import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { requireEnv } from "@/server/config/env";

export function createOpaqueToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string) {
  return createHmac("sha256", requireEnv("SESSION_SECRET")).update(token).digest("hex");
}

export function normalizeEmail(email: string) {
  return email.trim().toLocaleLowerCase("en-US");
}
