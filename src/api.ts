import type { ImageUploadResponse } from "../shared/plan.js";
let csrfToken = "";
export function setCsrfToken(value: string) {
  csrfToken = value;
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public requestId?: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  url: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(!["GET", "HEAD"].includes(method)
        ? { "X-CSRF-Token": csrfToken }
        : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data as {
      error?: string;
      code?: string;
      requestId?: string;
    } | null;
    if (response.status === 401)
      window.dispatchEvent(new Event("folio:unauthenticated"));
    throw new ApiError(
      error?.error || "Something went wrong. Try again.",
      response.status,
      error?.code || "REQUEST_FAILED",
      error?.requestId,
    );
  }
  return data as T;
}
export async function uploadImage(
  venueId: string,
  image: Blob,
): Promise<ImageUploadResponse> {
  const response = await fetch(`/api/venues/${venueId}/images`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": image.type, "X-CSRF-Token": csrfToken },
    body: image,
  });
  const data = (await response.json()) as
    | (Partial<ImageUploadResponse> & {
        error?: string;
        code?: string;
        requestId?: string;
      })
    | null;
  if (!response.ok || !data?.url || data.imagesUsed === undefined) {
    if (response.status === 401)
      window.dispatchEvent(new Event("folio:unauthenticated"));
    throw new ApiError(
      data?.error || "Could not upload this photo.",
      response.status,
      data?.code || "UPLOAD_FAILED",
      data?.requestId,
    );
  }
  return data as ImageUploadResponse;
}
export function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Try again.";
}
