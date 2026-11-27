import "server-only";
import { cookies } from "next/headers";
import { Types } from "mongoose";
import { getEnv } from "@/server/config/env";
import { connectToDatabase } from "@/server/db/mongoose";
import { Session, Subscription, User } from "@/server/db/models";
import { ApiError } from "@/server/http/errors";
import { createOpaqueToken, hashToken } from "./tokens";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function createSession(userId: Types.ObjectId, request?: Request) {
  await connectToDatabase();
  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await Session.create({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
    lastActivityAt: new Date(),
    userAgent: request?.headers.get("user-agent")?.slice(0, 500) ?? null,
  });
  const env = getEnv();
  const cookieStore = await cookies();
  cookieStore.set(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    priority: "high",
  });
  return expiresAt;
}

export async function clearSessionCookie() {
  const env = getEnv();
  const cookieStore = await cookies();
  cookieStore.set(env.SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
}

export async function getSessionContext() {
  const token = (await cookies()).get(getEnv().SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  await connectToDatabase();
  const session = await Session.findOne({
    tokenHash: hashToken(token),
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;
  const user = await User.findById(session.userId);
  if (!user || user.status !== "ACTIVE") return null;
  const subscription = await Subscription.findOne({ userId: user._id }).lean();
  if (Date.now() - session.lastActivityAt.getTime() > 15 * 60 * 1000) {
    session.lastActivityAt = new Date();
    await session.save();
  }
  return { session, user, subscription };
}

export async function requireUser() {
  const context = await getSessionContext();
  if (!context) throw new ApiError(401, "UNAUTHORIZED", "Необходим е вход в акаунта.");
  return context;
}

export async function revokeCurrentSession() {
  const token = (await cookies()).get(getEnv().SESSION_COOKIE_NAME)?.value;
  if (token) {
    await connectToDatabase();
    await Session.updateOne({ tokenHash: hashToken(token) }, { $set: { revokedAt: new Date() } });
  }
  await clearSessionCookie();
}

export async function revokeAllSessions(userId: Types.ObjectId) {
  await connectToDatabase();
  await Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await clearSessionCookie();
}

export async function requireEntitlement() {
  const context = await requireUser();
  const env = getEnv();
  const devAccess = env.NODE_ENV !== "production" && env.DEV_ACCESS_ENABLED;
  if (!devAccess && !context.user.emailVerifiedAt) {
    throw new ApiError(403, "EMAIL_UNVERIFIED", "Потвърди имейл адреса си, за да продължиш.");
  }
  if (!devAccess && !context.subscription?.entitlementActive) {
    throw new ApiError(402, "SUBSCRIPTION_REQUIRED", "Необходим е активен абонамент.");
  }
  return context;
}
