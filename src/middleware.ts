import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  clearAuthCookie,
  getHomePathForRole,
  type SessionIdentity,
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

function isStaffServiceRequestApi(pathname: string, method: string) {
  return (
    (pathname === "/api/service-requests" && method === "GET") ||
    (pathname.startsWith("/api/service-requests/") && method === "PATCH")
  );
}

function clearInvalidCookie(response: NextResponse, request: NextRequest) {
  if (request.cookies.has(AUTH_COOKIE_NAME)) {
    clearAuthCookie(response);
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
  const isServiceRequestApi = isStaffServiceRequestApi(
    pathname,
    request.method,
  );

  if (
    !isAdminRoute &&
    !isStaffPage &&
    !isCashierPage &&
    !isCashierApi &&
    !isOrderApi &&
    !isServiceRequestApi
  ) {
    return NextResponse.next();
  }

  let session: SessionIdentity | null;
  try {
    const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
    session = token ? await verifySessionToken(token) : null;
  } catch (error) {
    console.error("Oturum doğrulaması yapılandırma hatası:", error);
    return NextResponse.json(
      { error: "Kimlik doğrulama şu anda kullanılamıyor." },
      { status: 500 },
    );
  }

  const isApiRequest = pathname.startsWith("/api/");
  if (!session) {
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

  if (isAdminRoute && session.role !== "ADMIN") {
    if (isApiRequest) {
      return NextResponse.json(
        { error: "Bu işlem için yönetici yetkisi gereklidir." },
        { status: 403 },
      );
    }
    return NextResponse.redirect(
      new URL(`${getHomePathForRole(session.role)}?forbidden=1`, request.url),
    );
  }

  const canAccessCashier =
    session.role === "CASHIER" || session.role === "ADMIN";
  if (isCashierPage || isCashierApi) {
    if (canAccessCashier) return NextResponse.next();
    if (isApiRequest) {
      return NextResponse.json(
        { error: "Bu işlem için kasa yetkisi gereklidir." },
        { status: 403 },
      );
    }
    return NextResponse.redirect(
      new URL(`${getHomePathForRole(session.role)}?forbidden=1`, request.url),
    );
  }

  const canAccessStaff =
    session.role === "WAITER" ||
    session.role === "KITCHEN" ||
    session.role === "ADMIN";
  if ((isStaffPage || isOrderApi) && !canAccessStaff) {
    if (isApiRequest) {
      return NextResponse.json(
        { error: "Bu işlem için personel yetkisi gereklidir." },
        { status: 403 },
      );
    }
    return NextResponse.redirect(
      new URL(`${getHomePathForRole(session.role)}?forbidden=1`, request.url),
    );
  }

  if (
    isServiceRequestApi &&
    !canAccessStaff &&
    session.role !== "CASHIER"
  ) {
    return NextResponse.json(
      { error: "Bu işlem için personel yetkisi gereklidir." },
      { status: 403 },
    );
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
    "/api/service-requests/:path*",
  ],
};
