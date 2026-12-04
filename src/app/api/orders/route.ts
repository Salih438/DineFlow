import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

type OrderItemInput = {
  menuItemId: string;
  quantity: number;
  note: string | null;
  modifierOptionIds: string[];
  expectedUnitPrice?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseOrderItem(value: unknown): OrderItemInput | null {
  if (!isRecord(value)) return null;

  const { menuItemId, quantity, note, modifierOptionIds, expectedUnitPrice } = value;
  if (
    typeof menuItemId !== "string" ||
    menuItemId.trim().length === 0 ||
    typeof quantity !== "number" ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > 50 ||
    (note !== undefined && note !== null && typeof note !== "string") ||
    (typeof note === "string" && note.length > 500) ||
    (modifierOptionIds !== undefined &&
      (!Array.isArray(modifierOptionIds) ||
        modifierOptionIds.length > 20 ||
        !modifierOptionIds.every(
          (id) => typeof id === "string" && id.trim().length > 0,
        ))) ||
    (expectedUnitPrice !== undefined &&
      (typeof expectedUnitPrice !== "string" ||
        !/^\d+(?:\.\d{1,2})?$/.test(expectedUnitPrice)))
  ) {
    return null;
  }

  return {
    menuItemId,
    quantity,
    note: typeof note === "string" && note.trim() ? note.trim() : null,
    modifierOptionIds: Array.isArray(modifierOptionIds)
      ? [...new Set(modifierOptionIds as string[])]
      : [],
    ...(typeof expectedUnitPrice === "string" ? { expectedUnitPrice } : {}),
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["WAITER", "KITCHEN", "ADMIN"],
    "Bu işlem için personel yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  try {
    const orders = await prisma.order.findMany({
      where: {
        status: { notIn: ["COMPLETED", "CANCELLED", "PAID", "SERVED"] },
      },
      orderBy: { createdAt: "asc" },
      include: {
        check: {
          include: {
            session: { include: { table: { select: { number: true } } } },
          },
        },
        table: { select: { number: true } },
        items: {
          include: {
            menuItem: {
              select: {
                id: true,
                name: true,
                category: {
                  select: {
                    name: true,
                    station: { select: { id: true, name: true } },
                  },
                },
              },
            },
            modifiers: true,
          },
        },
      },
    });

    return auth.syncResponseCookie(
      NextResponse.json(
        orders.map((order) => ({
          ...order,
          status:
            order.status === "PREPARING" ? "IN_PROGRESS" :
              order.status === "SERVED" ? "COMPLETED" :
                order.status,
          table: {
            number:
              order.check?.session.table.number ??
              order.table?.number ??
              0,
          },
        })),
      ),
    );
  } catch (error) {
    console.error("Aktif mutfak siparişleri yüklenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Aktif siparişler şu anda yüklenemiyor." },
      { status: 500 },
    );
  }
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
    typeof body.token !== "string" ||
    body.token.length < 32 ||
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > 30
  ) {
    return NextResponse.json(
      { error: "Geçerli masa QR kodu ve 1-30 ürün kalemi gereklidir." },
      { status: 400 },
    );
  }

  const items = body.items.map(parseOrderItem);
  const orderItems = items.filter(
    (item): item is OrderItemInput => item !== null,
  );
  if (orderItems.length !== items.length) {
    return NextResponse.json(
      { error: "Ürün, adet, not veya seçenek bilgilerini kontrol edin." },
      { status: 400 },
    );
  }

  try {
    const order = await prisma.$transaction(async (transaction) => {
      const table = await transaction.table.findFirst({
        where: { qrToken: body.token as string, isActive: true },
        select: { id: true, status: true },
      });
      if (!table) throw new Error("QR_INVALID");

      const menuItemIds = [...new Set(orderItems.map((item) => item.menuItemId))];
      const menuItems = await transaction.menuItem.findMany({
        where: {
          id: { in: menuItemIds },
          isAvailable: true,
          category: { isActive: true },
        },
        include: {
          modifierGroups: {
            include: {
              modifierGroup: {
                include: { options: { where: { isAvailable: true } } },
              },
            },
          },
        },
      });
      if (menuItems.length !== menuItemIds.length) {
        throw new Error("MENU_ITEM_UNAVAILABLE");
      }

      const menuItemsById = new Map(menuItems.map((item) => [item.id, item]));
      const pricedItems = orderItems.map((item) => {
        const menuItem = menuItemsById.get(item.menuItemId)!;
        if (
          item.expectedUnitPrice !== undefined &&
          !new Prisma.Decimal(item.expectedUnitPrice).equals(menuItem.price)
        ) {
          throw new Error("MENU_PRICE_CHANGED");
        }

        const selectedOptionIds = new Set(item.modifierOptionIds);
        const selectedOptions = menuItem.modifierGroups.flatMap((link) => {
          const group = link.modifierGroup;
          const selected = group.options.filter((option) =>
            selectedOptionIds.has(option.id),
          );
          if (
            selected.length < group.minSelect ||
            selected.length > group.maxSelect ||
            (group.isRequired && selected.length === 0)
          ) {
            throw new Error("MODIFIER_SELECTION_INVALID");
          }
          for (const option of selected) selectedOptionIds.delete(option.id);
          return selected;
        });
        if (selectedOptionIds.size > 0) {
          throw new Error("MODIFIER_SELECTION_INVALID");
        }

        const unitTotal = selectedOptions.reduce(
          (total, option) => total.add(option.priceDelta),
          menuItem.price,
        );
        return { input: item, menuItem, selectedOptions, unitTotal };
      });

      const orderTotal = pricedItems.reduce(
        (total, item) =>
          total.add(item.unitTotal.mul(item.input.quantity)),
        new Prisma.Decimal(0),
      );
      if (orderTotal.greaterThan("99999999.99")) {
        throw new Error("ORDER_TOTAL_LIMIT");
      }

      const requestedStock = new Map<string, number>();
      for (const item of orderItems) {
        requestedStock.set(
          item.menuItemId,
          (requestedStock.get(item.menuItemId) ?? 0) + item.quantity,
        );
      }
      for (const [menuItemId, quantity] of requestedStock) {
        const menuItem = menuItemsById.get(menuItemId)!;
        if (menuItem.dailyStock === null) continue;
        const stockUpdate = await transaction.menuItem.updateMany({
          where: {
            id: menuItemId,
            isAvailable: true,
            dailyStock: { gte: quantity },
          },
          data: { dailyStock: { decrement: quantity } },
        });
        if (stockUpdate.count !== 1) {
          throw new Error("DAILY_STOCK_UNAVAILABLE");
        }
        await transaction.menuItem.updateMany({
          where: { id: menuItemId, dailyStock: 0 },
          data: { isAvailable: false },
        });
      }

      await transaction.table.update({
        where: { id: table.id },
        data: { status: "OCCUPIED" },
      });
      let session = await transaction.tableSession.findFirst({
        where: { tableId: table.id, status: "OPEN" },
        orderBy: { openedAt: "asc" },
      });
      if (!session) {
        session = await transaction.tableSession.create({
          data: { tableId: table.id },
        });
      }

      let check = await transaction.check.findFirst({
        where: { sessionId: session.id, status: "OPEN" },
        orderBy: { checkNumber: "asc" },
      });
      if (!check) {
        const checkNumber =
          (await transaction.check.count({ where: { sessionId: session.id } })) + 1;
        check = await transaction.check.create({
          data: { sessionId: session.id, checkNumber },
        });
      }

      const orderNumber =
        (await transaction.order.count({ where: { checkId: check.id } })) + 1;
      const createdOrder = await transaction.order.create({
        data: {
          tableId: table.id,
          checkId: check.id,
          orderNumber,
          status: "PENDING",
          totalAmount: orderTotal,
          items: {
            create: pricedItems.map(({ input, menuItem, selectedOptions }) => ({
              menuItemId: menuItem.id,
              quantity: input.quantity,
              unitPrice: menuItem.price,
              note: input.note,
              status: "QUEUED",
              modifiers: {
                create: selectedOptions.map((option) => ({
                  modifierOptionId: option.id,
                  optionName: option.name,
                  priceDelta: option.priceDelta,
                })),
              },
            })),
          },
        },
        include: { items: { include: { modifiers: true } } },
      });

      await transaction.check.update({
        where: { id: check.id },
        data: {
          subtotal: { increment: orderTotal },
          totalAmount: { increment: orderTotal },
        },
      });
      await writeAuditLog(transaction, {
        action: "ORDER_CREATED",
        entityType: "Order",
        entityId: createdOrder.id,
        after: {
          tableId: table.id,
          checkId: check.id,
          orderNumber,
          amount: orderTotal.toString(),
          itemCount: orderItems.length,
        },
      });

      return createdOrder;
    });

    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "QR_INVALID") {
      return NextResponse.json({ error: "QR kod geçersiz veya masa kapalı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "MENU_ITEM_UNAVAILABLE") {
      return NextResponse.json({ error: "Ürünlerden biri artık satışta değil." }, { status: 400 });
    }
    if (error instanceof Error && error.message === "MENU_PRICE_CHANGED") {
      return NextResponse.json({ error: "Ürün fiyatı güncellendi. Lütfen sepeti kontrol edin." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "MODIFIER_SELECTION_INVALID") {
      return NextResponse.json({ error: "Ürün seçeneklerini yeniden kontrol edin." }, { status: 400 });
    }
    if (error instanceof Error && error.message === "DAILY_STOCK_UNAVAILABLE") {
      return NextResponse.json({ error: "Ürün stokta kalmadı." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "ORDER_TOTAL_LIMIT") {
      return NextResponse.json({ error: "Sipariş toplamı izin verilen üst sınırı aşıyor." }, { status: 400 });
    }

    console.error("Sipariş oluşturulurken hata oluştu:", error);
    return NextResponse.json(
      { error: "Sipariş oluşturulamadı. Lütfen tekrar deneyin." },
      { status: 500 },
    );
  }
}
