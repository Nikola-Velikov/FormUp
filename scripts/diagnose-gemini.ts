import { loadEnvConfig } from "@next/env";
import { GoogleGenAI } from "@google/genai";
import sharp from "sharp";
import { z } from "zod";

loadEnvConfig(process.cwd());

const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim();

function fail(message: string): never {
  console.error(`[Gemini diagnostic] ${message}`);
  process.exit(1);
}

function safeError(error: unknown) {
  if (typeof error !== "object" || error === null) return { name: "UnknownError", status: null };
  const value = error as { name?: string; message?: string; status?: number; code?: string | number; error?: unknown; body?: string };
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
  return { name: value.name ?? "UnknownError", status: value.status ?? value.code ?? null, reason };
}

async function main() {
  if (!apiKey) fail("GEMINI_API_KEY is not configured.");
  if (!model) fail("GEMINI_MODEL is not configured.");

  console.log(`[Gemini diagnostic] Configuration found. Model: ${model}. API key is present (value hidden).`);
  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: { retryOptions: { attempts: 1 } },
  });
  try {
  const text = await ai.models.generateContent({
    model,
    contents: "Reply with exactly OK.",
    config: { abortSignal: AbortSignal.timeout(30_000), maxOutputTokens: 16, temperature: 0 },
  });
  if (!text.text) fail("The text request returned no text output.");
  console.log(`[Gemini diagnostic] Text request succeeded. Model version: ${text.modelVersion ?? model}.`);

  const image = await sharp({
    create: { width: 48, height: 48, channels: 3, background: { r: 220, g: 30, b: 30 } },
  }).png().toBuffer();
  const resultSchema = z.object({ visible: z.boolean(), color: z.string().min(1) });
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [
      { inlineData: { data: image.toString("base64"), mimeType: "image/png" } },
      { text: "Inspect this test image. Return whether a solid color is visible and name the dominant color." },
    ] }],
    config: {
      abortSignal: AbortSignal.timeout(30_000),
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        required: ["visible", "color"],
        properties: { visible: { type: "boolean" }, color: { type: "string" } },
      },
      maxOutputTokens: 128,
      temperature: 0,
    },
  });
  if (!response.text) fail("The image request returned no structured output.");
  resultSchema.parse(JSON.parse(response.text));
  console.log("[Gemini diagnostic] Image input and structured output succeeded and passed validation.");
  } catch (error) {
    const details = safeError(error);
    console.error(`[Gemini diagnostic] Request failed. Name: ${details.name}; status/code: ${details.status ?? "not reported"}; reason: ${details.reason ?? "not reported"}.`);
    if (Number(details.status) === 404) {
      try {
        const pager = await ai.models.list({ config: { pageSize: 100, queryBase: true, abortSignal: AbortSignal.timeout(30_000) } });
        const available: string[] = [];
        for await (const item of pager) {
          if (item.name?.includes("flash")) available.push(item.name.replace(/^models\//, ""));
        }
        console.error(`[Gemini diagnostic] Flash models visible to this API key: ${available.join(", ") || "none"}.`);
      } catch {
        console.error("[Gemini diagnostic] The accessible model list could not be read.");
      }
    }
    process.exitCode = 1;
  }
}

void main();
