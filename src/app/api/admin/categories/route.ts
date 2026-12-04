import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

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
    typeof body.name !== "string" ||
    body.name.trim().length === 0 ||
    (body.sortOrder !== undefined &&
      (typeof body.sortOrder !== "number" ||
        !Number.isSafeInteger(body.sortOrder) ||
        body.sortOrder < -2_147_483_648 ||
        body.sortOrder > 2_147_483_647))
  ) {
    return NextResponse.json(
      { error: "Kategori adı ve geçerli bir sıralama değeri gereklidir." },
      { status: 400 },
    );
  }

  try {
    const category = await prisma.category.create({
      data: {
        name: body.name.trim(),
        sortOrder: typeof body.sortOrder === "number" ? body.sortOrder : 0,
      },
    });

    return auth.syncResponseCookie(NextResponse.json(category, { status: 201 }));
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Bu kategori adı zaten kullanılıyor." },
        { status: 409 },
      );
    }

    console.error("Kategori oluşturulurken hata oluştu:", error);
    return NextResponse.json(
      { error: "Kategori oluşturulamadı." },
      { status: 500 },
    );
  }
}
