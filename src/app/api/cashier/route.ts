import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  try {
    const tables = await prisma.table.findMany({
      where: { status: "OCCUPIED" },
      orderBy: { number: "asc" },
      include: {
        orders: {
          where: { status: { not: "PAID" } },
          orderBy: { createdAt: "asc" },
          include: {
            items: {
              where: { isPaid: false },
              include: {
                menuItem: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json(tables);
  } catch (error) {
    console.error("Kasa bilgileri yüklenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Kasa bilgileri şu anda yüklenemiyor." },
      { status: 500 },
    );
  }
}
