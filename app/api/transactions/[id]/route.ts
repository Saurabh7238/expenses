import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";
import { transactionUpdateSchema } from "@/server/validation/transaction";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    await connectDatabase();
    const transaction = await Transaction.findOne({
      _id: id,
      userId,
      deletedAt: null,
    }).lean();
    if (!transaction) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }
    return NextResponse.json({ transaction });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load transaction" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid transaction" }, { status: 404 });
    }
    const parsed = transactionUpdateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid transaction details" }, { status: 400 });
    }

    await connectDatabase();
    const before = await Transaction.findOne({
      _id: id,
      userId,
      deletedAt: null,
    }).lean();
    if (!before) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    const transaction = await Transaction.findOneAndUpdate(
      { _id: id, userId, deletedAt: null },
      {
        ...parsed.data,
        transactionDate: new Date(`${parsed.data.transactionDate}T00:00:00.000Z`),
        email: parsed.data.email ?? "",
      },
      { new: true, runValidators: true },
    );
    if (transaction) invalidateDashboardCache(userId);

    await AuditLog.create({
      userId,
      action: "update",
      entityType: "Transaction",
      entityId: id,
      before,
      after: transaction,
    });

    return NextResponse.json({ transaction });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not update transaction" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    await connectDatabase();

    const before = await Transaction.findOne({
      _id: id,
      userId,
      deletedAt: null,
    }).lean();
    if (!before) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    const result = await Transaction.updateOne(
      { _id: id, userId, deletedAt: null },
      { $set: { deletedAt: new Date() } },
    );
    if (result.modifiedCount > 0) invalidateDashboardCache(userId);
    await AuditLog.create({
      userId,
      action: "delete",
      entityType: "Transaction",
      entityId: id,
      before,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not delete transaction" }, { status: 500 });
  }
}
