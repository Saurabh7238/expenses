import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { AuditLog } from "@/server/models/audit-log";
import { Budget } from "@/server/models/budget";
import { Category } from "@/server/models/category";
import { Contact } from "@/server/models/contact";
import { RecurringTransaction } from "@/server/models/recurring-transaction";
import { Transaction } from "@/server/models/transaction";
import { connectDatabase } from "@/server/db/mongodb";
import { requireUserId } from "@/server/security/session";
import { backupSchema } from "@/server/backup/schema";
import { invalidateDashboardCache } from "@/server/cache/dashboard";

const maxBackupBytes = 10 * 1024 * 1024;
const bodyLimits = {
  transactions: 5001,
  contacts: 2001,
  categories: 2001,
  budgets: 5001,
  recurringTransactions: 1001,
};

class PayloadTooLargeError extends Error {}

async function readLimitedBody(request: Request) {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBackupBytes) {
    throw new PayloadTooLargeError();
  }
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBackupBytes) {
      await reader.cancel();
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

export async function GET() {
  try {
    const userId = await requireUserId();
    await connectDatabase();
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const [transactions, contacts, categories, budgets, recurringTransactions] = await Promise.all([
      Transaction.find({ userId: userObjectId, deletedAt: null }).sort({ transactionDate: 1 }).limit(bodyLimits.transactions).lean(),
      Contact.find({ userId: userObjectId, deletedAt: null }).sort({ name: 1 }).limit(bodyLimits.contacts).lean(),
      Category.find({ userId: userObjectId, deletedAt: null }).sort({ name: 1 }).limit(bodyLimits.categories).lean(),
      Budget.find({ userId: userObjectId }).sort({ month: 1, categoryName: 1 }).limit(bodyLimits.budgets).lean(),
      RecurringTransaction.find({ userId: userObjectId, deletedAt: null }).sort({ nextRunDate: 1 }).limit(bodyLimits.recurringTransactions).lean(),
    ]);
    if (
      transactions.length > 5000 ||
      contacts.length > 2000 ||
      categories.length > 2000 ||
      budgets.length > 5000 ||
      recurringTransactions.length > 1000
    ) {
      return NextResponse.json({ error: "Account data exceeds this backup format's supported record limits." }, { status: 413 });
    }

    const backup = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      transactions: transactions.map((item) => ({
        sourceId: item._id.toString(),
        contactSourceId: item.contactId?.toString() ?? null,
        personName: item.personName,
        mobileNumber: item.mobileNumber,
        email: item.email,
        amount: item.amount.toString(),
        transactionType: item.transactionType,
        categoryName: item.categoryName,
        paymentMethod: item.paymentMethod,
        status: item.status,
        transactionDate: item.transactionDate.toISOString(),
        transactionTime: item.transactionTime,
        referenceNumber: item.referenceNumber,
        paymentApplication: item.paymentApplication,
        bankName: item.bankName,
        description: item.description,
      })),
      contacts: contacts.map((item) => ({
        sourceId: item._id.toString(),
        name: item.name,
        mobileNumber: item.mobileNumber,
        email: item.email,
        notes: item.notes,
      })),
      categories: categories.map((item) => ({
        sourceId: item._id.toString(),
        name: item.name,
        type: item.type,
        icon: item.icon,
        color: item.color,
      })),
      budgets: budgets.map((item) => ({
        categoryName: item.categoryName,
        month: item.month,
        amount: item.amount.toString(),
      })),
      recurringTransactions: recurringTransactions.map((item) => ({
        sourceId: item._id.toString(),
        personName: item.personName,
        amount: item.amount.toString(),
        transactionType: item.transactionType,
        categoryName: item.categoryName,
        paymentMethod: item.paymentMethod,
        paymentApplication: item.paymentApplication,
        description: item.description,
        frequency: item.frequency,
        nextRunDate: item.nextRunDate.toISOString(),
        scheduleDay: item.scheduleDay,
        isActive: item.isActive,
      })),
    };

    const serialized = JSON.stringify(backup);
    if (Buffer.byteLength(serialized, "utf8") > maxBackupBytes) {
      return NextResponse.json({ error: "Backup exceeds the 10 MB download limit." }, { status: 413 });
    }
    await AuditLog.create({
      userId: userObjectId,
      action: "export",
      entityType: "Backup",
      entityId: userObjectId,
      after: {
        transactionCount: transactions.length,
        contactCount: contacts.length,
        categoryCount: categories.length,
        budgetCount: budgets.length,
        recurringCount: recurringTransactions.length,
      },
    });

    return new NextResponse(serialized, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="ledger-backup-${new Date().toISOString().slice(0, 10)}.json"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not create account backup." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let cacheUserId: string | null = null;
  let dashboardDataMayHaveChanged = false;
  try {
    const userId = await requireUserId();
    cacheUserId = userId;
    if (!isSameOrigin(request)) {
      return NextResponse.json({ error: "Restore requests must come from this Ledger app." }, { status: 403 });
    }

    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return NextResponse.json({ error: "Upload a Ledger JSON backup file." }, { status: 415 });
    }
    let text: string;
    try {
      text = await readLimitedBody(request);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        return NextResponse.json({ error: "Backup file exceeds the 10 MB limit." }, { status: 413 });
      }
      throw error;
    }
    if (Buffer.byteLength(text, "utf8") > maxBackupBytes) {
      return NextResponse.json({ error: "Backup file exceeds the 10 MB limit." }, { status: 413 });
    }
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Backup file is not valid JSON." }, { status: 400 });
    }
    const parsed = backupSchema.safeParse(input);
    if (!parsed.success) {
      return NextResponse.json({ error: "Backup format is invalid or contains unsupported data." }, { status: 400 });
    }

    await connectDatabase();
    dashboardDataMayHaveChanged = true;
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const data = parsed.data;
    const contactIds = new Map<string, mongoose.Types.ObjectId>();

    for (const item of data.categories) {
      const normalizedName = item.name.toLowerCase();
      await Category.findOneAndUpdate(
        { userId: userObjectId, normalizedName },
        {
          $set: {
            name: item.name,
            type: item.type,
            icon: item.icon,
            color: item.color,
            deletedAt: null,
          },
          $setOnInsert: { userId: userObjectId, normalizedName, isSystem: false },
        },
        { upsert: true, runValidators: true },
      );
    }

    let contactsAdded = 0;
    for (const item of data.contacts) {
      const normalizedName = item.name.toLowerCase().replace(/\s+/g, " ").trim();
      const normalizedMobile = item.mobileNumber.replace(/\D/g, "");
      const conditions: Record<string, unknown>[] = [{ normalizedName }];
      if (normalizedMobile) conditions.push({ normalizedMobile });
      const existing = await Contact.findOne({
        userId: userObjectId,
        deletedAt: null,
        $or: conditions,
      }).select("_id");
      if (existing) {
        contactIds.set(item.sourceId, existing._id);
        continue;
      }
      const contact = await Contact.create({
        userId: userObjectId,
        ...item,
        normalizedName,
        normalizedMobile,
        email: item.email,
      });
      contactIds.set(item.sourceId, contact._id);
      contactsAdded += 1;
    }

    for (const item of data.budgets) {
      const normalizedName = item.categoryName.toLowerCase();
      let category = await Category.findOne({ userId: userObjectId, normalizedName, deletedAt: null }).select("_id");
      if (!category) {
        category = await Category.findOneAndUpdate(
          { userId: userObjectId, normalizedName },
          {
            $set: { name: item.categoryName, type: "expense", deletedAt: null },
            $setOnInsert: {
              userId: userObjectId,
              normalizedName,
              icon: "tag",
              color: "#64748b",
              isSystem: false,
            },
          },
          { upsert: true, new: true, runValidators: true },
        ).select("_id");
      }
      if (!category) throw new Error("Could not resolve a budget category.");
      await Budget.findOneAndUpdate(
        { userId: userObjectId, categoryId: category._id, month: item.month },
        {
          userId: userObjectId,
          categoryId: category._id,
          categoryName: item.categoryName,
          month: item.month,
          amount: mongoose.Types.Decimal128.fromString(item.amount),
        },
        { upsert: true, runValidators: true },
      );
    }

    const recurringOperations = data.recurringTransactions.map((item) => ({
      updateOne: {
        filter: { userId: userObjectId, backupSourceId: item.sourceId },
        update: {
          $set: {
            personName: item.personName,
            amount: mongoose.Types.Decimal128.fromString(item.amount),
            transactionType: item.transactionType,
            categoryName: item.categoryName,
            paymentMethod: item.paymentMethod,
            paymentApplication: item.paymentApplication,
            description: item.description,
            frequency: item.frequency,
            nextRunDate: new Date(item.nextRunDate),
            scheduleDay: item.scheduleDay,
            isActive: item.isActive,
            deletedAt: null,
          },
          $setOnInsert: {
            userId: userObjectId,
            backupSourceId: item.sourceId,
          },
        },
        upsert: true,
      },
    }));
    const recurringResult = recurringOperations.length
      ? await RecurringTransaction.bulkWrite(recurringOperations, { ordered: true })
      : null;

    const transactionOperations = data.transactions.map((item) => {
      const contactId = item.contactSourceId ? contactIds.get(item.contactSourceId) ?? null : null;
      return {
        updateOne: {
          filter: { userId: userObjectId, idempotencyKey: `backup:${item.sourceId}` },
          update: {
            ...(contactId ? { $set: { contactId } } : {}),
          $setOnInsert: {
            userId: userObjectId,
            contactId,
            personName: item.personName,
            mobileNumber: item.mobileNumber,
            email: item.email,
            amount: mongoose.Types.Decimal128.fromString(item.amount),
            transactionType: item.transactionType,
            categoryName: item.categoryName,
            paymentMethod: item.paymentMethod,
            status: item.status,
            transactionDate: new Date(item.transactionDate),
            transactionTime: item.transactionTime,
            referenceNumber: item.referenceNumber,
            paymentApplication: item.paymentApplication,
            bankName: item.bankName,
            description: item.description,
            idempotencyKey: `backup:${item.sourceId}`,
            receipts: [],
          },
        },
        upsert: true,
        },
      };
    });
    const transactionResult = transactionOperations.length
      ? await Transaction.bulkWrite(transactionOperations, { ordered: true })
      : null;

    const counts = {
      transactionsAdded: transactionResult?.upsertedCount ?? 0,
      contactsAdded,
      categoriesMerged: data.categories.length,
      budgetsMerged: data.budgets.length,
      recurringMerged: recurringResult?.upsertedCount ?? 0,
    };
    await AuditLog.create({
      userId: userObjectId,
      action: "update",
      entityType: "Backup",
      entityId: userObjectId,
      after: counts,
    });
    invalidateDashboardCache(userId);
    return NextResponse.json({ success: true, counts });
  } catch (error) {
    if (dashboardDataMayHaveChanged && cacheUserId) invalidateDashboardCache(cacheUserId);
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Restore could not finish. It may have applied some changes; retrying the same backup is safe, and existing records are not deleted." }, { status: 500 });
  }
}
