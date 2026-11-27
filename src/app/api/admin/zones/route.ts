import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  try {
    const zones = await prisma.zone.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, sortOrder: true },
    });
    return NextResponse.json(zones);
  } catch (error) {
    console.error("Salon bölgeleri yüklenemedi:", error);
    return NextResponse.json(
      { error: "Salon bölgeleri şu anda alınamıyor." },
      { status: 500 },
    );
  }
}
