import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    (body.mode !== "FULL" && body.mode !== "PARTIAL") ||
    typeof body.tableId !== "string" ||
    body.tableId.trim().length === 0 ||
    (body.mode === "PARTIAL" &&
      (!Array.isArray(body.itemIds) ||
        body.itemIds.length === 0 ||
        !body.itemIds.every(
          (itemId) => typeof itemId === "string" && itemId.trim().length > 0,
        )))
  ) {
    return NextResponse.json(
      { error: "Ödeme türü, masa ve seçilen ürün bilgilerini kontrol edin." },
      { status: 400 },
    );
  }

  const { mode, tableId } = body;
  const itemIds =
    mode === "PARTIAL" ? [...new Set(body.itemIds as string[])] : [];
  if (mode === "PARTIAL" && itemIds.length === 0) {
    return NextResponse.json(
      { error: "Tahsil edilecek en az bir ürün seçilmelidir." },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const table = await transaction.table.findUnique({
        where: { id: tableId },
        select: { id: true, status: true },
      });

      if (!table) throw new Error("TABLE_NOT_FOUND");
      if (table.status !== "OCCUPIED") throw new Error("TABLE_NOT_OCCUPIED");

      if (mode === "FULL") {
        const activeOrders = await transaction.order.findMany({
          where: { tableId, status: { not: "PAID" } },
          select: { id: true },
        });

        await transaction.orderItem.updateMany({
          where: {
            isPaid: false,
            order: { tableId, status: { not: "PAID" } },
          },
          data: { isPaid: true },
        });
        await transaction.order.updateMany({
          where: { tableId, status: { not: "PAID" } },
          data: { status: "PAID" },
        });
        await transaction.table.update({
          where: { id: tableId },
          data: { status: "AVAILABLE" },
        });

        return { tableId, mode, closed: true, paidOrderCount: activeOrders.length };
      }

      const selectedItems = await transaction.orderItem.updateMany({
        where: {
          id: { in: itemIds },
          isPaid: false,
          order: { tableId, status: { not: "PAID" } },
        },
        data: { isPaid: true },
      });

      if (selectedItems.count !== itemIds.length) {
        throw new Error("ITEMS_NOT_PAYABLE");
      }

      const unpaidItems = await transaction.orderItem.count({
        where: {
          isPaid: false,
          order: { tableId, status: { not: "PAID" } },
        },
      });

      if (unpaidItems === 0) {
        await transaction.order.updateMany({
          where: { tableId, status: { not: "PAID" } },
          data: { status: "PAID" },
        });
        await transaction.table.update({
          where: { id: tableId },
          data: { status: "AVAILABLE" },
        });
      }

      return { tableId, mode, closed: unpaidItems === 0, paidItemCount: selectedItems.count };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
      return NextResponse.json({ error: "Masa bulunamadı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "TABLE_NOT_OCCUPIED") {
      return NextResponse.json({ error: "Masa dolu değil." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "ITEMS_NOT_PAYABLE") {
      return NextResponse.json(
        { error: "Seçilen ürünlerden biri başka masaya ait veya zaten tahsil edilmiş." },
        { status: 409 },
      );
    }

    console.error("Tahsilat sırasında hata oluştu:", error);
    return NextResponse.json(
      { error: "Ödeme tamamlanamadı." },
      { status: 500 },
    );
  }
}
