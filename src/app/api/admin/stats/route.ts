import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function getTurkeyDayRange(now: Date) {
  // Group daily reports by the restaurant's Turkey-local calendar day (UTC+3).
  const turkeyOffsetMs = 3 * 60 * 60 * 1000;
  const turkeyTime = new Date(now.getTime() + turkeyOffsetMs);
  const start = new Date(
    Date.UTC(
      turkeyTime.getUTCFullYear(),
      turkeyTime.getUTCMonth(),
      turkeyTime.getUTCDate(),
    ) - turkeyOffsetMs,
  );

  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export async function GET() {
  const { start, end } = getTurkeyDayRange(new Date());
  const todayPaidOrders = {
    status: "PAID" as const,
    createdAt: { gte: start, lt: end },
  };

  try {
    const [revenue, completedOrders, popularGroups] = await prisma.$transaction([
      prisma.order.aggregate({
        where: todayPaidOrders,
        _sum: { totalAmount: true },
      }),
      prisma.order.count({ where: todayPaidOrders }),
      prisma.orderItem.groupBy({
        by: ["menuItemId"],
        where: { order: { is: todayPaidOrders } },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: "desc" } },
        take: 5,
      }),
    ]);

    const popularItems = await prisma.menuItem.findMany({
      where: { id: { in: popularGroups.map((item) => item.menuItemId) } },
      select: { id: true, name: true },
    });
    const namesById = new Map(popularItems.map((item) => [item.id, item.name]));

    return NextResponse.json({
      revenue: revenue._sum.totalAmount?.toString() ?? "0.00",
      completedOrders,
      topProducts: popularGroups.map((item) => ({
        id: item.menuItemId,
        name: namesById.get(item.menuItemId) ?? "Ürün",
        quantity: item._sum?.quantity ?? 0,
      })),
    });
  } catch (error) {
    console.error("Günlük yönetici raporu hesaplanırken hata oluştu:", error);
    return NextResponse.json(
      { error: "Günlük rapor şu anda alınamıyor." },
      { status: 500 },
    );
  }
}
