"use client";

export class ApiHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
  }
}

export async function readApiJson<T>(
  response: Response,
  fallbackMessage: string,
): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverError =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : null;
    throw new ApiHttpError(response.status, serverError ?? fallbackMessage);
  }

  return payload as T;
}

export function redirectToLogin() {
  const currentPath = `${window.location.pathname}${window.location.search}`;
  const target =
    currentPath && !currentPath.startsWith("/login")
      ? `/login?next=${encodeURIComponent(currentPath)}`
      : "/login";
  window.location.assign(target);
}
