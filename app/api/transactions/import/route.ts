import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";
import { transactionImportRowSchema } from "@/server/validation/transaction";

const rowsSchema = z.array(z.object({
  rowNumber: z.number().int().min(2).max(1001),
  transaction: transactionImportRowSchema,
}).strict()).min(1).max(1000).refine(
  (rows) => new Set(rows.map((row) => row.rowNumber)).size === rows.length,
  "CSV row numbers must be unique.",
);

const previewSchema = z.object({
  phase: z.literal("preview"),
  rows: rowsSchema,
}).strict();

const commitSchema = z.object({
  phase: z.literal("commit"),
  batchId: z.string().regex(/^[a-f\d]{24}$/i),
  rows: rowsSchema,
  confirmDuplicates: z.boolean().default(false),
}).strict();

function rowKeys(row: z.infer<typeof transactionImportRowSchema>) {
  const date = row.transactionDate;
  const amount = mongoose.Types.Decimal128.fromString(row.amount).toString();
  return [
    `amount-date:${date}:${amount}`,
    ...(row.referenceNumber ? [`reference:${row.referenceNumber.trim().toLowerCase()}`] : []),
  ];
}

async function findDuplicateRows(
  userId: mongoose.Types.ObjectId,
  rows: z.infer<typeof rowsSchema>,
  batchId?: string,
) {
  const conditions: Record<string, unknown>[] = [];
  for (const { transaction } of rows) {
    const start = new Date(`${transaction.transactionDate}T00:00:00.000Z`);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    conditions.push({
      amount: mongoose.Types.Decimal128.fromString(transaction.amount),
      transactionDate: { $gte: start, $lt: end },
    });
    if (transaction.referenceNumber) conditions.push({ referenceNumber: transaction.referenceNumber });
  }

  const existing = await Transaction.find({
    userId,
    deletedAt: null,
    $or: conditions,
  }).select("amount transactionDate referenceNumber idempotencyKey").limit(5000).lean();
  const existingKeys = new Set<string>();
  for (const transaction of existing) {
    if (batchId && transaction.idempotencyKey?.startsWith(`import:${batchId}:`)) continue;
    const date = transaction.transactionDate.toISOString().slice(0, 10);
    const amount = transaction.amount.toString();
    existingKeys.add(`amount-date:${date}:${amount}`);
    if (transaction.referenceNumber) {
      existingKeys.add(`reference:${transaction.referenceNumber.trim().toLowerCase()}`);
    }
  }

  const seen = new Set<string>();
  const duplicateRows: number[] = [];
  for (const { rowNumber, transaction } of rows) {
    const keys = rowKeys(transaction);
    if (keys.some((key) => existingKeys.has(key) || seen.has(key))) duplicateRows.push(rowNumber);
    for (const key of keys) seen.add(key);
  }
  return duplicateRows;
}

function validDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  const [year, month, day] = value.split("-").map(Number);
  return Number.isFinite(date.getTime()) &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const input = await request.json().catch(() => null);
    if (input?.phase === "preview") {
      const parsed = previewSchema.safeParse(input);
      if (!parsed.success || parsed.data.rows.some(({ transaction }) => !validDate(transaction.transactionDate))) {
        return NextResponse.json({ error: "CSV contains invalid transaction details or dates." }, { status: 400 });
      }
      await connectDatabase();
      const duplicateRows = await findDuplicateRows(new mongoose.Types.ObjectId(userId), parsed.data.rows);
      return NextResponse.json({ duplicateRows });
    }

    const parsed = commitSchema.safeParse(input);
    if (!parsed.success || parsed.data.rows.some(({ transaction }) => !validDate(transaction.transactionDate))) {
      return NextResponse.json({ error: "CSV contains invalid transaction details or dates." }, { status: 400 });
    }

    await connectDatabase();
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const duplicateRows = await findDuplicateRows(userObjectId, parsed.data.rows, parsed.data.batchId);
    if (duplicateRows.length > 0 && !parsed.data.confirmDuplicates) {
      return NextResponse.json(
        { error: "Some rows may duplicate existing transactions.", duplicateRows },
        { status: 409 },
      );
    }

    const operations = parsed.data.rows.map(({ rowNumber, transaction }) => ({
      updateOne: {
        filter: {
          userId: userObjectId,
          idempotencyKey: `import:${parsed.data.batchId}:${rowNumber}`,
        },
        update: {
          $setOnInsert: {
            ...transaction,
            userId: userObjectId,
            amount: mongoose.Types.Decimal128.fromString(transaction.amount),
            transactionDate: new Date(`${transaction.transactionDate}T00:00:00.000Z`),
            importBatchId: parsed.data.batchId,
            idempotencyKey: `import:${parsed.data.batchId}:${rowNumber}`,
            receipts: [],
          },
        },
        upsert: true,
      },
    }));
    const result = await Transaction.bulkWrite(operations, { ordered: true });
    if (result.upsertedCount > 0) invalidateDashboardCache(userId);
    await AuditLog.create({
      userId: userObjectId,
      action: "create",
      entityType: "TransactionImport",
      entityId: new mongoose.Types.ObjectId(parsed.data.batchId),
      after: { importedCount: result.upsertedCount, batchId: parsed.data.batchId },
    });
    return NextResponse.json({
      success: true,
      batchId: parsed.data.batchId,
      importedCount: result.upsertedCount,
      duplicateRows,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not import transactions." }, { status: 500 });
  }
}
