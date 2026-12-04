import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { normalizeMenuImageUrl } from "@/lib/menu-validation";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function GET(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["ADMIN"],
    "Bu işlem için yönetici yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  try {
    const categories = await prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        menuItems: { orderBy: { name: "asc" } },
      },
    });

    return auth.syncResponseCookie(NextResponse.json(categories));
  } catch (error) {
    console.error("Yönetici menüsü yüklenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Menü yönetimi verileri yüklenemedi." },
      { status: 500 },
    );
  }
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
    typeof body.categoryId !== "string" ||
    body.categoryId.trim().length === 0 ||
    typeof body.price !== "number" ||
    !Number.isFinite(body.price) ||
    body.price <= 0 ||
    body.price > 99_999_999.99 ||
    Math.round(body.price * 100) / 100 !== body.price ||
    (body.description !== undefined &&
      body.description !== null &&
      (typeof body.description !== "string" || body.description.trim().length > 500)) ||
    (body.imageUrl !== undefined &&
      body.imageUrl !== null &&
      typeof body.imageUrl !== "string") ||
    (body.isAvailable !== undefined && typeof body.isAvailable !== "boolean")
  ) {
    return NextResponse.json(
      { error: "Ürün adı, kategori ve iki ondalık basamağa kadar geçerli fiyat gereklidir." },
      { status: 400 },
    );
  }

  const imageResult = normalizeMenuImageUrl(body.imageUrl);
  if (!imageResult.ok) {
    return NextResponse.json({ error: imageResult.error }, { status: 400 });
  }

  try {
    const menuItem = await prisma.menuItem.create({
      data: {
        name: body.name.trim(),
        description:
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim()
            : null,
        price: new Prisma.Decimal(body.price),
        categoryId: body.categoryId,
        imageUrl: imageResult.value,
        isAvailable:
          typeof body.isAvailable === "boolean" ? body.isAvailable : true,
      },
    });

    return auth.syncResponseCookie(NextResponse.json(menuItem, { status: 201 }));
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Bu kategoride aynı isimli bir ürün zaten var." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return NextResponse.json({ error: "Kategori bulunamadı." }, { status: 400 });
    }

    console.error("Ürün oluşturulurken hata oluştu:", error);
    return NextResponse.json(
      { error: "Ürün oluşturulamadı." },
      { status: 500 },
    );
  }
}
