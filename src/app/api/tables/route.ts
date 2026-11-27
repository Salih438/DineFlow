import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  try {
    const tables = await prisma.table.findMany({
      orderBy: { number: "asc" },
      select: { id: true, number: true, status: true },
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