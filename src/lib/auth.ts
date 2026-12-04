import type { NextResponse } from "next/server";

export type AuthRole = "WAITER" | "KITCHEN" | "CASHIER" | "ADMIN";

export type SessionIdentity = {
  userId: string;
  fullName: string;
  role: AuthRole;
};

export type SessionPayload = SessionIdentity & { expiresAt: number };

export const AUTH_COOKIE_NAME = "restaurant_session";
export const AUTH_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

export function getHomePathForRole(role: AuthRole) {
  if (role === "ADMIN") return "/admin/menu";
  if (role === "CASHIER") return "/cashier";
  return "/staff";
}

export function getAuthCookieOptions(maxAge = AUTH_SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function setAuthCookie(
  response: NextResponse,
  token: string,
  maxAge = AUTH_SESSION_MAX_AGE_SECONDS,
) {
  response.cookies.set(AUTH_COOKIE_NAME, token, getAuthCookieOptions(maxAge));
  return response;
}

export function clearAuthCookie(response: NextResponse) {
  response.cookies.set(AUTH_COOKIE_NAME, "", getAuthCookieOptions(0));
  return response;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(value: string): Uint8Array | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

async function getSigningKey() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET must contain at least 32 characters.");
  }

  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createSessionToken(
  identity: SessionIdentity,
  expiresAt = Date.now() + AUTH_SESSION_MAX_AGE_SECONDS * 1000,
) {
  const payload: SessionPayload = {
    ...identity,
    expiresAt,
  };
  const encodedPayload = encodeBase64Url(
    encoder.encode(JSON.stringify(payload)),
  );
  const key = await getSigningKey();
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(encodedPayload),
  );

  return `${encodedPayload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export async function verifySessionToken(
  token: string,
): Promise<SessionPayload | null> {
  const [encodedPayload, encodedSignature, ...extra] = token.split(".");
  if (!encodedPayload || !encodedSignature || extra.length > 0) return null;

  const payloadBytes = decodeBase64Url(encodedPayload);
  const signature = decodeBase64Url(encodedSignature);
  if (!payloadBytes || !signature) return null;

  let payload: SessionPayload;
  try {
    payload = JSON.parse(decoder.decode(payloadBytes)) as SessionPayload;
  } catch {
    return null;
  }

  if (
    typeof payload.userId !== "string" ||
    !payload.userId ||
    typeof payload.fullName !== "string" ||
    !payload.fullName ||
    (payload.role !== "WAITER" &&
      payload.role !== "KITCHEN" &&
      payload.role !== "CASHIER" &&
      payload.role !== "ADMIN") ||
    !Number.isSafeInteger(payload.expiresAt) ||
    payload.expiresAt <= Date.now()
  ) {
    return null;
  }

  const key = await getSigningKey();
  const signatureBuffer = new Uint8Array(signature.length);
  signatureBuffer.set(signature);
  const isValid = await crypto.subtle.verify(
    "HMAC",
    key,
    signatureBuffer,
    encoder.encode(encodedPayload),
  );

  if (!isValid) return null;
  return {
    userId: payload.userId,
    fullName: payload.fullName,
    role: payload.role,
    expiresAt: payload.expiresAt,
  };
}
