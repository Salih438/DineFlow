import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  AUTH_SESSION_MAX_AGE_SECONDS,
  createSessionToken,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPinLookupHash, verifyStaffPin } from "@/lib/staff-pin";

export const runtime = "nodejs";

const maxFailedAttempts = 5;
const lockoutMs = 15 * 60 * 1000;

function getClientKey(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const address =
    forwardedFor?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown";
  return createHash("sha256").update(address).digest("hex");
}

async function isRateLimited(clientKey: string, now: number) {
  const attempts = await prisma.loginAttempt.findUnique({
    where: { key: clientKey },
  });
  if (!attempts) return false;
  if (attempts.blockedUntil && attempts.blockedUntil.getTime() > now) return true;
  if (
    now - attempts.windowStartedAt.getTime() >= lockoutMs ||
    (attempts.blockedUntil && attempts.blockedUntil.getTime() <= now)
  ) {
    await prisma.loginAttempt.update({
      where: { key: clientKey },
      data: {
        failedAttempts: 0,
        windowStartedAt: new Date(now),
        blockedUntil: null,
      },
    });
  }
  return false;
}

async function recordFailedAttempt(clientKey: string, now: number) {
  const attempt = await prisma.loginAttempt.upsert({
    where: { key: clientKey },
    create: { key: clientKey, failedAttempts: 1, windowStartedAt: new Date(now) },
    update: { failedAttempts: { increment: 1 } },
  });
  if (attempt.failedAttempts >= maxFailedAttempts) {
    await prisma.loginAttempt.update({
      where: { key: clientKey },
      data: { blockedUntil: new Date(now + lockoutMs) },
    });
  }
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

  const clientKey = getClientKey(request);
  const now = Date.now();
  try {
    if (await isRateLimited(clientKey, now)) {
      return NextResponse.json(
        { error: "Çok fazla hatalı deneme yapıldı. 15 dakika sonra tekrar deneyin." },
        { status: 429 },
      );
    }

    const user = await prisma.staffUser.findUnique({
      where: { pinLookupHash: getPinLookupHash(body.pin) },
    });
    if (!user || !user.isActive || !verifyStaffPin(body.pin, user.pinHash)) {
      await recordFailedAttempt(clientKey, now);
      return NextResponse.json({ error: "PIN kodu hatalı." }, { status: 401 });
    }

    const token = await createSessionToken({
      userId: user.id,
      fullName: user.fullName,
      role: user.role,
    });
    await prisma.loginAttempt.deleteMany({ where: { key: clientKey } });
    const response = NextResponse.json({
      userId: user.id,
      fullName: user.fullName,
      role: user.role,
    });
    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: AUTH_SESSION_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    console.error("Personel girişi doğrulanamadı:", error);
    return NextResponse.json(
      { error: "Giriş şu anda doğrulanamıyor." },
      { status: 500 },
    );
  }
}
