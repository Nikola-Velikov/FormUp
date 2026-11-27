import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getEnv, requireEnv } from "@/server/config/env";
import { ApiError } from "@/server/http/errors";

let client: GoogleGenAI | undefined;
let clientApiKey: string | undefined;

function getClient() {
  const apiKey = requireEnv("GEMINI_API_KEY");
  if (!client || clientApiKey !== apiKey) {
    client = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { retryOptions: { attempts: 1 } },
    });
    clientApiKey = apiKey;
  }
  return client;
}

type ProviderError = { name?: string; message?: string; status?: number; code?: string | number; error?: unknown; body?: string };

function providerError(error: unknown): ProviderError {
  return typeof error === "object" && error !== null ? error as ProviderError : {};
}

function isTransient(error: unknown) {
  const value = providerError(error);
  if (value.name === "AbortError" || value.name === "APIUserAbortError" || value.name?.includes("Timeout")) return false;
  return value.name?.startsWith("APIConnection") === true
    || value.name === "InternalServerError"
    || [408, 500, 502, 503, 504].includes(value.status ?? Number(value.code));
}

function logProviderFailure(operation: string, error: unknown, attempt: number) {
  const value = providerError(error);
  const providerBody = typeof value.error === "object" && value.error !== null
    ? value.error as { message?: unknown; error?: { message?: unknown } }
    : undefined;
  let responseBody: { message?: unknown; error?: { message?: unknown } } | undefined;
  try {
    if (typeof value.body === "string") {
      responseBody = JSON.parse(value.body) as typeof responseBody;
    }
  } catch {
    responseBody = undefined;
  }
  const providerMessage = [value.message, providerBody?.message, providerBody?.error?.message, responseBody?.message, responseBody?.error?.message]
    .find((message): message is string => typeof message === "string");
  let reason: string | undefined;
  if (providerMessage) {
    reason = providerMessage
      ?.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED]")
      .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
      .replace(/\b[A-Za-z0-9+/]{120,}={0,2}\b/g, "[REDACTED]")
      .slice(0, 300);
  }
  // Provider response messages are extracted from structured error bodies only.
  console.error("[Gemini] request failed", {
    operation,
    attempt,
    name: value.name ?? "UnknownError",
    status: value.status ?? null,
    code: value.code ?? null,
    reason: reason ?? null,
  });
}

async function withTransientRetry<T>(operation: string, run: () => Promise<T>) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      logProviderFailure(operation, error, attempt);
      if (attempt === 2 || !isTransient(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  throw lastError;
}

function toPublicGeminiError(error: unknown) {
  const value = providerError(error);
  const status = value.status ?? Number(value.code);
  if (value.name === "AbortError" || value.name === "APIUserAbortError" || value.name?.includes("Timeout")) {
    return new ApiError(504, "EXTERNAL_SERVICE_ERROR", "Анализът отне твърде дълго. Опитай отново.");
  }
  if (status === 401 || status === 403) {
    return new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Услугата за анализ не е конфигурирана правилно.");
  }
  if (status === 404) {
    return new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Настроеният AI модел не е достъпен.");
  }
  if (status === 429) {
    return new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Лимитът на услугата за анализ е достигнат. Опитай отново след малко.");
  }
  if ([500, 502, 503, 504].includes(status) || value.name === "InternalServerError") {
    return new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Услугата за анализ е временно натоварена. Опитай отново след малко.");
  }
  if (value.name?.startsWith("APIConnection")) {
    return new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Няма сигурна връзка с услугата за анализ. Опитай отново след малко.");
  }
  return new ApiError(502, "EXTERNAL_SERVICE_ERROR", "Услугата за изкуствен интелект временно не е достъпна.");
}

export async function generateStructured<T>(input: {
  prompt: string;
  schema: z.ZodType<T>;
  jsonSchema: Record<string, unknown>;
  model?: string;
  image?: { data: Buffer; mimeType: string };
  timeoutMs?: number;
}) {
  const contents = input.image
    ? [{
        role: "user",
        parts: [
          { inlineData: { data: input.image.data.toString("base64"), mimeType: input.image.mimeType } },
          { text: input.prompt },
        ],
      }]
    : input.prompt;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 45_000);
  try {
    const response = await withTransientRetry("structured-output", () => getClient().models.generateContent({
      model: input.model ?? requireEnv("GEMINI_MODEL"),
      contents,
      config: {
        abortSignal: controller.signal,
        responseMimeType: "application/json",
        responseJsonSchema: input.jsonSchema,
        temperature: 0.2,
        maxOutputTokens: 4096,
      },
    }));
    if (!response.text) throw new SyntaxError("Gemini returned no structured text");
    return input.schema.parse(JSON.parse(response.text));
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      throw new ApiError(502, "EXTERNAL_SERVICE_ERROR", "Полученият AI отговор не е в очаквания формат.");
    }
    if (error instanceof ApiError) throw error;
    throw toPublicGeminiError(error);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateImage(prompt: string) {
  const env = getEnv();
  if (!env.AI_IMAGE_GENERATION_ENABLED) {
    throw new ApiError(503, "EXTERNAL_SERVICE_ERROR", "Генерирането на изображения е изключено.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const interaction = await withTransientRetry("image-generation", () => getClient().interactions.create(
      { model: requireEnv("GEMINI_IMAGE_MODEL"), input: prompt },
      { signal: controller.signal },
    ));
    const encoded = interaction.output_image?.data;
    if (!encoded) throw new SyntaxError("Gemini returned no image");
    return Buffer.from(encoded, "base64");
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new ApiError(502, "EXTERNAL_SERVICE_ERROR", "Илюстративното изображение не можа да бъде генерирано.");
    }
    if (error instanceof ApiError) throw error;
    throw toPublicGeminiError(error);
  } finally {
    clearTimeout(timer);
  }
}
