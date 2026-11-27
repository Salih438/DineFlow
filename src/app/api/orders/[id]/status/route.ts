import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const previousStatus = {
  PREPARING: "PENDING",
  SERVED: "PREPARING",
} as const;

export async function PATCH(request: Request, { params }: RouteContext) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("status" in body) ||
    (body.status !== "PREPARING" && body.status !== "SERVED")
  ) {
    return NextResponse.json(
      { error: "Sipariş durumu PENDING -> PREPARING -> SERVED sırasıyla ilerlemelidir." },
      { status: 400 },
    );
  }

  const { id } = await params;
  const status = body.status;

  try {
    const updatedOrder = await prisma.$transaction(async (transaction) => {
      const update = await transaction.order.updateMany({
        where: { id, status: previousStatus[status] },
        data: { status },
      });

      if (update.count === 0) {
        const order = await transaction.order.findUnique({
          where: { id },
          select: { id: true },
        });
        return order ? null : undefined;
      }

      return transaction.order.findUnique({
        where: { id },
        include: {
          table: { select: { number: true } },
          items: { include: { menuItem: { select: { name: true } } } },
        },
      });
    });

    if (updatedOrder === undefined) {
      return NextResponse.json({ error: "Sipariş bulunamadı." }, { status: 404 });
    }
    if (updatedOrder === null) {
      return NextResponse.json(
        { error: "Sipariş durumu artık bu adıma ilerletilemez." },
        { status: 409 },
      );
    }

    return NextResponse.json(updatedOrder);
  } catch (error) {
    console.error("Sipariş durumu güncellenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Sipariş durumu güncellenemedi." },
      { status: 500 },
    );
  }
}
