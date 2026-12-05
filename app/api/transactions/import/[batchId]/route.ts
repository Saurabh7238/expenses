import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ batchId: string }> },
) {
  try {
    const userId = await requireUserId();
    const { batchId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(batchId)) {
      return NextResponse.json({ error: "Import batch not found." }, { status: 404 });
    }
    await connectDatabase();
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const result = await Transaction.updateMany(
      { userId: userObjectId, importBatchId: batchId, deletedAt: null },
      { $set: { deletedAt: new Date() } },
    );
    if (result.modifiedCount > 0) invalidateDashboardCache(userId);
    await AuditLog.create({
      userId: userObjectId,
      action: "delete",
      entityType: "TransactionImport",
      entityId: new mongoose.Types.ObjectId(batchId),
      after: { deletedCount: result.modifiedCount, batchId },
    });
    return NextResponse.json({ success: true, deletedCount: result.modifiedCount });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not undo this transaction import." }, { status: 500 });
  }
}
