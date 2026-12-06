import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { AuditLog } from "@/server/models/audit-log";
import { Contact } from "@/server/models/contact";
import { Transaction } from "@/server/models/transaction";
import { invalidateDashboardCache } from "@/server/cache/dashboard";
import { requireUserId } from "@/server/security/session";
import { transactionSchema } from "@/server/validation/transaction";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: Request) {
  try {
    const userId = await requireUserId();
    await connectDatabase();

    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 20)));
    const search = url.searchParams.get("search")?.trim();
    const person = url.searchParams.get("person")?.trim();
    const contactId = url.searchParams.get("contactId");
    const status = url.searchParams.get("status");
    const type = url.searchParams.get("type");
    const category = url.searchParams.get("category");
    const bank = url.searchParams.get("bank")?.trim();
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const sort = url.searchParams.get("sort") === "oldest" ? 1 : -1;

    const query: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
    };
    if (contactId) {
      if (!mongoose.Types.ObjectId.isValid(contactId)) {
        return NextResponse.json({ error: "Invalid contact filter." }, { status: 400 });
      }
      const contact = await Contact.findOne({
        _id: new mongoose.Types.ObjectId(contactId),
        userId: new mongoose.Types.ObjectId(userId),
        deletedAt: null,
      }).select("name");
      if (!contact) return NextResponse.json({ error: "Contact not found." }, { status: 404 });
      query.$or = [
        { contactId: new mongoose.Types.ObjectId(contactId) },
        {
          contactId: null,
          personName: { $regex: `^${escapeRegExp(contact.name)}$`, $options: "i" },
        },
      ];
    } else if (person) {
      query.personName = { $regex: `^${escapeRegExp(person)}$`, $options: "i" };
    } else if (search) {
      const escapedSearch = escapeRegExp(search);
      query.$or = [
        { personName: { $regex: escapedSearch, $options: "i" } },
        { referenceNumber: { $regex: escapedSearch, $options: "i" } },
        { categoryName: { $regex: escapedSearch, $options: "i" } },
      ];
    }
    if (status) query.status = status;
    if (type) query.transactionType = type;
    if (category) query.categoryName = { $regex: `^${escapeRegExp(category)}$`, $options: "i" };
    if (bank) {
      if (bank.length > 100) {
        return NextResponse.json({ error: "Bank filter must be 100 characters or fewer." }, { status: 400 });
      }
      query.bankName = { $regex: escapeRegExp(bank), $options: "i" };
    }
    if (from || to) {
      query.transactionDate = {
        ...(from ? { $gte: new Date(`${from}T00:00:00.000Z`) } : {}),
        ...(to ? { $lte: new Date(`${to}T23:59:59.999Z`) } : {}),
      };
    }

    const [transactions, total] = await Promise.all([
      Transaction.find(query)
        .sort({ transactionDate: sort, createdAt: sort })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Transaction.countDocuments(query),
    ]);

    return NextResponse.json({
      transactions,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load transactions" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const parsed = transactionSchema.safeParse(await request.json());
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.join(".") : "transaction",
        message: issue.message,
      }));
      const detailMessage = details.map((issue) => `${issue.field}: ${issue.message}`).join("; ");
      console.warn("Transaction request validation failed", details);
      return NextResponse.json(
        {
          error: `Invalid transaction details: ${detailMessage}`,
          fields: parsed.error.flatten().fieldErrors,
          details,
        },
        { status: 400 },
      );
    }

    await connectDatabase();
    const { confirmDuplicate, receipts: submittedReceipts, contactId, ...transactionData } = parsed.data;
    const normalizedPersonName = transactionData.personName.toLowerCase().replace(/\s+/g, " ").trim();
    const linkedContact = contactId
      ? await Contact.findOne({
        _id: new mongoose.Types.ObjectId(contactId),
        userId: new mongoose.Types.ObjectId(userId),
        deletedAt: null,
      }).select("name mobileNumber email")
      : normalizedPersonName
        ? await Contact.findOne({
          userId: new mongoose.Types.ObjectId(userId),
          normalizedName: normalizedPersonName,
          deletedAt: null,
        }).select("name mobileNumber email")
      : null;
    if (contactId && !linkedContact) {
      return NextResponse.json({ error: "Choose a contact belonging to this account." }, { status: 400 });
    }
    const verifiedReceipts = [];

    if (submittedReceipts.length > 0) {
      const db = mongoose.connection.db;
      if (!db) throw new Error("MongoDB connection is not available");

      const receiptIds = submittedReceipts.map((receipt) => new mongoose.Types.ObjectId(receipt.storageKey));
      const storedFiles = await db.collection("receipts.files").find({
        _id: { $in: receiptIds },
        "metadata.userId": userId,
      }).toArray();
      if (storedFiles.length !== submittedReceipts.length) {
        return NextResponse.json({ error: "Receipt upload not found for this account." }, { status: 400 });
      }

      for (const receipt of submittedReceipts) {
        const stored = storedFiles.find((item) => item._id.toString() === receipt.storageKey);
        const mimeType = stored?.metadata?.mimeType;
        if (
          !stored ||
          stored.length < 1 ||
          stored.length > 4 * 1024 * 1024 ||
          !["image/jpeg", "image/png", "image/webp"].includes(mimeType)
        ) {
          return NextResponse.json({ error: "Stored receipt is invalid or unavailable." }, { status: 400 });
        }
        verifiedReceipts.push({
          provider: "gridfs",
          url: `/api/receipts/${receipt.storageKey}`,
          storageKey: receipt.storageKey,
          mimeType,
          fileSize: stored.length,
        });
      }
    }

    if (parsed.data.idempotencyKey) {
      const existing = await Transaction.findOne({
        userId,
        idempotencyKey: parsed.data.idempotencyKey,
        deletedAt: null,
      }).lean();
      if (existing) {
        return NextResponse.json({ transaction: existing, duplicate: true }, { status: 200 });
      }
    }

    if (!confirmDuplicate) {
      const date = new Date(`${transactionData.transactionDate}T00:00:00.000Z`);
      const nextDay = new Date(date);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      const duplicateConditions: Record<string, unknown>[] = [
        {
          amount: mongoose.Types.Decimal128.fromString(transactionData.amount),
          transactionDate: { $gte: date, $lt: nextDay },
        },
      ];
      if (transactionData.referenceNumber) {
        duplicateConditions.unshift({ referenceNumber: transactionData.referenceNumber });
      }

      const possibleDuplicates = await Transaction.find({
        userId,
        deletedAt: null,
        $or: duplicateConditions,
      })
        .select("personName amount transactionDate referenceNumber")
        .limit(5)
        .lean();

      if (possibleDuplicates.length > 0) {
        return NextResponse.json(
          { error: "Possible duplicate transaction", possibleDuplicates },
          { status: 409 },
        );
      }
    }

    const transaction = await Transaction.create({
      ...transactionData,
      ...(linkedContact ? {
        contactId: linkedContact._id,
        personName: linkedContact.name,
        mobileNumber: linkedContact.mobileNumber,
        email: linkedContact.email,
      } : {}),
      receipts: verifiedReceipts,
      userId,
      amount: parsed.data.amount,
      transactionDate: new Date(`${parsed.data.transactionDate}T00:00:00.000Z`),
      email: parsed.data.email ?? "",
    });
    invalidateDashboardCache(userId);

    await AuditLog.create({
      userId,
      action: "create",
      entityType: "Transaction",
      entityId: transaction._id,
      after: { id: transaction.id, amount: transaction.amount.toString() },
    });

    return NextResponse.json({ transaction }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (error instanceof mongoose.Error.ValidationError) {
      return NextResponse.json({ error: "Invalid transaction details" }, { status: 400 });
    }
    return NextResponse.json({ error: "Could not create transaction" }, { status: 500 });
  }
}
