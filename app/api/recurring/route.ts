import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { RecurringTransaction } from "@/server/models/recurring-transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

const recurringSchema = z.object({
  personName: z.string().trim().max(200).default(""),
  amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0),
  transactionType: z.enum(["income", "expense", "transfer"]),
  categoryName: z.string().trim().min(1).max(100).default("Other"),
  paymentMethod: z.enum(["upi", "bank_transfer", "cash", "card", "other"]),
  paymentApplication: z.string().trim().max(100).default(""),
  description: z.string().trim().max(2000).default(""),
  frequency: z.enum(["weekly", "monthly", "yearly"]),
  nextRunDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function GET() {
  try {
    const userId = await requireUserId();
    await connectDatabase();
    const templates = await RecurringTransaction.find({
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
    }).sort({ isActive: -1, nextRunDate: 1 }).lean();
    return NextResponse.json({
      templates: templates.map((template) => ({
        id: template._id.toString(),
        personName: template.personName,
        amount: template.amount.toString(),
        transactionType: template.transactionType,
        categoryName: template.categoryName,
        paymentMethod: template.paymentMethod,
        paymentApplication: template.paymentApplication,
        description: template.description,
        frequency: template.frequency,
        nextRunDate: template.nextRunDate.toISOString().slice(0, 10),
        isActive: template.isActive,
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load recurring transactions." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const parsed = recurringSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter valid recurring transaction details." }, { status: 400 });
    }
    const date = new Date(`${parsed.data.nextRunDate}T00:00:00.000Z`);
    const [year, month, day] = parsed.data.nextRunDate.split("-").map(Number);
    if (
      Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return NextResponse.json({ error: "Choose a valid next transaction date." }, { status: 400 });
    }

    await connectDatabase();
    const template = await RecurringTransaction.create({
      ...parsed.data,
      userId: new mongoose.Types.ObjectId(userId),
      amount: mongoose.Types.Decimal128.fromString(parsed.data.amount),
      nextRunDate: date,
      scheduleDay: day,
    });
    invalidateDashboardCache(userId);
    return NextResponse.json({ id: template._id.toString() }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not create recurring transaction." }, { status: 500 });
  }
}
