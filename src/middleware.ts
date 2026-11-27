import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  type AuthRole,
  verifySessionToken,
} from "@/lib/auth";

function isWithin(pathname: string, root: string) {
  return pathname === root || pathname.startsWith(`${root}/`);
}

function isStaffOrderApi(pathname: string, method: string) {
  return (
    (pathname === "/api/orders" && method === "GET") ||
    (pathname.startsWith("/api/orders/") &&
      pathname.endsWith("/status") &&
      method === "PATCH")
  );
}

function clearInvalidCookie(response: NextResponse, request: NextRequest) {
  if (request.cookies.has(AUTH_COOKIE_NAME)) {
    response.cookies.delete(AUTH_COOKIE_NAME);
  }
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdminRoute =
    isWithin(pathname, "/admin") || isWithin(pathname, "/api/admin");
  const isStaffPage = isWithin(pathname, "/staff");
  const isCashierPage = isWithin(pathname, "/cashier");
  const isCashierApi = isWithin(pathname, "/api/cashier");
  const isOrderApi = isStaffOrderApi(pathname, request.method);

  if (
    !isAdminRoute &&
    !isStaffPage &&
    !isCashierPage &&
    !isCashierApi &&
    !isOrderApi
  ) {
    return NextResponse.next();
  }

  let role: AuthRole | null;
  try {
    const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
    role = token ? await verifySessionToken(token) : null;
  } catch (error) {
    console.error("Oturum doğrulaması yapılandırma hatası:", error);
    return NextResponse.json(
      { error: "Kimlik doğrulama şu anda kullanılamıyor." },
      { status: 500 },
    );
  }

  const isApiRequest = pathname.startsWith("/api/");
  if (!role) {
    if (isApiRequest) {
      return clearInvalidCookie(
        NextResponse.json({ error: "Oturum açmanız gerekiyor." }, { status: 401 }),
        request,
      );
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return clearInvalidCookie(NextResponse.redirect(loginUrl), request);
  }

  if (isAdminRoute && role !== "ADMIN") {
    if (isApiRequest) {
      return NextResponse.json(
        { error: "Bu işlem için yönetici yetkisi gereklidir." },
        { status: 403 },
      );
    }
    return NextResponse.redirect(new URL("/staff?forbidden=1", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/staff/:path*",
    "/cashier/:path*",
    "/admin/:path*",
    "/api/cashier/:path*",
    "/api/admin/:path*",
    "/api/orders/:path*",
  ],
};
