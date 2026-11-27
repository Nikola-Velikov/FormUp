import { randomUUID } from "node:crypto";
import { ZodError } from "zod";

export type ApiErrorCode =
  | "INVALID_INPUT"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "SUBSCRIPTION_REQUIRED"
  | "EMAIL_UNVERIFIED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "STALE_VERSION"
  | "EXTERNAL_SERVICE_ERROR"
  | "INTERNAL_ERROR";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function apiErrorResponse(error: unknown, requestId = randomUUID()) {
  if (error instanceof ApiError) {
    return Response.json(
      { error: { code: error.code, message: error.message, details: error.details, requestId } },
      { status: error.status, headers: { "x-request-id": requestId } },
    );
  }
  if (error instanceof ZodError) {
    return Response.json(
      {
        error: {
          code: "INVALID_INPUT",
          message: "Провери въведените данни.",
          fieldErrors: error.flatten().fieldErrors,
          requestId,
        },
      },
      { status: 400, headers: { "x-request-id": requestId } },
    );
  }
  console.error(`[${requestId}]`, error);
  return Response.json(
    { error: { code: "INTERNAL_ERROR", message: "Възникна неочаквана грешка.", requestId } },
    { status: 500, headers: { "x-request-id": requestId } },
  );
}

export async function withApiHandler(handler: () => Promise<Response>) {
  const requestId = randomUUID();
  try {
    const response = await handler();
    response.headers.set("x-request-id", requestId);
    return response;
  } catch (error) {
    return apiErrorResponse(error, requestId);
  }
}
