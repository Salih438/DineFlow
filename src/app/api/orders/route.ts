import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  try {
    const orders = await prisma.order.findMany({
      where: { status: { not: "PAID" } },
      orderBy: { createdAt: "asc" },
      include: {
        table: { select: { id: true, number: true } },
        items: {
          include: {
            menuItem: { select: { id: true, name: true } },
          },
        },
      },
    });

    return NextResponse.json(orders);
  } catch (error) {
    console.error("Aktif siparişler yüklenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Aktif siparişler şu anda yüklenemiyor." },
      { status: 500 },
    );
  }
}

type OrderItemInput = {
  menuItemId: string;
  quantity: number;
  note: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseOrderItem(value: unknown): OrderItemInput | null {
  if (!isRecord(value)) return null;

  const { menuItemId, quantity, note } = value;
  if (
    typeof menuItemId !== "string" ||
    menuItemId.trim().length === 0 ||
    typeof quantity !== "number" ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    (note !== undefined && note !== null && typeof note !== "string") ||
    (typeof note === "string" && note.length > 500)
  ) {
    return null;
  }

  return {
    menuItemId,
    quantity,
    note: typeof note === "string" && note.trim() ? note.trim() : null,
  };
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
    typeof body.tableId !== "string" ||
    body.tableId.trim().length === 0 ||
    !Array.isArray(body.items) ||
    body.items.length === 0
  ) {
    return NextResponse.json(
      { error: "Masa ve en az bir ürün bilgisi gereklidir." },
      { status: 400 },
    );
  }

  const items = body.items.map(parseOrderItem);
  const orderItems = items.filter(
    (item): item is OrderItemInput => item !== null,
  );
  if (orderItems.length !== items.length) {
    return NextResponse.json(
      { error: "Ürün bilgileri geçersiz. Adet pozitif bir tam sayı olmalıdır." },
      { status: 400 },
    );
  }
  const tableId = body.tableId;

  try {
    const order = await prisma.$transaction(async (transaction) => {
      const table = await transaction.table.findUnique({
        where: { id: tableId },
        select: { id: true },
      });

      if (!table) {
        throw new Error("TABLE_NOT_FOUND");
      }

      const menuItemIds = [...new Set(orderItems.map((item) => item.menuItemId))];
      const menuItems = await transaction.menuItem.findMany({
        where: {
          id: { in: menuItemIds },
          isAvailable: true,
        },
        select: { id: true, price: true },
      });

      if (menuItems.length !== menuItemIds.length) {
        throw new Error("MENU_ITEM_UNAVAILABLE");
      }

      const pricesById = new Map(
        menuItems.map((menuItem) => [menuItem.id, menuItem.price]),
      );
      const totalAmount = orderItems.reduce(
        (total, item) =>
          total.add(pricesById.get(item.menuItemId)!.mul(item.quantity)),
        new Prisma.Decimal(0),
      );

      await transaction.table.update({
        where: { id: table.id },
        data: { status: "OCCUPIED" },
      });

      return transaction.order.create({
        data: {
          tableId: table.id,
          status: "PENDING",
          totalAmount,
          items: {
            create: orderItems.map((item) => ({
              menuItemId: item.menuItemId,
              quantity: item.quantity,
              note: item.note,
              unitPrice: pricesById.get(item.menuItemId)!,
            })),
          },
        },
        include: { items: true },
      });
    });

    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
      return NextResponse.json({ error: "Masa bulunamadı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "MENU_ITEM_UNAVAILABLE") {
      return NextResponse.json(
        { error: "Ürünlerden biri artık mevcut değil." },
        { status: 400 },
      );
    }

    console.error("Sipariş oluşturulurken hata oluştu:", error);
    return NextResponse.json(
      { error: "Sipariş oluşturulamadı. Lütfen tekrar deneyin." },
      { status: 500 },
    );
  }
}