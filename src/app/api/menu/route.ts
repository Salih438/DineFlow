import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!token) {
    return NextResponse.json(
      { error: "Menüyü görüntülemek için masa QR kodunu tarayın." },
      { status: 400 },
    );
  }

  try {
    const table = await prisma.table.findFirst({
      where: { qrToken: token, isActive: true },
      select: { number: true, status: true },
    });
    if (!table) {
      return NextResponse.json(
        { error: "QR kod geçersiz veya artık etkin değil." },
        { status: 404 },
      );
    }

    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        menuItems: {
          where: {
            isAvailable: true,
            OR: [{ dailyStock: null }, { dailyStock: { gt: 0 } }],
          },
          orderBy: { name: "asc" },
          include: {
            modifierGroups: {
              orderBy: { sortOrder: "asc" },
              include: {
                modifierGroup: {
                  include: {
                    options: {
                      where: { isAvailable: true },
                      orderBy: { name: "asc" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ categories, table });
  } catch (error) {
    console.error("Menü yüklenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Menü şu anda yüklenemiyor." },
      { status: 500 },
    );
  }
}
