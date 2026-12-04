import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  type AuthRole,
  clearAuthCookie,
  createSessionToken,
  type SessionIdentity,
  setAuthCookie,
  verifySessionToken,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type ResolvedStaffSession =
  | { kind: "anonymous" }
  | { kind: "invalid" }
  | { kind: "inactive" }
  | {
      kind: "authenticated";
      session: SessionIdentity;
      expiresAt: number;
      needsCookieRefresh: boolean;
    };

export type StaffAuthResult =
  | {
      ok: true;
      session: SessionIdentity;
      syncResponseCookie: (response: NextResponse) => Promise<NextResponse>;
    }
  | { ok: false; response: NextResponse };

export async function refreshAuthCookieWithExpiry(
  response: NextResponse,
  session: SessionIdentity,
  expiresAt: number,
) {
  const remainingMs = expiresAt - Date.now();
  if (remainingMs <= 0) {
    return clearAuthCookie(response);
  }
  const remainingSeconds = Math.max(1, Math.floor(remainingMs / 1000));
  const refreshedToken = await createSessionToken(session, expiresAt);
  return setAuthCookie(response, refreshedToken, remainingSeconds);
}

/**
 * Verifies the session cookie and reads the staff user's current active state
 * and role from the database so deactivated or demoted users lose access immediately.
 */
export async function resolveStaffSession(
  request: NextRequest,
): Promise<ResolvedStaffSession> {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return { kind: "anonymous" };

  const verified = await verifySessionToken(token);
  if (!verified) return { kind: "invalid" };

  const user = await prisma.staffUser.findUnique({
    where: { id: verified.userId },
    select: { id: true, fullName: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) return { kind: "inactive" };

  const session: SessionIdentity = {
    userId: user.id,
    fullName: user.fullName,
    role: user.role,
  };
  const needsCookieRefresh =
    user.role !== verified.role || user.fullName !== verified.fullName;

  return {
    kind: "authenticated",
    session,
    expiresAt: verified.expiresAt,
    needsCookieRefresh,
  };
}

/**
 * Enforces an active authenticated staff session and optional role whitelist.
 * Clears stale or passive user cookies on 401 responses to prevent redirect loops.
 */
export async function requireStaffSession(
  request: NextRequest,
  allowedRoles?: readonly AuthRole[],
  forbiddenMessage = "Bu işlem için yetkiniz bulunmuyor.",
): Promise<StaffAuthResult> {
  let resolved: ResolvedStaffSession;
  try {
    resolved = await resolveStaffSession(request);
  } catch (error) {
    console.error("Oturum doğrulaması sırasında hata oluştu:", error);
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Kimlik doğrulama şu anda kullanılamıyor." },
        { status: 500 },
      ),
    };
  }

  if (resolved.kind === "anonymous") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Oturum açmanız gerekiyor." },
        { status: 401 },
      ),
    };
  }

  if (resolved.kind === "invalid" || resolved.kind === "inactive") {
    const message =
      resolved.kind === "inactive"
        ? "Hesabınız pasif durumda veya bulunamadı. Lütfen tekrar giriş yapın."
        : "Oturumunuz geçersiz veya süresi dolmuş.";
    return {
      ok: false,
      response: clearAuthCookie(
        NextResponse.json({ error: message }, { status: 401 }),
      ),
    };
  }

  const syncResponseCookie = async (response: NextResponse) => {
    if (!resolved.needsCookieRefresh) return response;
    return refreshAuthCookieWithExpiry(
      response,
      resolved.session,
      resolved.expiresAt,
    );
  };

  if (allowedRoles && !allowedRoles.includes(resolved.session.role)) {
    const forbiddenResponse = await syncResponseCookie(
      NextResponse.json({ error: forbiddenMessage }, { status: 403 }),
    );
    return { ok: false, response: forbiddenResponse };
  }

  return {
    ok: true,
    session: resolved.session,
    syncResponseCookie,
  };
}

export async function getRequestSession(request: NextRequest) {
  const resolved = await resolveStaffSession(request);
  return resolved.kind === "authenticated" ? resolved.session : null;
}
