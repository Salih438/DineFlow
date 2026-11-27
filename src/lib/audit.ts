import type { Prisma } from "@prisma/client";

type AuditWriter = Pick<Prisma.TransactionClient, "auditLog">;

type AuditEntry = {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  reason?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

export function writeAuditLog(
  transaction: AuditWriter,
  entry: AuditEntry,
) {
  return transaction.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      reason: entry.reason,
      before: entry.before,
      after: entry.after,
    },
  });
}
