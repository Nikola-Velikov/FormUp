import "server-only";
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import nodemailer from "nodemailer";
import { getEnv } from "@/server/config/env";
import { connectToDatabase } from "@/server/db/mongoose";
import {
  PasswordReset,
  Session,
  Subscription,
  User,
  UserPreferences,
  UserProfile,
  UserSettings,
} from "@/server/db/models";
import { ApiError } from "@/server/http/errors";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createOpaqueToken, hashToken, normalizeEmail } from "@/server/auth/tokens";

export async function registerUser(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  termsAccepted: true;
}) {
  await connectToDatabase();
  const normalizedEmail = normalizeEmail(input.email);
  if (await User.exists({ normalizedEmail })) {
    throw new ApiError(409, "CONFLICT", "Вече има акаунт с този имейл адрес.");
  }
  let user;
  try {
    const acceptedAt = new Date();
    user = await User.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: normalizedEmail,
      normalizedEmail,
      passwordHash: await hashPassword(input.password),
      termsAcceptedAt: acceptedAt,
      privacyAcceptedAt: acceptedAt,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, "CONFLICT", "Вече има акаунт с този имейл адрес.");
    }
    throw error;
  }
  try {
    const results = await Promise.allSettled([
      UserProfile.create({ userId: user._id }),
      UserPreferences.create({ userId: user._id }),
      UserSettings.create({ userId: user._id }),
      Subscription.create({ userId: user._id }),
    ]);
    const failed = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failed) throw failed.reason;
  } catch (error) {
    await Promise.allSettled([
      UserProfile.deleteMany({ userId: user._id }),
      UserPreferences.deleteMany({ userId: user._id }),
      UserSettings.deleteMany({ userId: user._id }),
      Subscription.deleteMany({ userId: user._id }),
      User.deleteOne({ _id: user._id }),
    ]);
    throw error;
  }
  return user;
}

export async function authenticateUser(email: string, password: string) {
  await connectToDatabase();
  const user = await User.findOne({ normalizedEmail: normalizeEmail(email) }).select("+passwordHash");
  const valid = user ? await verifyPassword(user.passwordHash, password) : false;
  if (!user || !valid || user.status !== "ACTIVE") {
    throw new ApiError(401, "UNAUTHORIZED", "Невалиден имейл или парола.");
  }
  user.lastLoginAt = new Date();
  await user.save();
  return user;
}

export async function changePassword(userId: Types.ObjectId, currentPassword: string, newPassword: string) {
  await connectToDatabase();
  const user = await User.findById(userId).select("+passwordHash");
  if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) {
    throw new ApiError(400, "INVALID_INPUT", "Текущата парола е неправилна.");
  }
  user.passwordHash = await hashPassword(newPassword);
  await user.save();
}

export async function createPasswordReset(email: string) {
  await connectToDatabase();
  const user = await User.findOne({ normalizedEmail: normalizeEmail(email) });
  if (!user) return { delivered: false };
  const token = createOpaqueToken(40);
  await PasswordReset.create({
    userId: user._id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });
  const delivered = await deliverPasswordReset(user.email, token);
  return { delivered, token: process.env.NODE_ENV === "development" && !delivered ? token : undefined };
}

async function deliverPasswordReset(email: string, token: string) {
  const env = getEnv();
  if (!env.SMTP_HOST || !env.SMTP_PORT || !env.SMTP_FROM) return false;
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
  });
  const url = new URL("/reset-password", env.APP_URL);
  url.searchParams.set("token", token);
  await transport.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: "Възстановяване на паролата за FormUp",
    text: `Използвай тази връзка до 30 минути: ${url.toString()}`,
  });
  return true;
}

export async function completePasswordReset(token: string, password: string) {
  await connectToDatabase();
  const reset = await PasswordReset.findOne({
    tokenHash: hashToken(token),
    usedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!reset) throw new ApiError(400, "INVALID_INPUT", "Връзката е невалидна или е изтекла.");
  const user = await User.findById(reset.userId).select("+passwordHash");
  if (!user) throw new ApiError(404, "NOT_FOUND", "Акаунтът не е намерен.");
  user.passwordHash = await hashPassword(password);
  reset.usedAt = new Date();
  await Promise.all([
    user.save(),
    reset.save(),
    Session.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } }),
    PasswordReset.updateMany({ userId: user._id, _id: { $ne: reset._id }, usedAt: null }, { $set: { usedAt: new Date() } }),
  ]);
}

export function hashIp(ip: string) {
  return createHash("sha256").update(ip).digest("hex");
}

function isDuplicateKeyError(error: unknown): error is { code: number } {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}
