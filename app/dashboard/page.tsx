import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io, cacheLife, cacheTag } from "next/cache";
import mongoose from "mongoose";
import Link from "next/link";
import { auth } from "@/auth";
import DashboardShell from "@/components/dashboard-shell";
import { dashboardCacheTag } from "@/server/cache/dashboard";
import { connectDatabase } from "@/server/db/mongodb";
import { Budget } from "@/server/models/budget";
import { RecurringTransaction } from "@/server/models/recurring-transaction";
import { Transaction } from "@/server/models/transaction";

export const instant = true;

async function getDashboardSummary(userId: string, todayKey: string, currentMonth: string) {
  "use cache";
  cacheLife("max");
  cacheTag(dashboardCacheTag(userId));

  await connectDatabase();
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const today = new Date(`${todayKey}T00:00:00.000Z`);
  const reminderEnd = new Date(today);
  reminderEnd.setUTCDate(reminderEnd.getUTCDate() + 8);
  const monthStart = new Date(`${currentMonth}-01T00:00:00.000Z`);
  const nextMonthStart = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1));
  const [transactionSummaryRows, recentTransactions, upcomingRecurring, budgets, monthActivity] = await Promise.all([
    Transaction.aggregate([
      { $match: { userId: userObjectId, deletedAt: null } },
      {
        $group: {
          _id: null,
          transactionCount: { $sum: 1 },
          income: { $sum: { $cond: [{ $eq: ["$transactionType", "income"] }, "$amount", 0] } },
          expense: { $sum: { $cond: [{ $eq: ["$transactionType", "expense"] }, "$amount", 0] } },
          transfer: { $sum: { $cond: [{ $eq: ["$transactionType", "transfer"] }, "$amount", 0] } },
          transferCount: { $sum: { $cond: [{ $eq: ["$transactionType", "transfer"] }, 1, 0] } },
          successCount: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } },
          pendingCount: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
          failedCount: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
          refundedCount: { $sum: { $cond: [{ $eq: ["$status", "refunded"] }, 1, 0] } },
        },
      },
    ]),
    Transaction.find({ userId: userObjectId, deletedAt: null })
      .sort({ transactionDate: -1, createdAt: -1 })
      .limit(5)
      .select("personName amount transactionType categoryName description status transactionDate receipts")
      .lean(),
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
          transactionType: { $in: ["expense", "income"] },
          transactionDate: { $gte: monthStart, $lt: nextMonthStart },
        },
      },
      {
        $group: {
          _id: {
            type: "$transactionType",
            category: {
              $cond: [
                { $eq: ["$transactionType", "expense"] },
                { $toLower: { $trim: { input: "$categoryName" } } },
                null,
              ],
            },
          },
          amount: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const transactionSummary = transactionSummaryRows[0];
  const income = transactionSummary?.income?.toString() ?? "0";
  const expense = transactionSummary?.expense?.toString() ?? "0";
  const transfer = transactionSummary?.transfer?.toString() ?? "0";
  const transferCount = transactionSummary?.transferCount ?? 0;
  const transactionCount = transactionSummary?.transactionCount ?? 0;
  const status = {
    success: transactionSummary?.successCount ?? 0,
    pending: transactionSummary?.pendingCount ?? 0,
    failed: transactionSummary?.failedCount ?? 0,
    refunded: transactionSummary?.refundedCount ?? 0,
  };
  const spentByCategory = new Map(
    monthActivity
      .filter((item) => item._id.type === "expense")
      .map((item) => [item._id.category, Number(item.amount.toString())]),
  );
  const monthlyIncome = monthActivity.find((item) => item._id.type === "income");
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

  return {
    income,
    expense,
    transfer,
    transferCount,
    balance: (Number(income) - Number(expense) - Number(transfer)).toFixed(2),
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
    reminders,
  };
}

async function getDashboardRecipients(userId: string) {
  "use cache";
  cacheLife("max");
  cacheTag(dashboardCacheTag(userId));

  await connectDatabase();
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const outgoingRecipients = await Transaction.aggregate([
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
  ]);
  return outgoingRecipients.map((recipient) => ({
    name: recipient.name,
    totalAmount: recipient.totalAmount.toString(),
    transactionCount: recipient.transactionCount,
  }));
}

async function DashboardRecipients({ userId }: { userId: string }) {
  const recipients = await getDashboardRecipients(userId);
  const formatCurrency = (amount: string) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
    }).format(Number(amount));

  return (
    <section className="dashboard-recipients">
      <header>
        <div>
          <p className="eyebrow">People</p>
          <h2>Outgoing totals by recipient</h2>
          <p className="dashboard-status">Expenses and transfers grouped by recipient.</p>
        </div>
        <span className="muted">{recipients.length} recipients</span>
      </header>
      {recipients.length > 0 ? (
        <div className="recipient-grid">
          {recipients.map((recipient) => (
            <Link
              key={recipient.name.toLocaleLowerCase()}
              className="recipient-card"
              href={`/transactions?person=${encodeURIComponent(recipient.name)}`}
              aria-label={`View all transactions for ${recipient.name}`}
            >
              <span className="recipient-avatar" aria-hidden="true">{recipient.name.slice(0, 1).toUpperCase()}</span>
              <span className="recipient-details">
                <strong>{recipient.name}</strong>
                <small>{recipient.transactionCount} {recipient.transactionCount === 1 ? "transaction" : "transactions"}</small>
              </span>
              <strong className="recipient-total">{formatCurrency(recipient.totalAmount)}</strong>
              <span className="recipient-action">View transactions</span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty-workspace recipient-empty">
          <h2>No outgoing recipients yet</h2>
          <p>Transactions with a person or business name will be summarized here.</p>
        </div>
      )}
    </section>
  );
}

function DashboardRecipientsLoading() {
  return (
    <section className="dashboard-recipients" aria-busy="true">
      <header>
        <div><p className="eyebrow">People</p><h2>Outgoing totals by recipient</h2></div>
      </header>
      <p className="muted" role="status">Loading recipient totals...</p>
    </section>
  );
}

export default async function DashboardPage() {
  await io();
  const session = await auth();
  if (!session?.user) redirect("/login");

  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const currentMonth = today.toISOString().slice(0, 7);
  const summary = await getDashboardSummary(session.user.id, today.toISOString().slice(0, 10), currentMonth);

  return (
    <DashboardShell name={session.user.name ?? "User"} summary={summary}>
      <Suspense fallback={<DashboardRecipientsLoading />}>
        <DashboardRecipients userId={session.user.id} />
      </Suspense>
    </DashboardShell>
  );
}
