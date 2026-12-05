import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { Transaction } from "@/server/models/transaction";
import { requireUserId } from "@/server/security/session";
import { getReportDateRange } from "@/server/reports/date-range";

export async function GET(request: Request) {
  try {
    const userId = await requireUserId();
    await connectDatabase();
    const searchParams = new URL(request.url).searchParams;
    const hasDateFilter = searchParams.has("year") || searchParams.has("startDate") || searchParams.has("endDate");
    const range = hasDateFilter ? getReportDateRange(searchParams) : null;
    if (hasDateFilter && !range) {
      return NextResponse.json({ error: "Select a valid date range of no more than 366 days." }, { status: 400 });
    }
    const query: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
    };
    if (range) query.transactionDate = { $gte: range.start, $lt: range.endExclusive };
    const transactions = await Transaction.find({
      ...query,
    }).sort({ transactionDate: -1 }).lean();

    const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Date", "Time", "Name", "Mobile", "Email", "Direction", "Type", "Amount", "Category", "Status", "Method", "Application", "Bank", "Reference", "Description", "Receipt URLs"].join(","),
      ...transactions.map((transaction) => [
        transaction.transactionDate.toISOString().slice(0, 10),
        transaction.transactionTime,
        transaction.personName,
        transaction.mobileNumber,
        transaction.email,
        transaction.transactionType === "income" ? "Received" : transaction.transactionType === "expense" ? "Sent" : "Transfer",
        transaction.transactionType,
        String(transaction.amount),
        transaction.categoryName,
        transaction.status,
        transaction.paymentMethod,
        transaction.paymentApplication,
        transaction.bankName,
        transaction.referenceNumber,
        transaction.description,
        (transaction.receipts ?? []).map((receipt: { url: string }) => receipt.url).join(" "),
      ].map(escape).join(",")),
    ];

    return new NextResponse(rows.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename=transactions${range ? `-${range.startDate}-to-${range.endDate}` : ""}.csv`,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not export report" }, { status: 500 });
  }
}
