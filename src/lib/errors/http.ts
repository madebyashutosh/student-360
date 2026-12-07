import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AppError } from "./app-error";

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export function toErrorResponse(err: unknown): NextResponse<ApiErrorBody> {
  if (err instanceof ZodError) {
    err = AppError.validation("Invalid request", err.issues);
  }
  if (err instanceof AppError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status },
    );
  }
  console.error("Unhandled error", err);
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } },
    { status: 500 },
  );
}

export function ok<T>(data: T, init?: { status?: number; meta?: unknown }) {
  return NextResponse.json(
    { data, ...(init?.meta ? { meta: init.meta } : {}) },
    { status: init?.status ?? 200 },
  );
}

/** Wraps a Route Handler so thrown errors become the standard error envelope. */
export function handle<Args extends unknown[]>(
  fn: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw AppError.validation("Invalid request", result.error.issues);
  }
  return result.data;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw AppError.validation("Request body must be valid JSON");
  }
}
