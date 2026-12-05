import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { Contact } from "@/server/models/contact";
import { Transaction } from "@/server/models/transaction";
import { requireUserId } from "@/server/security/session";

type RecipientSuggestion = {
  contactId: string;
  name: string;
  mobileNumber: string;
  email: string;
  categoryName: string;
  transactionType: "income" | "expense" | "transfer";
  paymentMethod: "upi" | "bank_transfer" | "cash" | "card" | "other";
  paymentApplication: string;
  bankName: string;
};

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeName(value: string) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export async function GET(request: Request) {
  try {
    const userId = new mongoose.Types.ObjectId(await requireUserId());
    await connectDatabase();

    const search = new URL(request.url).searchParams.get("search")?.trim() ?? "";
    const nameFilter = search
      ? { $regex: escapeRegExp(search), $options: "i" }
      : { $type: "string" };
    const [contacts, transactions] = await Promise.all([
      Contact.find({
        userId,
        deletedAt: null,
        normalizedName: nameFilter,
      }).sort({ updatedAt: -1 }).limit(100).select("name mobileNumber email").lean(),
      Transaction.find({
        userId,
        deletedAt: null,
        personName: { ...nameFilter, $ne: "" },
      }).sort({ createdAt: -1 }).limit(200)
        .select("contactId personName mobileNumber email categoryName transactionType paymentMethod paymentApplication bankName")
        .lean(),
    ]);

    const suggestions = new Map<string, RecipientSuggestion>();
    for (const transaction of transactions) {
      const name = transaction.personName.trim();
      const key = normalizeName(name);
      if (!key || suggestions.has(key)) continue;
      suggestions.set(key, {
        contactId: transaction.contactId?.toString() ?? "",
        name,
        mobileNumber: transaction.mobileNumber ?? "",
        email: transaction.email ?? "",
        categoryName: transaction.categoryName || "Other",
        transactionType: transaction.transactionType,
        paymentMethod: transaction.paymentMethod,
        paymentApplication: transaction.paymentApplication ?? "",
        bankName: transaction.bankName ?? "",
      });
    }

    for (const contact of contacts) {
      const key = normalizeName(contact.name);
      const previous = suggestions.get(key);
      suggestions.set(key, {
        contactId: contact._id.toString(),
        name: contact.name,
        mobileNumber: contact.mobileNumber || previous?.mobileNumber || "",
        email: contact.email || previous?.email || "",
        categoryName: previous?.categoryName ?? "Other",
        transactionType: previous?.transactionType ?? "expense",
        paymentMethod: previous?.paymentMethod ?? "other",
        paymentApplication: previous?.paymentApplication ?? "",
        bankName: previous?.bankName ?? "",
      });
    }

    return NextResponse.json(
      { suggestions: [...suggestions.values()].slice(0, 100) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load recipient suggestions." }, { status: 500 });
  }
}
