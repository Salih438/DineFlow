import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    typeof body.number !== "number" ||
    !Number.isSafeInteger(body.number) ||
    body.number < 1
  ) {
    return NextResponse.json(
      { error: "Masa numarası pozitif bir tam sayı olmalıdır." },
      { status: 400 },
    );
  }

  try {
    const table = await prisma.table.create({ data: { number: body.number } });
    return NextResponse.json(table, { status: 201 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Bu masa numarası zaten kullanılıyor." },
        { status: 409 },
      );
    }

    console.error("Masa oluşturulurken hata oluştu:", error);
    return NextResponse.json({ error: "Masa eklenemedi." }, { status: 500 });
  }
}
