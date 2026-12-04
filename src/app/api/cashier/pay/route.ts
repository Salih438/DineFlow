import { NextRequest, NextResponse } from "next/server";
import { PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

type AllocationInput = { itemId: string; quantity: number };
type PaymentInput = {
  mode: "FULL" | "PARTIAL";
  checkId: string;
  method: PaymentMethod;
  items?: AllocationInput[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parsePaymentInput(value: unknown): PaymentInput | null {
  if (
    !isRecord(value) ||
    (value.mode !== "FULL" && value.mode !== "PARTIAL") ||
    typeof value.checkId !== "string" ||
    !value.checkId ||
    (value.method !== "CASH" &&
      value.method !== "CREDIT_CARD" &&
      value.method !== "MEAL_CARD")
  ) {
    return null;
  }

  if (value.mode === "FULL") {
    return {
      mode: "FULL",
      checkId: value.checkId,
      method: value.method,
    };
  }
  if (
    !Array.isArray(value.items) ||
    value.items.length === 0 ||
    value.items.length > 50 ||
    !value.items.every(
      (item) =>
        isRecord(item) &&
        typeof item.itemId === "string" &&
        item.itemId.length > 0 &&
        typeof item.quantity === "number" &&
        Number.isSafeInteger(item.quantity) &&
        item.quantity > 0 &&
        item.quantity <= 50,
    )
  ) {
    return null;
  }

  const items = value.items as AllocationInput[];
  if (new Set(items.map((item) => item.itemId)).size !== items.length) {
    return null;
  }
  return { mode: "PARTIAL", checkId: value.checkId, method: value.method, items };
}

export async function POST(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["CASHIER", "ADMIN"],
    "Kasa yetkisi bulunmuyor.",
  );
  if (!auth.ok) return auth.response;
  const session = auth.session;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }
  const input = parsePaymentInput(body);
  if (!input) {
    return NextResponse.json(
      { error: "Adisyon, tahsilat yöntemi ve ürün adetlerini kontrol edin." },
      { status: 400 },
    );
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const currentCheck = await transaction.check.findUnique({
        where: { id: input.checkId },
        include: { session: { select: { id: true, tableId: true, status: true } } },
      });
      if (!currentCheck) throw new Error("CHECK_NOT_FOUND");
      if (currentCheck.status !== "OPEN" || currentCheck.session.status !== "OPEN") {
        throw new Error("CHECK_NOT_OPEN");
      }

      await transaction.table.update({
        where: { id: currentCheck.session.tableId },
        data: { status: "OCCUPIED" },
      });
      const [user, shift, check] = await Promise.all([
        transaction.staffUser.findUnique({ where: { id: session.userId } }),
        transaction.shift.findFirst({
          where: { status: "OPEN" },
          orderBy: { openedAt: "desc" },
        }),
        transaction.check.findUnique({
          where: { id: input.checkId },
          include: {
            payments: { select: { amount: true } },
            orders: {
              where: { status: { notIn: ["CANCELLED", "PAID"] } },
              include: {
                items: {
                  include: {
                    modifiers: { select: { priceDelta: true } },
                  },
                },
              },
            },
          },
        }),
      ]);
      if (
        !user ||
        !user.isActive ||
        (user.role !== "CASHIER" && user.role !== "ADMIN")
      ) {
        throw new Error("CASHIER_FORBIDDEN");
      }
      if (!shift) throw new Error("NO_OPEN_SHIFT");
      if (!check || check.status !== "OPEN") throw new Error("CHECK_NOT_OPEN");

      const openItems = check.orders.flatMap((order) => order.items)
        .map((item) => ({
          ...item,
          remainingQuantity: item.quantity - item.paidQuantity,
          grossUnitPrice: item.modifiers.reduce(
            (total, modifier) => total.add(modifier.priceDelta),
            item.unitPrice,
          ),
        }))
        .filter((item) => item.remainingQuantity > 0);

      const selected = input.mode === "FULL"
        ? openItems.map((item) => ({
            item,
            quantity: item.remainingQuantity,
          }))
        : input.items!.map((allocation) => {
            const item = openItems.find((candidate) => candidate.id === allocation.itemId);
            if (!item || allocation.quantity > item.remainingQuantity) {
              throw new Error("ITEM_NOT_PAYABLE");
            }
            return { item, quantity: allocation.quantity };
          });
      if (selected.length === 0) throw new Error("NO_PAYABLE_ITEMS");

      const grossSelected = selected.reduce(
        (sum, allocation) =>
          sum.add(allocation.item.grossUnitPrice.mul(allocation.quantity)),
        new Prisma.Decimal(0),
      );
      const paidAmount = check.payments.reduce(
        (sum, payment) => sum.add(payment.amount),
        new Prisma.Decimal(0),
      );
      const balanceDue = check.totalAmount.sub(paidAmount).toDecimalPlaces(2);
      const remainingGross = openItems.reduce(
        (sum, item) => sum.add(item.grossUnitPrice.mul(item.remainingQuantity)),
        new Prisma.Decimal(0),
      );
      const allRemainingSelected =
        selected.length === openItems.length &&
        selected.every((allocation) =>
          allocation.quantity === allocation.item.remainingQuantity,
        );
      const amount =
        input.mode === "FULL" || allRemainingSelected
          ? balanceDue
          : check.subtotal.greaterThan(0)
            ? grossSelected
                .mul(check.totalAmount)
                .div(check.subtotal)
                .toDecimalPlaces(2)
            : grossSelected;
      if (
        amount.lessThanOrEqualTo(0) ||
        amount.greaterThan(balanceDue) ||
        grossSelected.greaterThan(remainingGross)
      ) {
        throw new Error("INVALID_PAYMENT_AMOUNT");
      }

      const payment = await transaction.payment.create({
        data: {
          checkId: check.id,
          shiftId: shift.id,
          processedById: user.id,
          method: input.method,
          amount,
        },
      });

      let allocatedAmount = new Prisma.Decimal(0);
      for (let index = 0; index < selected.length; index += 1) {
        const allocation = selected[index];
        const isLast = index === selected.length - 1;
        const lineGross = allocation.item.grossUnitPrice.mul(allocation.quantity);
        const allocationAmount = isLast
          ? amount.sub(allocatedAmount)
          : amount.mul(lineGross).div(grossSelected).toDecimalPlaces(2);
        allocatedAmount = allocatedAmount.add(allocationAmount);

        await transaction.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            orderItemId: allocation.item.id,
            quantity: allocation.quantity,
            amount: allocationAmount,
          },
        });
        const paidQuantity = allocation.item.paidQuantity + allocation.quantity;
        await transaction.orderItem.update({
          where: { id: allocation.item.id },
          data: {
            paidQuantity,
            isPaid: paidQuantity >= allocation.item.quantity,
          },
        });
      }

      const refreshedItems = await transaction.orderItem.findMany({
        where: { order: { checkId: check.id } },
        select: { quantity: true, paidQuantity: true },
      });
      const allItemsPaid = refreshedItems.every(
        (item) => item.paidQuantity >= item.quantity,
      );
      const updatedPaidAmount = paidAmount.add(amount);
      const closed = allItemsPaid &&
        updatedPaidAmount.greaterThanOrEqualTo(check.totalAmount);
      if (closed) {
        await transaction.check.update({
          where: { id: check.id },
          data: { status: "PAID", paidAt: new Date() },
        });
        await transaction.order.updateMany({
          where: { checkId: check.id, status: { in: ["PENDING", "IN_PROGRESS"] } },
          data: { status: "COMPLETED", paidAt: new Date() },
        });
        const remainingChecks = await transaction.check.count({
          where: {
            sessionId: check.sessionId,
            status: "OPEN",
            id: { not: check.id },
          },
        });
        if (remainingChecks === 0) {
          await transaction.tableSession.update({
            where: { id: check.sessionId },
            data: { status: "CLOSED", closedAt: new Date() },
          });
          await transaction.table.update({
            where: { id: currentCheck.session.tableId },
            data: { status: "AVAILABLE" },
          });
          await transaction.serviceRequest.updateMany({
            where: {
              sessionId: check.sessionId,
              status: { not: "RESOLVED" },
            },
            data: {
              status: "RESOLVED",
              resolvedAt: new Date(),
              resolvedById: user.id,
            },
          });
        }
      }

      await writeAuditLog(transaction, {
        actorId: user.id,
        action: "PAYMENT_PROCESSED",
        entityType: "Payment",
        entityId: payment.id,
        after: {
          checkId: check.id,
          method: input.method,
          amount: amount.toString(),
          allocationCount: selected.length,
          closed,
        },
      });
      return {
        payment,
        checkId: check.id,
        closed,
        paidAmount: amount.toFixed(2),
      };
    });

    return auth.syncResponseCookie(NextResponse.json(result));
  } catch (error) {
    if (error instanceof Error && error.message === "CHECK_NOT_FOUND") {
      return NextResponse.json({ error: "Adisyon bulunamadı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "CHECK_NOT_OPEN") {
      return NextResponse.json({ error: "Adisyon açık değil." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "CASHIER_FORBIDDEN") {
      return NextResponse.json({ error: "Kasa yetkisi bulunmuyor." }, { status: 403 });
    }
    if (error instanceof Error && error.message === "NO_OPEN_SHIFT") {
      return NextResponse.json({ error: "Tahsilat için açık vardiya bulunmuyor." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "ITEM_NOT_PAYABLE") {
      return NextResponse.json({ error: "Seçilen ürün adedi ödenebilir miktarı aşıyor." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "NO_PAYABLE_ITEMS") {
      return NextResponse.json({ error: "Tahsil edilecek ürün bulunmuyor." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "INVALID_PAYMENT_AMOUNT") {
      return NextResponse.json({ error: "Tahsilat tutarı adisyon bakiyesiyle uyuşmuyor." }, { status: 409 });
    }

    console.error("Tahsilat sırasında hata oluştu:", error);
    return NextResponse.json(
      { error: "Ödeme tamamlanamadı." },
      { status: 500 },
    );
  }
}
