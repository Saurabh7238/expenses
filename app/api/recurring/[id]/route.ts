import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { RecurringTransaction } from "@/server/models/recurring-transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

const activeSchema = z.object({ isActive: z.boolean() });

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Recurring transaction not found." }, { status: 404 });
    }
    const parsed = activeSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid recurring transaction update." }, { status: 400 });
    }
    await connectDatabase();
    const template = await RecurringTransaction.findOneAndUpdate(
      { _id: id, userId, deletedAt: null },
      { $set: { isActive: parsed.data.isActive } },
      { new: true, runValidators: true },
    ).lean();
    if (!template) {
      return NextResponse.json({ error: "Recurring transaction not found." }, { status: 404 });
    }
    invalidateDashboardCache(userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not update recurring transaction." }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Recurring transaction not found." }, { status: 404 });
    }
    await connectDatabase();
    const result = await RecurringTransaction.updateOne(
      { _id: id, userId, deletedAt: null },
      { $set: { deletedAt: new Date(), isActive: false } },
    );
    if (result.matchedCount === 0) {
      return NextResponse.json({ error: "Recurring transaction not found." }, { status: 404 });
    }
    invalidateDashboardCache(userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not delete recurring transaction." }, { status: 500 });
  }
}
