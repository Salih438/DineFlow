import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["CASHIER", "ADMIN"],
    "Bu işlem için kasa yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;

  try {
    const tables = await prisma.table.findMany({
      where: {
        status: { in: ["OCCUPIED", "BILL_REQUESTED"] },
        isActive: true,
      },
      orderBy: { number: "asc" },
      include: {
        sessions: {
          where: { status: "OPEN" },
          orderBy: { openedAt: "asc" },
          take: 1,
          include: {
            checks: {
              where: { status: "OPEN" },
              orderBy: { checkNumber: "asc" },
              include: {
                payments: { select: { amount: true } },
                orders: {
                  where: { status: { notIn: ["CANCELLED", "PAID"] } },
                  orderBy: { orderNumber: "asc" },
                  include: {
                    items: {
                      include: {
                        menuItem: { select: { id: true, name: true } },
                        modifiers: {
                          select: { optionName: true, priceDelta: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    return auth.syncResponseCookie(
      NextResponse.json(
        tables.flatMap((table) =>
          table.sessions.flatMap((session) =>
            session.checks.map((check) => {
              const paidAmount = check.payments.reduce(
                (sum, payment) => sum.add(payment.amount),
                new Prisma.Decimal(0),
              );
              return {
                id: table.id,
                number: table.number,
                status: table.status,
                sessionId: session.id,
                checkId: check.id,
                checkNumber: check.checkNumber,
                totalAmount: check.totalAmount,
                amountDue: check.totalAmount.sub(paidAmount).toFixed(2),
                orders: check.orders,
              };
            }),
          ),
        ),
      ),
    );
  } catch (error) {
    console.error("Kasa bilgileri yüklenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Kasa bilgileri şu anda yüklenemiyor." },
      { status: 500 },
    );
  }
}
