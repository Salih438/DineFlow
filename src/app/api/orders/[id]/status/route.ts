import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const nextItemStatus = {
  QUEUED: "PREPARING",
  PREPARING: "READY",
  READY: "SERVED",
} as const;

const actionLabels = {
  PREPARING: "Hazırlamaya alındı",
  READY: "Hazırlandı",
  SERVED: "Servis edildi",
} as const;

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const auth = await requireStaffSession(
    request,
    ["WAITER", "KITCHEN", "ADMIN"],
    "Bu işlem için personel yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;
  const session = auth.session;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("itemId" in body) ||
    typeof body.itemId !== "string" ||
    !("status" in body) ||
    (body.status !== "PREPARING" &&
      body.status !== "READY" &&
      body.status !== "SERVED")
  ) {
    return NextResponse.json(
      { error: "Sipariş kalemi ve geçerli hazırlık durumu gereklidir." },
      { status: 400 },
    );
  }

  const { id: orderId } = await params;
  const itemId = body.itemId;
  const targetStatus = body.status;

  if (
    session.role === "KITCHEN" &&
    targetStatus !== "PREPARING" &&
    targetStatus !== "READY"
  ) {
    return auth.syncResponseCookie(
      NextResponse.json(
        { error: "Mutfak personeli yalnızca hazırlama ve hazır durumuna geçiş yapabilir." },
        { status: 403 },
      ),
    );
  }
  if (session.role === "WAITER" && targetStatus !== "SERVED") {
    return auth.syncResponseCookie(
      NextResponse.json(
        { error: "Garson yalnızca hazır ürünleri servis edildi olarak işaretleyebilir." },
        { status: 403 },
      ),
    );
  }

  try {
    const updatedOrder = await prisma.$transaction(async (transaction) => {
      const item = await transaction.orderItem.findFirst({
        where: { id: itemId, orderId },
        select: { id: true, status: true },
      });
      if (!item) throw new Error("ITEM_NOT_FOUND");
      if (nextItemStatus[item.status as keyof typeof nextItemStatus] !== targetStatus) {
        throw new Error("INVALID_ITEM_TRANSITION");
      }

      const updated = await transaction.orderItem.updateMany({
        where: { id: item.id, orderId, status: item.status },
        data: { status: targetStatus },
      });
      if (updated.count !== 1) throw new Error("INVALID_ITEM_TRANSITION");

      const items = await transaction.orderItem.findMany({
        where: { orderId },
        select: { status: true },
      });
      const allFinished = items.every(
        (orderItem) => orderItem.status === "SERVED" || orderItem.status === "VOID",
      );
      const hasStarted = items.some((orderItem) => orderItem.status !== "QUEUED");
      const status = allFinished
        ? "COMPLETED"
        : hasStarted
          ? "IN_PROGRESS"
          : "PENDING";
      await transaction.order.update({
        where: { id: orderId },
        data: { status },
      });
      await writeAuditLog(transaction, {
        actorId: session.userId,
        action: `ORDER_ITEM_${targetStatus}`,
        entityType: "OrderItem",
        entityId: item.id,
        before: { status: item.status },
        after: { status: targetStatus, orderStatus: status },
      });

      return transaction.order.findUnique({
        where: { id: orderId },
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
    });

    return auth.syncResponseCookie(
      NextResponse.json({
        ...updatedOrder,
        table: {
          number:
            updatedOrder?.check?.session.table.number ??
            updatedOrder?.table?.number ??
            0,
        },
        itemMessage: actionLabels[targetStatus],
      }),
    );
  } catch (error) {
    if (error instanceof Error && error.message === "ITEM_NOT_FOUND") {
      return NextResponse.json({ error: "Sipariş kalemi bulunamadı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "INVALID_ITEM_TRANSITION") {
      return NextResponse.json(
        { error: "Sipariş kalemi artık bu aşamaya ilerletilemez." },
        { status: 409 },
      );
    }
    console.error("Sipariş kalemi güncellenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Sipariş kalemi güncellenemedi." },
      { status: 500 },
    );
  }
}
