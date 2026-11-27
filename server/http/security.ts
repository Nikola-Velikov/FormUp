import { timingSafeEqual } from "node:crypto";
import { getEnv } from "@/server/config/env";
import { ApiError } from "./errors";

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function assertTrustedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const expected = new URL(getEnv().APP_URL).origin;
  if (!safeEqual(origin, expected)) {
    throw new ApiError(403, "FORBIDDEN", "Заявката е от непозволен източник.");
  }
}

export function assertCronSecret(request: Request) {
  const expected = getEnv().CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || !supplied || !safeEqual(supplied, expected)) {
    throw new ApiError(401, "UNAUTHORIZED", "Невалиден служебен достъп.");
  }
}
