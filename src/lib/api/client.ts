export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fieldErrors: Record<string, string> = {},
    /** Raw `error.details` of the response, e.g. the impact of a date change that needs confirmation. */
    readonly details?: unknown,
  ) {
    super(message);
  }
}

interface Issue {
  path?: (string | number)[];
  message?: string;
}

async function unwrap<T>(response: Response): Promise<T> {
  if (response.status === 401) {
    window.location.assign(`/login?callbackUrl=${encodeURIComponent(window.location.pathname)}&reason=expired`);
    throw new ApiClientError("Session expired", 401);
  }

  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (json as { error?: { message?: string; details?: unknown } } | null)?.error;
    const fieldErrors: Record<string, string> = {};
    if (Array.isArray(error?.details)) {
      for (const issue of error.details as Issue[]) {
        const key = issue.path?.join(".");
        if (key && issue.message && !(key in fieldErrors)) fieldErrors[key] = issue.message;
      }
    }
    throw new ApiClientError(error?.message ?? "Request failed", response.status, fieldErrors, error?.details);
  }
  return (json as { data: T }).data;
}

/** Browser-side wrapper for the `{ data } | { error }` envelope used by every Route Handler. */
export async function apiRequest<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  return unwrap<T>(response);
}

/** Multipart upload (the browser sets the boundary header). */
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return unwrap<T>(await fetch(path, { method: "POST", body: form, credentials: "same-origin" }));
}
