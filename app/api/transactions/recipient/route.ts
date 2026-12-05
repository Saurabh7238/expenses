import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { Contact } from "@/server/models/contact";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

const recipientSchema = z.object({
  personName: z.string().trim().min(1).max(200),
  mobileNumber: z.string().trim().max(30),
  email: z.union([z.email(), z.literal("")]),
});

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function PATCH(request: Request) {
  try {
    const userId = new mongoose.Types.ObjectId(await requireUserId());
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: "Request must come from this Ledger app." }, { status: 403 });
    }
    const parsed = recipientSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid recipient name, mobile number, and email." }, { status: 400 });
    }

    await connectDatabase();
    const normalizedName = parsed.data.personName.toLowerCase().replace(/\s+/g, " ").trim();
    const normalizedMobile = parsed.data.mobileNumber.replace(/\D/g, "");
    if (normalizedMobile) {
      const duplicateMobile = await Contact.findOne({
        userId,
        normalizedMobile,
        normalizedName: { $ne: normalizedName },
        deletedAt: null,
      }).select("_id");
      if (duplicateMobile) {
        return NextResponse.json({ error: "That mobile number is already saved for another recipient." }, { status: 409 });
      }
    }
    const contact = await Contact.findOneAndUpdate(
      { userId, normalizedName, deletedAt: null },
      {
        $set: {
          name: parsed.data.personName,
          normalizedName,
          mobileNumber: parsed.data.mobileNumber,
          normalizedMobile,
          email: parsed.data.email,
        },
        $setOnInsert: { userId },
      },
      { new: true, upsert: true, runValidators: true },
    );

    const updated = await Transaction.updateMany(
      {
        userId,
        $or: [
          { contactId: contact._id },
          { personName: { $regex: `^${escapeRegExp(parsed.data.personName)}$`, $options: "i" } },
        ],
      },
      {
        $set: {
          contactId: contact._id,
          personName: contact.name,
          mobileNumber: contact.mobileNumber,
          email: contact.email,
        },
      },
    );
    if (updated.modifiedCount > 0) invalidateDashboardCache(userId.toString());
    await AuditLog.create({
      userId,
      action: "update",
      entityType: "Contact",
      entityId: contact._id,
      after: {
        name: contact.name,
        mobileNumber: contact.mobileNumber,
        email: contact.email,
        updatedTransactionCount: updated.modifiedCount,
      },
    });

    return NextResponse.json({
      success: true,
      contactId: contact._id.toString(),
      matchedTransactionCount: updated.matchedCount,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not update this recipient's saved details." }, { status: 500 });
  }
}
