import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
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
    const tables = await prisma.table.findMany({
      orderBy: { number: "asc" },
      include: { zone: { select: { id: true, name: true } } },
    });
    return auth.syncResponseCookie(NextResponse.json(tables));
  } catch (error) {
    console.error("Yönetici masa listesi yüklenirken hata oluştu:", error);
    return NextResponse.json({ error: "Masalar yüklenemedi." }, { status: 500 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["ADMIN"],
    "Bu işlem için yönetici yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    typeof body.number !== "number" ||
    !Number.isSafeInteger(body.number) ||
    body.number < 1 ||
    body.number > 2_147_483_647 ||
    (body.capacity !== undefined &&
      (typeof body.capacity !== "number" ||
        !Number.isSafeInteger(body.capacity) ||
        body.capacity < 1 ||
        body.capacity > 100)) ||
    (body.zoneId !== undefined &&
      body.zoneId !== null &&
      (typeof body.zoneId !== "string" || body.zoneId.trim().length === 0))
  ) {
    return NextResponse.json(
      { error: "Masa numarası 1 ile 2.147.483.647 arasında bir tam sayı olmalıdır." },
      { status: 400 },
    );
  }

  try {
    const table = await prisma.table.create({
      data: {
        number: body.number,
        capacity: typeof body.capacity === "number" ? body.capacity : 4,
        zoneId: typeof body.zoneId === "string" ? body.zoneId : null,
        qrToken: randomBytes(32).toString("base64url"),
      },
    });
    return auth.syncResponseCookie(NextResponse.json(table, { status: 201 }));
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Bu masa numarası zaten kullanılıyor." },
        { status: 409 },
      );
    }

    console.error("Masa oluşturulurken hata oluştu:", error);
    return NextResponse.json({ error: "Masa eklenemedi." }, { status: 500 });
  }
}
