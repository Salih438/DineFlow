import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  type AuthRole,
  verifySessionToken,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;

  try {
    const session = token
      ? await verifySessionToken(token)
      : null;
    const response = NextResponse.json({
      authenticated: session !== null,
      userId: session?.userId ?? null,
      fullName: session?.fullName ?? null,
      role: (session?.role as AuthRole | undefined) ?? null,
    });
    if (token && !session) response.cookies.delete(AUTH_COOKIE_NAME);
    return response;
  } catch (error) {
    console.error("Oturum bilgisi alınırken hata oluştu:", error);
    return NextResponse.json(
      { error: "Oturum bilgisi şu anda alınamıyor." },
      { status: 500 },
    );
  }
}
