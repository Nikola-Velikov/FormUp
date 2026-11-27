import { z } from "zod";
import { ApiError } from "./errors";

export async function parseJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new ApiError(415, "INVALID_INPUT", "Очаква се JSON заявка.");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "INVALID_INPUT", "Тялото на заявката не е валиден JSON.");
  }
  return schema.parse(body);
}

export function parsePagination(url: URL) {
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 20)));
  return { page, limit, skip: (page - 1) * limit };
}

export const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Използвай дата във формат ГГГГ-ММ-ДД.");
