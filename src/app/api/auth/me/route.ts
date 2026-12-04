import { NextRequest, NextResponse } from "next/server";
import {
  clearAuthCookie,
  createSessionToken,
  setAuthCookie,
} from "@/lib/auth";
import { resolveStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const resolved = await resolveStaffSession(request);

    if (resolved.kind === "anonymous") {
      return NextResponse.json({
        authenticated: false,
        userId: null,
        fullName: null,
        role: null,
      });
    }

    if (resolved.kind === "invalid" || resolved.kind === "inactive") {
      return clearAuthCookie(
        NextResponse.json({
          authenticated: false,
          userId: null,
          fullName: null,
          role: null,
        }),
      );
    }

    const response = NextResponse.json({
      authenticated: true,
      userId: resolved.session.userId,
      fullName: resolved.session.fullName,
      role: resolved.session.role,
    });
    if (resolved.needsCookieRefresh) {
      setAuthCookie(response, await createSessionToken(resolved.session));
    }
    return response;
  } catch (error) {
    console.error("Oturum bilgisi alınırken hata oluştu:", error);
    return NextResponse.json(
      { error: "Oturum bilgisi şu anda alınamıyor." },
      { status: 500 },
    );
  }
}
