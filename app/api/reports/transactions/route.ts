import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { Transaction } from "@/server/models/transaction";
import { getReportDateRange } from "@/server/reports/date-range";
import { requireUserId } from "@/server/security/session";

export async function GET(request: Request) {
  try {
    const userId = await requireUserId();
    const params = new URL(request.url).searchParams;
    const range = getReportDateRange(params);
    if (
      !range ||
      range.startDate.slice(0, 7) !== range.endDate.slice(0, 7) ||
      range.endExclusive.getTime() - range.start.getTime() > 31 * 24 * 60 * 60 * 1000
    ) {
      return NextResponse.json({ error: "Select a valid monthly date range." }, { status: 400 });
    }

    await connectDatabase();
    const transactions = await Transaction.find({
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
      transactionDate: { $gte: range.start, $lt: range.endExclusive },
    })
      .sort({ transactionDate: -1, createdAt: -1 })
      .select("personName mobileNumber email amount transactionType categoryName status paymentMethod transactionDate transactionTime referenceNumber paymentApplication bankName description receipts")
      .lean();

    return NextResponse.json({
      transactions: transactions.map((transaction) => ({
        id: transaction._id.toString(),
        date: transaction.transactionDate.toISOString().slice(0, 10),
        time: transaction.transactionTime ?? "",
        name: transaction.personName ?? "",
        mobileNumber: transaction.mobileNumber ?? "",
        email: transaction.email ?? "",
        amount: transaction.amount.toString(),
        type: transaction.transactionType,
        category: transaction.categoryName || "Other",
        status: transaction.status ?? "pending",
        paymentMethod: transaction.paymentMethod ?? "other",
        referenceNumber: transaction.referenceNumber ?? "",
        paymentApplication: transaction.paymentApplication ?? "",
        bankName: transaction.bankName ?? "",
        description: transaction.description ?? "",
        receipts: transaction.receipts?.map((receipt: { url: string }) => receipt.url) ?? [],
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load monthly transaction details." }, { status: 500 });
  }
}
