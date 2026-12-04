import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { requireStaffSession } from "@/lib/request-session";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const auth = await requireStaffSession(
    request,
    ["WAITER", "KITCHEN", "CASHIER", "ADMIN"],
    "Bu talep için rol yetkiniz yok.",
  );
  if (!auth.ok) return auth.response;
  const session = auth.session;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("status" in body) ||
    (body.status !== "ACKNOWLEDGED" && body.status !== "RESOLVED")
  ) {
    return NextResponse.json({ error: "Talep durumu geçersiz." }, { status: 400 });
  }

  const { id } = await params;
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const current = await transaction.serviceRequest.findUnique({
        where: { id },
      });
      if (!current) throw new Error("REQUEST_NOT_FOUND");
      const canResolveWaiter =
        session.role === "WAITER" ||
        session.role === "KITCHEN" ||
        session.role === "ADMIN";
      const canResolveBill =
        session.role === "WAITER" ||
        session.role === "CASHIER" ||
        session.role === "ADMIN";
      if (
        (current.type === "CALL_WAITER" && !canResolveWaiter) ||
        (current.type === "REQUEST_BILL" && !canResolveBill)
      ) {
        throw new Error("REQUEST_FORBIDDEN");
      }
      if (current.status === "RESOLVED") throw new Error("REQUEST_ALREADY_RESOLVED");

      const nextStatus = body.status as "ACKNOWLEDGED" | "RESOLVED";
      const updated = await transaction.serviceRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          ...(nextStatus === "RESOLVED"
            ? { resolvedAt: new Date(), resolvedById: session.userId }
            : {}),
        },
      });
      if (nextStatus === "RESOLVED" && current.type === "REQUEST_BILL") {
        await transaction.table.update({
          where: { id: current.tableId },
          data: { status: "OCCUPIED" },
        });
      }
      await writeAuditLog(transaction, {
        actorId: session.userId,
        action: `SERVICE_REQUEST_${nextStatus}`,
        entityType: "ServiceRequest",
        entityId: id,
        before: { status: current.status },
        after: { status: nextStatus },
      });
      return updated;
    });
    return auth.syncResponseCookie(NextResponse.json(result));
  } catch (error) {
    if (error instanceof Error && error.message === "REQUEST_NOT_FOUND") {
      return NextResponse.json({ error: "Talep bulunamadı." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "REQUEST_FORBIDDEN") {
      return NextResponse.json({ error: "Bu talep için rol yetkiniz yok." }, { status: 403 });
    }
    if (error instanceof Error && error.message === "REQUEST_ALREADY_RESOLVED") {
      return NextResponse.json({ error: "Talep zaten sonuçlandırılmış." }, { status: 409 });
    }
    console.error("Masa hizmet talebi güncellenemedi:", error);
    return NextResponse.json({ error: "Talep güncellenemedi." }, { status: 500 });
  }
}
