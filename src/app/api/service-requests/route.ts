import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireStaffSession(
    request,
    ["WAITER", "KITCHEN", "CASHIER", "ADMIN"],
    "Bu işlem için personel yetkisi gereklidir.",
  );
  if (!auth.ok) return auth.response;
  const session = auth.session;
  const requestedTypes =
    session.role === "CASHIER"
      ? ["REQUEST_BILL" as const]
      : ["CALL_WAITER" as const, "REQUEST_BILL" as const];
  try {
    const requests = await prisma.serviceRequest.findMany({
      where: {
        status: { not: "RESOLVED" },
        type: { in: requestedTypes },
      },
      orderBy: { createdAt: "asc" },
      include: {
        table: { select: { id: true, number: true } },
        session: { select: { id: true } },
      },
    });
    return auth.syncResponseCookie(NextResponse.json(requests));
  } catch (error) {
    console.error("Masa hizmet talepleri yüklenemedi:", error);
    return NextResponse.json(
      { error: "Hizmet talepleri şu anda alınamıyor." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("token" in body) ||
    typeof body.token !== "string" ||
    body.token.length < 32 ||
    !("type" in body) ||
    (body.type !== "CALL_WAITER" && body.type !== "REQUEST_BILL")
  ) {
    return NextResponse.json({ error: "QR kodu veya talep türü geçersiz." }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const table = await transaction.table.findFirst({
        where: { qrToken: body.token as string, isActive: true },
        select: { id: true },
      });
      if (!table) throw new Error("QR_INVALID");

      await transaction.table.update({
        where: { id: table.id },
        data: { status: "OCCUPIED" },
      });
      let session = await transaction.tableSession.findFirst({
        where: { tableId: table.id, status: "OPEN" },
        orderBy: { openedAt: "asc" },
      });
      if (!session) {
        session = await transaction.tableSession.create({
          data: { tableId: table.id },
        });
      }

      if (body.type === "REQUEST_BILL") {
        const openCheck = await transaction.check.findFirst({
          where: { sessionId: session.id, status: "OPEN" },
          select: { id: true },
        });
        if (!openCheck) throw new Error("NO_OPEN_CHECK");
        await transaction.table.update({
          where: { id: table.id },
          data: { status: "BILL_REQUESTED" },
        });
      }

      const existing = await transaction.serviceRequest.findFirst({
        where: {
          sessionId: session.id,
          type: body.type as "CALL_WAITER" | "REQUEST_BILL",
          status: { not: "RESOLVED" },
        },
        orderBy: { createdAt: "desc" },
      });
      if (existing) return existing;

      const serviceRequest = await transaction.serviceRequest.create({
        data: {
          sessionId: session.id,
          tableId: table.id,
          type: body.type as "CALL_WAITER" | "REQUEST_BILL",
        },
      });
      await writeAuditLog(transaction, {
        action: "SERVICE_REQUEST_CREATED",
        entityType: "ServiceRequest",
        entityId: serviceRequest.id,
        after: { tableId: table.id, type: serviceRequest.type },
      });
      return serviceRequest;
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "QR_INVALID") {
      return NextResponse.json({ error: "QR kod geçersiz veya masa kapalı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "NO_OPEN_CHECK") {
      return NextResponse.json({ error: "Bu masada açık adisyon bulunmuyor." }, { status: 409 });
    }
    console.error("Masa hizmet talebi oluşturulamadı:", error);
    return NextResponse.json(
      { error: "Hizmet talebi iletilemedi." },
      { status: 500 },
    );
  }
}

