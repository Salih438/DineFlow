import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const auth = await requireStaffSession(
    request,
    ["ADMIN"],
    "Bu işlem için yönetici yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const table = await transaction.table.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          isActive: true,
          sessions: {
            where: { status: "OPEN" },
            select: { id: true },
            take: 1,
          },
          legacyOrders: {
            where: { status: { not: "PAID" } },
            select: { id: true },
            take: 1,
          },
        },
      });

      if (!table) throw new Error("TABLE_NOT_FOUND");
      await transaction.table.update({
        where: { id },
        data: { status: table.status },
      });

      const currentTable = await transaction.table.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          sessions: {
            where: { status: "OPEN" },
            select: { id: true },
            take: 1,
          },
          legacyOrders: {
            where: { status: { not: "PAID" } },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!currentTable) throw new Error("TABLE_NOT_FOUND");
      if (
        currentTable.status !== "AVAILABLE" ||
        currentTable.sessions.length > 0 ||
        currentTable.legacyOrders.length > 0
      ) {
        throw new Error("TABLE_HAS_ACTIVE_ORDERS");
      }

      const [legacyOrders, sessions, serviceRequests] = await Promise.all([
        transaction.order.count({ where: { tableId: id } }),
        transaction.tableSession.count({ where: { tableId: id } }),
        transaction.serviceRequest.count({ where: { tableId: id } }),
      ]);
      if (legacyOrders + sessions + serviceRequests > 0) {
        await transaction.table.update({
          where: { id },
          data: { isActive: false },
        });
        return { archived: true };
      }

      await transaction.table.delete({ where: { id } });
      return { archived: false };
    });

    return auth.syncResponseCookie(
      NextResponse.json({
        deleted: !result.archived,
        archived: result.archived,
        id,
      }),
    );
  } catch (error) {
    if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
      return NextResponse.json({ error: "Masa bulunamadı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "TABLE_HAS_ACTIVE_ORDERS") {
      return NextResponse.json(
        { error: "Yalnızca boş ve aktif siparişi olmayan masalar silinebilir." },
        { status: 409 },
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return NextResponse.json(
        { error: "Masa arşivlenemedi; geçmiş sipariş kaydı korunuyor." },
        { status: 409 },
      );
    }

    console.error("Masa silinirken hata oluştu:", error);
    return NextResponse.json({ error: "Masa silinemedi." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const auth = await requireStaffSession(
    request,
    ["ADMIN"],
    "Bu işlem için yönetici yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  const { id } = await params;
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("isActive" in body) ||
    body.isActive !== true
  ) {
    return NextResponse.json({ error: "Masayı yalnızca yeniden etkinleştirebilirsiniz." }, { status: 400 });
  }

  try {
    const table = await prisma.$transaction(async (transaction) => {
      const current = await transaction.table.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          sessions: {
            where: { status: "OPEN" },
            select: { id: true },
            take: 1,
          },
          legacyOrders: {
            where: { status: { not: "PAID" } },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (!current) throw new Error("TABLE_NOT_FOUND");
      if (
        current.status !== "AVAILABLE" ||
        current.sessions.length > 0 ||
        current.legacyOrders.length > 0
      ) {
        throw new Error("TABLE_HAS_ACTIVE_ORDERS");
      }
      return transaction.table.update({
        where: { id },
        data: { isActive: true },
      });
    });
    return auth.syncResponseCookie(NextResponse.json(table));
  } catch (error) {
    if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
      return NextResponse.json({ error: "Masa bulunamadı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "TABLE_HAS_ACTIVE_ORDERS") {
      return NextResponse.json(
        { error: "Aktif siparişi veya doluluk durumu olan masa etkinleştirilemez." },
        { status: 409 },
      );
    }
    console.error("Masa yeniden etkinleştirilirken hata oluştu:", error);
    return NextResponse.json({ error: "Masa yeniden etkinleştirilemedi." }, { status: 500 });
  }
}
