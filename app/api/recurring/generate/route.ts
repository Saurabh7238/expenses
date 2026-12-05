import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { RecurringTransaction } from "@/server/models/recurring-transaction";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";

function nextOccurrence(date: Date, frequency: "weekly" | "monthly" | "yearly", scheduleDay: number) {
  if (frequency === "weekly") {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 7));
  }

  const year = date.getUTCFullYear() + (frequency === "yearly" ? 1 : 0);
  const month = date.getUTCMonth() + (frequency === "monthly" ? 1 : 0);
  const normalizedYear = year + Math.floor(month / 12);
  const normalizedMonth = month % 12;
  const dayCount = new Date(Date.UTC(normalizedYear, normalizedMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(normalizedYear, normalizedMonth, Math.min(scheduleDay, dayCount)));
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

export async function POST() {
  let cacheUserId: string | null = null;
  let dashboardDataChanged = false;
  try {
    const userId = await requireUserId();
    cacheUserId = userId;
    await connectDatabase();
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const due = await RecurringTransaction.find({
      userId: userObjectId,
      deletedAt: null,
      isActive: true,
      nextRunDate: { $lte: today },
    }).select("_id");

    let created = 0;
    for (const candidate of due) {
      for (let occurrence = 0; occurrence < 12; occurrence += 1) {
        const template = await RecurringTransaction.findOne({
          _id: candidate._id,
          userId: userObjectId,
          deletedAt: null,
          isActive: true,
        }).lean();
        if (!template || template.nextRunDate > today) break;

        const occurrenceDate = template.nextRunDate;
        const dateKey = occurrenceDate.toISOString().slice(0, 10);
        const idempotencyKey = `recurring:${template._id.toString()}:${dateKey}`;
        const existing = await Transaction.exists({ userId: userObjectId, idempotencyKey });
        if (!existing) {
          try {
            await Transaction.create({
              userId: userObjectId,
              personName: template.personName,
              amount: template.amount,
              transactionType: template.transactionType,
              categoryName: template.categoryName,
              paymentMethod: template.paymentMethod,
              paymentApplication: template.paymentApplication,
              description: template.description,
              status: "pending",
              transactionDate: occurrenceDate,
              idempotencyKey,
            });
            created += 1;
            dashboardDataChanged = true;
          } catch (error) {
            if (!isDuplicateKeyError(error)) throw error;
          }
        }

        const nextRunDate = nextOccurrence(occurrenceDate, template.frequency, template.scheduleDay);
        const advanced = await RecurringTransaction.updateOne(
          {
            _id: template._id,
            userId: userObjectId,
            deletedAt: null,
            isActive: true,
            nextRunDate: occurrenceDate,
          },
          { $set: { nextRunDate } },
        );
        if (advanced.modifiedCount > 0) dashboardDataChanged = true;
        if (advanced.modifiedCount === 0) break;
      }
    }

    if (dashboardDataChanged) invalidateDashboardCache(userId);
    return NextResponse.json({ created, message: `${created} pending transaction${created === 1 ? "" : "s"} created.` });
  } catch (error) {
    if (dashboardDataChanged && cacheUserId) invalidateDashboardCache(cacheUserId);
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not generate due transactions." }, { status: 500 });
  }
}
