import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Bu uç nokta yalnızca geliştirme modunda kullanılabilir." },
      { status: 404 },
    );
  }

  try {
    const tables = await prisma.table.findMany({
      where: { isActive: true },
      orderBy: { number: "asc" },
      select: { number: true, qrToken: true },
    });

    return NextResponse.json(tables);
  } catch (error) {
    console.error("Masalar yüklenirken hata oluştu:", error);
    return NextResponse.json(
      { error: "Masalar şu anda yüklenemiyor." },
      { status: 500 },
    );
  }
}
