let csrfToken = "";

export function setVendorCsrfToken(token: string) {
  csrfToken = token;
}

export class VendorApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
  ) {
    super(message);
  }
}

export async function vendorRequest<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(!["GET", "HEAD"].includes(method) && csrfToken
        ? { "X-CSRF-Token": csrfToken }
        : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data as {
      error?: string;
      code?: string;
    } | null;
    if (
      response.status === 401 &&
      !path.endsWith("/auth/login") &&
      !path.endsWith("/auth/session")
    )
      window.dispatchEvent(new Event("foleoo:vendor-unauthenticated"));
    throw new VendorApiError(
      error?.error || "Something went wrong. Try again.",
      response.status,
      error?.code || "REQUEST_FAILED",
    );
  }
  return data as T;
}
