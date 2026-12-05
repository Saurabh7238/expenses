import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { connectDatabase } from "@/server/db/mongodb";
import { Transaction } from "@/server/models/transaction";
import { requireUserId } from "@/server/security/session";
import { getReportDateRange } from "@/server/reports/date-range";

type TransactionType = "income" | "expense" | "transfer";

export async function GET(request: Request) {
  try {
    const userId = await requireUserId();
    const range = getReportDateRange(new URL(request.url).searchParams);
    if (!range) {
      return NextResponse.json({ error: "Select a valid date range of no more than 366 days." }, { status: 400 });
    }

    await connectDatabase();
    const match = {
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: null,
      status: "success",
      transactionDate: { $gte: range.start, $lt: range.endExclusive },
    };
    const [monthlyTotals, dailyTotals, annualTotals, categoryTotals, contactTotals, paymentMethodTotals] = await Promise.all([
      Transaction.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              month: { $dateToString: { format: "%Y-%m", date: "$transactionDate" } },
              type: "$transactionType",
            },
            amount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ]),
      Transaction.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              date: { $dateToString: { format: "%Y-%m-%d", date: "$transactionDate" } },
              type: "$transactionType",
            },
            amount: { $sum: "$amount" },
          },
        },
      ]),
      Transaction.aggregate([
        { $match: match },
        { $group: { _id: "$transactionType", amount: { $sum: "$amount" } } },
      ]),
      Transaction.aggregate([
        { $match: { ...match, transactionType: "expense" } },
        {
          $group: {
            _id: "$categoryName",
            amount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
        { $sort: { amount: -1, _id: 1 } },
      ]),
      Transaction.aggregate([
        { $match: { ...match, transactionType: "expense" } },
        {
          $group: {
            _id: { $trim: { input: { $ifNull: ["$personName", ""] } } },
            amount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
        { $sort: { amount: -1, _id: 1 } },
        { $limit: 10 },
      ]),
      Transaction.aggregate([
        { $match: { ...match, transactionType: "expense" } },
        {
          $group: {
            _id: "$paymentMethod",
            amount: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
        { $sort: { amount: -1, _id: 1 } },
      ]),
    ]);

    const monthStart = new Date(Date.UTC(range.start.getUTCFullYear(), range.start.getUTCMonth(), 1));
    const lastIncludedDay = new Date(range.endExclusive.getTime() - 1);
    const monthCount = (lastIncludedDay.getUTCFullYear() - monthStart.getUTCFullYear()) * 12 +
      lastIncludedDay.getUTCMonth() - monthStart.getUTCMonth() + 1;
    const months = Array.from({ length: monthCount }, (_, index) => {
      const monthDate = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + index, 1));
      const month = monthDate.getUTCMonth() + 1;
      return {
        month: `${monthDate.getUTCFullYear()}-${String(month).padStart(2, "0")}`,
        label: monthDate.toLocaleString("en", { month: "short", year: "2-digit", timeZone: "UTC" }),
        income: "0",
        expense: "0",
        transfer: "0",
        transactionCount: 0,
      };
    });
    for (const item of monthlyTotals) {
      const month = months.find((entry) => entry.month === item._id.month);
      if (!month) continue;
      month.transactionCount += item.count;
      if (item._id.type === "income") {
        month.income = item.amount.toString();
      } else if (item._id.type === "expense") {
        month.expense = item.amount.toString();
      } else if (item._id.type === "transfer") {
        month.transfer = item.amount.toString();
      }
    }

    const dayCount = (range.endExclusive.getTime() - range.start.getTime()) / (24 * 60 * 60 * 1000);
    const days = Array.from({ length: dayCount }, (_, index) => ({
      date: new Date(range.start.getTime() + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      income: "0",
      expense: "0",
      transfer: "0",
    }));
    const dailyByDate = new Map(days.map((day) => [day.date, day]));
    for (const item of dailyTotals) {
      const day = dailyByDate.get(item._id.date);
      if (!day) continue;
      if (item._id.type === "income") {
        day.income = item.amount.toString();
      } else if (item._id.type === "expense") {
        day.expense = item.amount.toString();
      } else if (item._id.type === "transfer") {
        day.transfer = item.amount.toString();
      }
    }

    const totals = Object.fromEntries(
      annualTotals.map((item) => [item._id, item.amount.toString()]),
    ) as Partial<Record<TransactionType, string>>;

    return NextResponse.json({
      year: range.year,
      period: { startDate: range.startDate, endDate: range.endDate },
      totals: {
        income: totals.income ?? "0",
        expense: totals.expense ?? "0",
        transfer: totals.transfer ?? "0",
        net: (Number(totals.income ?? "0") - Number(totals.expense ?? "0") - Number(totals.transfer ?? "0")).toFixed(2),
      },
      months,
      days,
      categories: categoryTotals.map((item) => ({
        name: item._id || "Other",
        amount: item.amount.toString(),
        count: item.count,
      })),
      contacts: contactTotals.map((item) => ({
        name: item._id || "Unspecified",
        amount: item.amount.toString(),
        count: item.count,
      })),
      paymentMethods: paymentMethodTotals.map((item) => ({
        name: item._id,
        amount: item.amount.toString(),
        count: item.count,
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Could not load report data." }, { status: 500 });
  }
}
