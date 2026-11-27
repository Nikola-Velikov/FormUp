import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("authentication primitives", () => {
  beforeAll(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("SESSION_SECRET", "test-secret-with-at-least-thirty-two-characters");
  });

  it("hashes passwords with Argon2id and rejects a wrong password", async () => {
    const { hashPassword, verifyPassword } = await import("../server/auth/password");
    const hash = await hashPassword("Correct-horse-42!");
    expect(hash).toContain("$argon2id$");
    expect(await verifyPassword(hash, "Correct-horse-42!")).toBe(true);
    expect(await verifyPassword(hash, "wrong-password")).toBe(false);
  });

  it("creates high-entropy opaque tokens and stores only stable HMAC hashes", async () => {
    const { createOpaqueToken, hashToken } = await import("../server/auth/tokens");
    const first = createOpaqueToken();
    const second = createOpaqueToken();
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThan(40);
    expect(hashToken(first)).toBe(hashToken(first));
    expect(hashToken(first)).not.toBe(hashToken(second));
    expect(hashToken(first)).not.toContain(first);
  });

  it("does not rewrite validated server-authored MongoDB operators", async () => {
    const mongoose = (await import("mongoose")).default;
    await import("../server/db/mongoose");
    const now = new Date("2026-11-27T10:45:32.435Z");
    expect(mongoose.get("strictQuery")).toBe(true);
    expect(mongoose.get("sanitizeFilter")).toBe(false);
    expect(mongoose.sanitizeFilter({ resetAt: { $gt: now } })).toEqual({ resetAt: { $eq: { $gt: now } } });
  });

  it("indexes optional idempotency identifiers only when they contain strings", async () => {
    const { Subscription, WorkoutSessionModel } = await import("../server/db/models");
    const subscriptionIndexes = Subscription.schema.indexes();
    const workoutIndexes = WorkoutSessionModel.schema.indexes();

    expect(Subscription.schema.path("stripeCustomerId").options.default).toBeUndefined();
    expect(Subscription.schema.path("stripeSubscriptionId").options.default).toBeUndefined();
    expect(subscriptionIndexes).toContainEqual([
      { stripeCustomerId: 1 },
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { stripeCustomerId: { $type: "string" } },
      }),
    ]);
    expect(subscriptionIndexes).toContainEqual([
      { stripeSubscriptionId: 1 },
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { stripeSubscriptionId: { $type: "string" } },
      }),
    ]);
    expect(workoutIndexes).toContainEqual([
      { userId: 1, completionKey: 1 },
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { completionKey: { $type: "string" } },
      }),
    ]);
  });

  it("requires legal consent only when registering", async () => {
    const { loginSchema, registerSchema } = await import("../server/auth/schemas");
    expect(loginSchema.safeParse({ email: "test@example.com", password: "password" }).success).toBe(true);
    expect(registerSchema.safeParse({
      firstName: "Тест",
      lastName: "Потребител",
      email: "test@example.com",
      password: "Secure-pass-42",
      confirmPassword: "Secure-pass-42",
      termsAccepted: false,
    }).success).toBe(false);
    expect(registerSchema.safeParse({
      firstName: "Тест",
      lastName: "Потребител",
      email: "test@example.com",
      password: "Secure-pass-42",
      confirmPassword: "Secure-pass-42",
      termsAccepted: true,
    }).success).toBe(true);
  });

  it("classifies disabled EmailJS server requests without exposing recipients", async () => {
    const { classifyEmailJsFailure } = await import("../server/services/email-verification-service");
    expect(classifyEmailJsFailure({
      status: 403,
      text: "API calls are disabled for non-browser applications for user@example.com",
    })).toEqual({
      code: "NON_BROWSER_REQUESTS_DISABLED",
      status: 403,
      text: "API calls are disabled for non-browser applications for [email]",
    });
    expect(classifyEmailJsFailure({
      status: 403,
      text: "API access in strict mode, but no Private Key was provided",
    }).code).toBe("PRIVATE_KEY_REQUIRED");
  });
});
