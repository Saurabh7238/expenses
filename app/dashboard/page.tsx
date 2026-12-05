import { redirect } from "next/navigation";
import { io } from "next/cache";
import mongoose from "mongoose";
import { auth } from "@/auth";
import DashboardShell from "@/components/dashboard-shell";
import { connectDatabase } from "@/server/db/mongodb";
import { Budget } from "@/server/models/budget";
import { RecurringTransaction } from "@/server/models/recurring-transaction";
import { Transaction } from "@/server/models/transaction";

export const instant = false;

export default async function DashboardPage() {
  await io();
  const session = await auth();
  if (!session?.user) redirect("/login");

  await connectDatabase();
  const userObjectId = new mongoose.Types.ObjectId(session.user.id);
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const reminderEnd = new Date(today);
  reminderEnd.setUTCDate(reminderEnd.getUTCDate() + 8);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const currentMonth = monthStart.toISOString().slice(0, 7);
  const [totals, statusCounts, transactionCount, recentTransactions, outgoingRecipients, upcomingRecurring, budgets, monthExpenses, monthIncome] = await Promise.all([
    Transaction.aggregate([
      { $match: { userId: userObjectId, deletedAt: null } },
      {
        $group: {
          _id: "$transactionType",
          amount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
    Transaction.aggregate([
      { $match: { userId: userObjectId, deletedAt: null } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Transaction.countDocuments({ userId: session.user.id, deletedAt: null }),
    Transaction.find({
      userId: userObjectId,
      deletedAt: null,
    })
      .sort({ transactionDate: -1, createdAt: -1 })
      .limit(5)
      .select("personName amount transactionType categoryName description status transactionDate receipts")
      .lean(),
    Transaction.aggregate([
      {
        $match: {
          userId: userObjectId,
          deletedAt: null,
          transactionType: { $in: ["expense", "transfer"] },
          personName: { $type: "string" },
        },
      },
      {
        $project: {
          personName: 1,
          amount: 1,
          recipientKey: { $toLower: { $trim: { input: "$personName" } } },
        },
      },
      { $match: { recipientKey: { $ne: "" } } },
      { $sort: { personName: 1 } },
      {
        $group: {
          _id: "$recipientKey",
          name: { $first: "$personName" },
          totalAmount: { $sum: "$amount" },
          transactionCount: { $sum: 1 },
        },
      },
      { $sort: { totalAmount: -1, name: 1 } },
    ]),
    RecurringTransaction.find({
      userId: userObjectId,
      deletedAt: null,
      isActive: true,
      nextRunDate: { $lt: reminderEnd },
    }).sort({ nextRunDate: 1 }).limit(5).select("personName amount categoryName nextRunDate").lean(),
    Budget.find({ userId: userObjectId, month: currentMonth }).sort({ categoryName: 1 }).lean(),
    Transaction.aggregate([
      {
        $match: {
          userId: userObjectId,
          deletedAt: null,
          status: "success",
          transactionType: "expense",
          transactionDate: { $gte: monthStart, $lt: nextMonthStart },
        },
      },
      {
        $group: {
          _id: { $toLower: { $trim: { input: "$categoryName" } } },
          amount: { $sum: "$amount" },
        },
      },
    ]),
    Transaction.aggregate([
      {
        $match: {
          userId: userObjectId,
          deletedAt: null,
          status: "success",
          transactionType: "income",
          transactionDate: { $gte: monthStart, $lt: nextMonthStart },
        },
      },
      {
        $group: {
          _id: null,
          amount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const values = Object.fromEntries(totals.map((item) => [item._id, item.amount?.toString() ?? "0"]));
  const transferCount = totals.find((item) => item._id === "transfer")?.count ?? 0;
  const income = values.income ?? "0";
  const expense = values.expense ?? "0";
  const status = Object.fromEntries(statusCounts.map((item) => [item._id, item.count]));
  const spentByCategory = new Map(monthExpenses.map((item) => [item._id, Number(item.amount.toString())]));
  const monthlyIncome = monthIncome[0];
  const budgetAlerts = budgets.flatMap((budget) => {
    const amount = Number(budget.amount.toString());
    const spent = spentByCategory.get(budget.categoryName.trim().toLowerCase()) ?? 0;
    const ratio = amount > 0 ? spent / amount : 0;
    return ratio >= 0.8 ? [{
      categoryId: budget.categoryId.toString(),
      categoryName: budget.categoryName,
      amount: amount.toFixed(2),
      spent: spent.toFixed(2),
      percentage: Math.round(ratio * 100),
      level: ratio >= 1 ? "over" as const : "near" as const,
    }] : [];
  });
  const reminders = [
    ...upcomingRecurring.map((item) => ({
      kind: "recurring" as const,
      title: item.personName || item.categoryName,
      detail: `${item.nextRunDate < today ? "Overdue" : "Due"} ${item.nextRunDate.toLocaleDateString("en-GB", { timeZone: "UTC" })} · ₹${Number(item.amount.toString()).toFixed(2)}`,
      href: "/recurring",
      level: item.nextRunDate < today ? "over" : "near",
    })),
    ...budgetAlerts.map((alert) => ({
      kind: "budget" as const,
      title: alert.categoryName,
      detail: `${alert.percentage}% of this month's budget used · ₹${alert.spent} of ₹${alert.amount}`,
      href: "/budgets",
      level: alert.level,
    })).sort((left, right) => (right.level === "over" ? 1 : 0) - (left.level === "over" ? 1 : 0)).slice(0, 5),
  ];

  return (
    <DashboardShell
      name={session.user.name ?? "User"}
      summary={{
        income,
        expense,
        transfer: values.transfer ?? "0",
        transferCount,
        balance: (Number(income) - Number(expense) - Number(values.transfer ?? "0")).toFixed(2),
        monthlyIncome: monthlyIncome?.amount.toString() ?? "0",
        monthlyIncomeCount: monthlyIncome?.count ?? 0,
        budgetMonth: currentMonth,
        budgets: budgets.map((budget) => {
          const amount = Number(budget.amount.toString());
          const spent = spentByCategory.get(budget.categoryName.trim().toLowerCase()) ?? 0;
          return {
            categoryId: budget.categoryId.toString(),
            categoryName: budget.categoryName,
            amount: amount.toFixed(2),
            spent: spent.toFixed(2),
            percentage: amount > 0 ? Math.round((spent / amount) * 100) : 0,
          };
        }),
        budgetAlerts,
        transactionCount,
        status,
        recentTransactions: recentTransactions.map((transaction) => ({
          id: transaction._id.toString(),
          personName: transaction.personName,
          amount: transaction.amount.toString(),
          transactionType: transaction.transactionType,
          categoryName: transaction.categoryName,
          description: transaction.description ?? "",
          status: transaction.status,
          transactionDate: transaction.transactionDate.toISOString(),
          receiptUrl: transaction.receipts?.[0]?.url ?? "",
        })),
        recipients: outgoingRecipients.map((recipient) => ({
          name: recipient.name,
          totalAmount: recipient.totalAmount.toString(),
          transactionCount: recipient.transactionCount,
        })),
        reminders,
      }}
    />
  );
}
