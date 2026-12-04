import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["ADMIN"],
    "Bu işlem için yönetici yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  try {
    const zones = await prisma.zone.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, sortOrder: true },
    });
    return auth.syncResponseCookie(NextResponse.json(zones));
  } catch (error) {
    console.error("Salon bölgeleri yüklenemedi:", error);
    return NextResponse.json(
      { error: "Salon bölgeleri şu anda alınamıyor." },
      { status: 500 },
    );
  }
}
