import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { Contact } from "@/server/models/contact";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

const contactSchema = z.object({
  name: z.string().trim().min(1).max(200),
  mobileNumber: z.string().trim().max(30).default(""),
  email: z.union([z.email(), z.literal("")]).default(""),
  notes: z.string().trim().max(2000).default(""),
});

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }

    await connectDatabase();
    const contact = await Contact.findOne({
      _id: id,
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
    }).select("name mobileNumber email notes").lean();
    if (!contact) {
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }
    return NextResponse.json({
      contact: {
        id: contact._id.toString(),
        name: contact.name,
        mobileNumber: contact.mobileNumber,
        email: contact.email,
        notes: contact.notes,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load contact." }, { status: 500 });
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
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }
    const parsed = contactSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter valid contact details." }, { status: 400 });
    }
    await connectDatabase();
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const normalizedName = parsed.data.name.toLowerCase().replace(/\s+/g, " ").trim();
    const normalizedMobile = parsed.data.mobileNumber.replace(/\D/g, "");
    const duplicateConditions: Record<string, unknown>[] = [{ normalizedName }];
    if (normalizedMobile) duplicateConditions.push({ normalizedMobile });
    const duplicate = await Contact.findOne({
      _id: { $ne: new mongoose.Types.ObjectId(id) },
      userId: userObjectId,
      deletedAt: null,
      $or: duplicateConditions,
    }).select("_id");
    if (duplicate) {
      return NextResponse.json({ error: "Another contact already uses this name or mobile number." }, { status: 409 });
    }

    const previousContact = await Contact.findOne({
      _id: id,
      userId: userObjectId,
      deletedAt: null,
    }).select("name");
    if (!previousContact) {
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }
    const contact = await Contact.findOneAndUpdate(
      { _id: id, userId: userObjectId, deletedAt: null },
      { ...parsed.data, normalizedName, normalizedMobile },
      { new: true, runValidators: true },
    ).select("name mobileNumber email notes").lean();
    if (!contact) {
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }
    const updatedTransactions = await Transaction.updateMany(
      {
        userId: userObjectId,
        $or: [
          { contactId: contact._id },
          {
            contactId: null,
            personName: { $regex: `^${escapeRegExp(previousContact.name)}$`, $options: "i" },
          },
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
    if (updatedTransactions.modifiedCount > 0) invalidateDashboardCache(userId);
    return NextResponse.json({
      contact: {
        id: contact._id.toString(),
        name: contact.name,
        mobileNumber: contact.mobileNumber,
        email: contact.email,
        notes: contact.notes,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not update contact." }, { status: 500 });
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
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }
    await connectDatabase();
    const contact = await Contact.findOneAndUpdate(
      { _id: id, userId: new mongoose.Types.ObjectId(userId), deletedAt: null },
      { $set: { deletedAt: new Date() } },
      { new: true },
    ).select("_id");
    if (!contact) {
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not archive contact." }, { status: 500 });
  }
}
