import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

function getTurkeyDayRange(now: Date) {
  const timeZone = "Europe/Istanbul";
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const partsFor = (date: Date) =>
    Object.fromEntries(
      formatter
        .formatToParts(date)
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, Number(part.value)]),
    );
  const localParts = partsFor(now);
  const localDay = Date.UTC(localParts.year, localParts.month - 1, localParts.day);
  const localNextDay = localDay + 24 * 60 * 60 * 1000;
  const utcForLocalMidnight = (localMidnight: number) => {
    let utcGuess = localMidnight;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const actual = partsFor(new Date(utcGuess));
      const actualAsUtc = Date.UTC(
        actual.year,
        actual.month - 1,
        actual.day,
        actual.hour,
        actual.minute,
        actual.second,
      );
      utcGuess += localMidnight - actualAsUtc;
    }
    return new Date(utcGuess);
  };

  return {
    start: utcForLocalMidnight(localDay),
    end: utcForLocalMidnight(localNextDay),
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["ADMIN"],
    "Bu işlem için yönetici yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  const { start, end } = getTurkeyDayRange(new Date());
  const todayPaidChecks = {
    status: "PAID" as const,
    paidAt: { gte: start, lt: end },
  };
  const todayPayments = { createdAt: { gte: start, lt: end } };

  try {
    const [revenue, completedChecks, openTables, pendingOrders, popularGroups] =
      await prisma.$transaction([
        prisma.payment.aggregate({
          where: todayPayments,
          _sum: { amount: true },
        }),
        prisma.check.count({ where: todayPaidChecks }),
        prisma.table.count({
          where: {
            isActive: true,
            status: { in: ["OCCUPIED", "BILL_REQUESTED"] },
          },
        }),
        prisma.order.count({
          where: {
            status: { notIn: ["COMPLETED", "CANCELLED", "PAID", "SERVED"] },
          },
        }),
        prisma.orderItem.groupBy({
          by: ["menuItemId"],
          where: { order: { check: todayPaidChecks } },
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

    return auth.syncResponseCookie(
      NextResponse.json({
        revenue: revenue._sum.amount?.toString() ?? "0.00",
        completedOrders: completedChecks,
        openTables,
        pendingOrders,
        topProducts: popularGroups.map((item) => ({
          id: item.menuItemId,
          name: namesById.get(item.menuItemId) ?? "Ürün",
          quantity: item._sum?.quantity ?? 0,
        })),
      }),
    );
  } catch (error) {
    console.error("Günlük yönetici raporu hesaplanırken hata oluştu:", error);
    return NextResponse.json(
      { error: "Günlük rapor şu anda alınamıyor." },
      { status: 500 },
    );
  }
}
