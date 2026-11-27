import "server-only";
import emailjs from "@emailjs/nodejs";
import { Types } from "mongoose";
import { EmailVerificationToken, Session, User } from "@/server/db/models";
import { connectToDatabase } from "@/server/db/mongoose";
import { getEnv, requireEnv } from "@/server/config/env";
import { createOpaqueToken, hashToken, normalizeEmail } from "@/server/auth/tokens";
import { ApiError } from "@/server/http/errors";

export type EmailDeliveryFailureCode =
  | "CONFIGURATION_REQUIRED"
  | "PRIVATE_KEY_REQUIRED"
  | "NON_BROWSER_REQUESTS_DISABLED"
  | "PROVIDER_AUTHENTICATION_FAILED"
  | "PROVIDER_RATE_LIMITED"
  | "RECIPIENT_REJECTED"
  | "PROVIDER_ERROR";

export function classifyEmailJsFailure(error: unknown): {
  code: EmailDeliveryFailureCode;
  status: number | null;
  text: string;
} {
  const candidate = typeof error === "object" && error !== null
    ? error as { status?: unknown; text?: unknown; message?: unknown }
    : {};
  const status = typeof candidate.status === "number" ? candidate.status : null;
  const rawText = typeof candidate.text === "string"
    ? candidate.text
    : typeof candidate.message === "string"
      ? candidate.message
      : "Unknown EmailJS error";
  const text = rawText
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .slice(0, 160);
  const normalized = text.toLowerCase();
  const code: EmailDeliveryFailureCode =
    normalized.includes("non-browser") || normalized.includes("api calls are disabled")
      ? "NON_BROWSER_REQUESTS_DISABLED"
      : normalized.includes("private key")
        ? "PRIVATE_KEY_REQUIRED"
      : status === 401 || status === 403
        ? "PROVIDER_AUTHENTICATION_FAILED"
        : status === 429
          ? "PROVIDER_RATE_LIMITED"
          : status === 422 || normalized.includes("recipient")
            ? "RECIPIENT_REJECTED"
            : "PROVIDER_ERROR";
  return { code, status, text };
}

function emailJsConfigured() {
  return emailJsConfigurationFailure() === null;
}

function emailJsConfigurationFailure(): EmailDeliveryFailureCode | null {
  const env = getEnv();
  if (!env.EMAILJS_SERVICE_ID || !env.EMAILJS_VERIFICATION_TEMPLATE_ID || !env.EMAILJS_PUBLIC_KEY) {
    return "CONFIGURATION_REQUIRED";
  }
  // A masked value copied from the EmailJS dashboard contains bullet/non-ASCII
  // characters and is not an API credential. Strict server mode requires the
  // actual private key.
  if (!env.EMAILJS_PRIVATE_KEY || !/^[\x21-\x7E]+$/.test(env.EMAILJS_PRIVATE_KEY)) {
    return "PRIVATE_KEY_REQUIRED";
  }
  return null;
}

export async function requestEmailVerification(userId: Types.ObjectId) {
  await connectToDatabase();
  const env = getEnv();
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  const email = normalizeEmail(user.pendingEmail ?? user.email);
  if (!user.pendingEmail && user.emailVerifiedAt) return { status: "ALREADY_VERIFIED" as const, delivered: false };
  const latest = await EmailVerificationToken.findOne({ userId, consumedAt: null, revokedAt: null }).sort({ createdAt: -1 });
  if (latest && Date.now() - latest.createdAt.getTime() < env.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS * 1000) {
    const retryAfterSeconds = Math.ceil(
      (env.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS * 1000 - (Date.now() - latest.createdAt.getTime())) / 1000,
    );
    throw new ApiError(429, "RATE_LIMITED", `Изчакай ${retryAfterSeconds} сек. преди ново изпращане.`, { retryAfterSeconds });
  }
  await EmailVerificationToken.updateMany(
    { userId, consumedAt: null, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
  const token = createOpaqueToken(40);
  const record = await EmailVerificationToken.create({
    userId,
    email,
    tokenHash: hashToken(`email-verification:${token}`),
    expiresAt: new Date(Date.now() + env.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000),
    lastDeliveryAttemptAt: new Date(),
  });
  const configurationFailure = emailJsConfigurationFailure();
  if (configurationFailure) {
    record.deliveryStatus = "FAILED";
    record.deliveryFailureCode = configurationFailure;
    record.deliveryReference = configurationFailure;
    await record.save();
    return {
      status: "CONFIGURATION_REQUIRED" as const,
      delivered: false,
      failureReason: configurationFailure,
      developmentToken: env.NODE_ENV === "development" ? token : undefined,
    };
  }
  const confirmationUrl = new URL("/verify-email", env.APP_URL);
  confirmationUrl.searchParams.set("token", token);
  let result: Awaited<ReturnType<typeof emailjs.send>>;
  try {
    result = await emailjs.send(
      requireEnv("EMAILJS_SERVICE_ID"),
      requireEnv("EMAILJS_VERIFICATION_TEMPLATE_ID"),
      {
        to_email: email,
        email,
        user_email: email,
        recipient_email: email,
        to_name: user.firstName,
        name: user.firstName,
        verification_url: confirmationUrl.toString(),
        verification_link: confirmationUrl.toString(),
        expires_hours: env.EMAIL_VERIFICATION_TTL_HOURS,
        app_name: "FormUp",
      },
      { publicKey: requireEnv("EMAILJS_PUBLIC_KEY"), privateKey: requireEnv("EMAILJS_PRIVATE_KEY") },
    );
  } catch (error) {
    const failure = classifyEmailJsFailure(error);
    record.deliveryStatus = "FAILED";
    record.deliveryFailureCode = failure.code;
    record.deliveryReference = `${failure.status ?? "ERROR"}:${failure.text}`.slice(0, 200);
    await record.save();
    console.error(`[email-verification] EmailJS request failed: ${JSON.stringify(failure)}`);
    return { status: "DELIVERY_FAILED" as const, delivered: false, failureReason: failure.code };
  }
  // Keep the persisted legacy status for hot-reload compatibility. The API
  // reports ACCEPTED because EmailJS 200 does not confirm inbox delivery.
  record.deliveryStatus = "SENT";
  record.deliveryFailureCode = null;
  record.deliveryReference = `${result.status}:${result.text}`.slice(0, 200);
  await record.save();
  return { status: "ACCEPTED" as const, accepted: true, delivered: false };
}

export async function inspectEmailVerification(userId: Types.ObjectId) {
  const user = await User.findById(userId).lean();
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  const latest = await EmailVerificationToken.findOne({ userId }).sort({ createdAt: -1 }).lean();
  return {
    verified: Boolean(user.emailVerifiedAt),
    email: user.pendingEmail ?? user.email,
    pendingEmail: user.pendingEmail,
    lastDeliveryStatus: latest?.deliveryStatus ?? null,
    lastDeliveryFailureCode: latest?.deliveryFailureCode ?? null,
    expiresAt: latest?.expiresAt ?? null,
    configurationReady: emailJsConfigured(),
  };
}

export async function confirmEmailVerification(userId: Types.ObjectId, token: string) {
  await connectToDatabase();
  const record = await EmailVerificationToken.findOne({
    userId,
    tokenHash: hashToken(`email-verification:${token}`),
  }).select("+tokenHash");
  if (!record || record.revokedAt || record.consumedAt) {
    throw new ApiError(400, "INVALID_INPUT", "Линкът за потвърждение е невалиден или вече е използван.");
  }
  if (record.expiresAt <= new Date()) throw new ApiError(400, "INVALID_INPUT", "Линкът за потвърждение е изтекъл.");
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  const expected = normalizeEmail(user.pendingEmail ?? user.email);
  if (record.email !== expected) throw new ApiError(409, "CONFLICT", "Имейл адресът е променен. Изпрати нов линк.");
  const changingEmail = Boolean(user.pendingEmail);
  if (user.pendingEmail) {
    user.email = user.pendingEmail;
    user.normalizedEmail = normalizeEmail(user.pendingEmail);
    user.pendingEmail = null;
  }
  user.emailVerifiedAt = new Date();
  record.consumedAt = new Date();
  await Promise.all([
    user.save(),
    record.save(),
    EmailVerificationToken.updateMany({ userId, _id: { $ne: record._id }, consumedAt: null }, { $set: { revokedAt: new Date() } }),
    ...(changingEmail ? [Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } })] : []),
  ]);
  return { verified: true, email: user.email };
}

export async function beginEmailChange(userId: Types.ObjectId, email: string) {
  const normalized = normalizeEmail(email);
  if (await User.exists({ normalizedEmail: normalized, _id: { $ne: userId } })) {
    throw new ApiError(409, "CONFLICT", "Вече има акаунт с този имейл адрес.");
  }
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { pendingEmail: normalized, emailVerifiedAt: null, verificationRequiredSince: new Date() } },
    { returnDocument: "after" },
  );
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  return requestEmailVerification(userId);
}
