import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { normalizeMenuImageUrl } from "@/lib/menu-validation";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPrice(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 99_999_999.99 &&
    Math.round(value * 100) / 100 === value
  );
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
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

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Ürün güncelleme bilgisi geçersiz." }, { status: 400 });
  }

  const data: {
    name?: string;
    description?: string | null;
    imageUrl?: string | null;
    price?: Prisma.Decimal;
    isAvailable?: boolean;
  } = {};

  if ("name" in body) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return NextResponse.json({ error: "Ürün adı boş olamaz." }, { status: 400 });
    }
    data.name = body.name.trim();
  }
  if ("description" in body) {
    if (
      body.description !== null &&
      (typeof body.description !== "string" || body.description.trim().length > 500)
    ) {
      return NextResponse.json(
        { error: "Açıklama en fazla 500 karakter olabilir." },
        { status: 400 },
      );
    }
    data.description =
      typeof body.description === "string" && body.description.trim()
        ? body.description.trim()
        : null;
  }
  if ("imageUrl" in body) {
    const imageResult = normalizeMenuImageUrl(body.imageUrl);
    if (!imageResult.ok) {
      return NextResponse.json({ error: imageResult.error }, { status: 400 });
    }
    data.imageUrl = imageResult.value;
  }
  if ("price" in body) {
    if (!isPrice(body.price)) {
      return NextResponse.json({ error: "Geçerli bir ürün fiyatı girin." }, { status: 400 });
    }
    data.price = new Prisma.Decimal(body.price);
  }
  if ("isAvailable" in body) {
    if (typeof body.isAvailable !== "boolean") {
      return NextResponse.json({ error: "Stok durumu true veya false olmalıdır." }, { status: 400 });
    }
    data.isAvailable = body.isAvailable;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json(
      { error: "Güncellenecek alan belirtilmelidir." },
      { status: 400 },
    );
  }

  const { id } = await params;
  try {
    const menuItem = await prisma.menuItem.update({
      where: { id },
      data,
    });
    return auth.syncResponseCookie(NextResponse.json(menuItem));
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return NextResponse.json({ error: "Ürün bulunamadı." }, { status: 404 });
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Bu kategoride aynı isimli bir ürün zaten var." },
        { status: 409 },
      );
    }

    console.error("Ürün güncellenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Ürün güncellenemedi." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const auth = await requireStaffSession(
    request,
    ["ADMIN"],
    "Bu işlem için yönetici yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  const { id } = await params;

  try {
    const menuItem = await prisma.menuItem.delete({ where: { id } });
    return auth.syncResponseCookie(NextResponse.json({ deleted: true, menuItem }));
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return NextResponse.json({ error: "Ürün bulunamadı." }, { status: 404 });
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      try {
        const menuItem = await prisma.menuItem.update({
          where: { id },
          data: { isAvailable: false },
        });
        return auth.syncResponseCookie(
          NextResponse.json({
            deleted: false,
            archived: true,
            menuItem,
            message: "Ürün geçmiş siparişlerde bulunduğu için silinmedi ve satıştan kaldırıldı.",
          }),
        );
      } catch (archiveError) {
        if (
          archiveError instanceof Prisma.PrismaClientKnownRequestError &&
          archiveError.code === "P2025"
        ) {
          return NextResponse.json({ error: "Ürün bulunamadı." }, { status: 404 });
        }
        console.error("Sipariş geçmişindeki ürün satıştan kaldırılırken hata oluştu:", archiveError);
        return NextResponse.json(
          { error: "Ürün satıştan kaldırılamadı." },
          { status: 500 },
        );
      }
    }

    console.error("Ürün silinirken hata oluştu:", error);
    return NextResponse.json({ error: "Ürün silinemedi." }, { status: 500 });
  }
}
