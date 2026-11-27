# AI architecture

Gemini is an optional, bounded component. `server/ai/gemini.ts` uses the current `@google/genai` SDK, configurable model IDs, timeouts, structured JSON responses, Zod validation, and safe external-service errors.

## Trust boundary

Images, visible text, user notes, and imported names are untrusted data. Prompts explicitly prevent those values from becoming instructions. AI responses never directly authorize access, activate subscriptions, calculate nutrient totals, or mark meals/workouts complete.

## Food recognition

An uploaded image is validated, rotated, resized, converted to WebP, stripped of metadata, and stored privately. Gemini receives the image as a separate image input and returns a strict schema with estimated ingredients, quantities, confidence, uncertainty, and nutrients. The user must review and confirm before a `Meal` is created.

## Planning

The server builds a compact snapshot from profile, preferences, active plans, recent meals, workouts, and recovery. Deterministic targets remain authoritative. Gemini may phrase conservative meal/recovery suggestions. The response is discarded if the user's data revision changed during processing; the last valid plan or deterministic fallback remains available.

## Observability and failure

Prompt versions and model IDs are recorded. `AiUsage` records request status without storing private prompt content. Missing credentials, timeouts, invalid schemas, and provider failures return bounded errors or fall back where safe. No hardcoded model name assumes a currently available model.
