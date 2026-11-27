import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  AUTH_SESSION_MAX_AGE_SECONDS,
  type AuthRole,
  createSessionToken,
} from "@/lib/auth";

export const runtime = "nodejs";

const maxFailedAttempts = 5;
const lockoutMs = 15 * 60 * 1000;
const failedAttemptsByClient = new Map<
  string,
  { count: number; blockedUntil: number }
>();

function isConfiguredPin(pin: string | undefined): pin is string {
  return typeof pin === "string" && /^\d{4}$/.test(pin);
}

function getClientKey(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  return (
    forwardedFor?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

function isRateLimited(clientKey: string, now: number) {
  const attempts = failedAttemptsByClient.get(clientKey);
  if (!attempts) return false;
  if (attempts.blockedUntil > now) return true;
  if (attempts.blockedUntil > 0) failedAttemptsByClient.delete(clientKey);
  return false;
}

function recordFailedAttempt(clientKey: string, now: number) {
  const previous = failedAttemptsByClient.get(clientKey);
  const count = (previous?.count ?? 0) + 1;
  failedAttemptsByClient.set(clientKey, {
    count,
    blockedUntil: count >= maxFailedAttempts ? now + lockoutMs : 0,
  });
}

function pinMatches(provided: string, expected: string) {
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return (
    providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes)
  );
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("pin" in body) ||
    typeof body.pin !== "string" ||
    !/^\d{4}$/.test(body.pin)
  ) {
    return NextResponse.json(
      { error: "Dört haneli PIN kodunu girin." },
      { status: 400 },
    );
  }

  const staffPin = process.env.STAFF_PIN;
  const adminPin = process.env.ADMIN_PIN;
  if (
    !isConfiguredPin(staffPin) ||
    !isConfiguredPin(adminPin) ||
    staffPin === adminPin
  ) {
    console.error("STAFF_PIN ve ADMIN_PIN farklı, dört haneli değerler olmalıdır.");
    return NextResponse.json(
      { error: "PIN doğrulaması yapılandırılmamış." },
      { status: 500 },
    );
  }

  const clientKey = getClientKey(request);
  const now = Date.now();
  if (isRateLimited(clientKey, now)) {
    return NextResponse.json(
      { error: "Çok fazla hatalı deneme yapıldı. 15 dakika sonra tekrar deneyin." },
      { status: 429 },
    );
  }

  const role: AuthRole | null = pinMatches(body.pin, adminPin)
    ? "ADMIN"
    : pinMatches(body.pin, staffPin)
      ? "STAFF"
      : null;
  if (!role) {
    recordFailedAttempt(clientKey, now);
    return NextResponse.json({ error: "PIN kodu hatalı." }, { status: 401 });
  }

  try {
    const token = await createSessionToken(role);
    failedAttemptsByClient.delete(clientKey);
    const response = NextResponse.json({ role });
    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: AUTH_SESSION_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    console.error("Oturum oluşturulamadı:", error);
    return NextResponse.json(
      { error: "Oturum şu anda oluşturulamıyor." },
      { status: 500 },
    );
  }
}
