import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { Contact } from "@/server/models/contact";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

const mergeSchema = z.object({
  targetContactId: z.string().regex(/^[a-f\d]{24}$/i),
});

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    const parsed = mergeSchema.safeParse(await request.json());
    if (!mongoose.Types.ObjectId.isValid(id) || !parsed.success) {
      return NextResponse.json({ error: "Choose two valid contacts to merge." }, { status: 400 });
    }
    if (id === parsed.data.targetContactId) {
      return NextResponse.json({ error: "Choose a different contact to merge into." }, { status: 400 });
    }

    await connectDatabase();
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const [source, target] = await Promise.all([
      Contact.findOne({ _id: id, userId: userObjectId, deletedAt: null }).select("name"),
      Contact.findOne({ _id: parsed.data.targetContactId, userId: userObjectId, deletedAt: null }).select("name"),
    ]);
    if (!source || !target) {
      return NextResponse.json({ error: "Both contacts must belong to this account and be active." }, { status: 404 });
    }

    const moved = await Transaction.updateMany(
      {
        userId: userObjectId,
        deletedAt: null,
        $or: [
          { contactId: source._id },
          {
            contactId: null,
            personName: { $regex: `^${escapeRegExp(source.name)}$`, $options: "i" },
          },
        ],
      },
      { $set: { contactId: target._id } },
    );
    if (moved.modifiedCount > 0) invalidateDashboardCache(userId);
    await Contact.updateOne(
      { _id: source._id, userId: userObjectId, deletedAt: null },
      { $set: { deletedAt: new Date() } },
    );
    await AuditLog.create({
      userId: userObjectId,
      action: "update",
      entityType: "Contact",
      entityId: source._id,
      after: { mergedInto: target._id, movedTransactions: moved.modifiedCount },
    });
    return NextResponse.json({ success: true, targetContactId: target._id.toString(), movedTransactions: moved.modifiedCount });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not merge these contacts." }, { status: 500 });
  }
}
