import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id } = await params;

  try {
    await prisma.$transaction(async (transaction) => {
      const table = await transaction.table.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          orders: {
            where: { status: { not: "PAID" } },
            select: { id: true },
            take: 1,
          },
        },
      });

      if (!table) throw new Error("TABLE_NOT_FOUND");
      if (table.status !== "AVAILABLE" || table.orders.length > 0) {
        throw new Error("TABLE_HAS_ACTIVE_ORDERS");
      }

      await transaction.table.delete({ where: { id } });
    });

    return NextResponse.json({ deleted: true, id });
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
        { error: "Geçmiş sipariş kaydı bulunan masa silinemez." },
        { status: 409 },
      );
    }

    console.error("Masa silinirken hata oluştu:", error);
    return NextResponse.json({ error: "Masa silinemedi." }, { status: 500 });
  }
}
