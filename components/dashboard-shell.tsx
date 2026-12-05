"use client";

import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Camera, ReceiptText } from "lucide-react";
import AppSidebar from "@/components/app-sidebar";
import BudgetNotificationControl from "@/components/budget-notification-control";

export default function DashboardShell({
  name,
  summary,
}: {
  name: string;
  summary: {
    income: string;
    expense: string;
    transfer: string;
    transferCount: number;
    balance: string;
    monthlyIncome: string;
    monthlyIncomeCount: number;
    budgetMonth: string;
    budgets: {
      categoryId: string;
      categoryName: string;
      amount: string;
      spent: string;
      percentage: number;
    }[];
    budgetAlerts: {
      categoryId: string;
      categoryName: string;
      amount: string;
      spent: string;
      percentage: number;
      level: "near" | "over";
    }[];
    transactionCount: number;
    status: Record<string, number>;
    recentTransactions: {
      id: string;
      personName: string;
      amount: string;
      transactionType: "income" | "expense" | "transfer";
      categoryName: string;
      description: string;
      status: "success" | "pending" | "failed" | "refunded";
      transactionDate: string;
      receiptUrl: string;
    }[];
    recipients: {
      name: string;
      totalAmount: string;
      transactionCount: number;
    }[];
    reminders: {
      kind: "recurring" | "budget";
      title: string;
      detail: string;
      href: string;
      level: string;
    }[];
  };
}) {
  const formatCurrency = (amount: string) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
    }).format(Number(amount));

  return (
    <main className="app-shell">
      <AppSidebar />

      <section className="workspace">
        <header className="workspace-header dashboard-header">
          <div>
            <p className="eyebrow">My money</p>
            <h1>Hi, {name}</h1>
          </div>
        </header>

        <section className="dashboard-balance-card" aria-label="Account overview">
          <div className="dashboard-balance-total">
            <p>Net balance</p>
            <strong>{formatCurrency(summary.balance)}</strong>
            <small>From successful transactions</small>
          </div>
          <div className="dashboard-balance-breakdown">
            <div><span><ArrowDownLeft size={16} /> Income</span><strong>{formatCurrency(summary.income)}</strong></div>
            <div><span><ArrowUpRight size={16} /> Expenses</span><strong>{formatCurrency(summary.expense)}</strong></div>
            <div><span><ReceiptText size={16} /> Transfers</span><strong>{formatCurrency(summary.transfer)}</strong></div>
          </div>
        </section>

        <nav className="dashboard-quick-actions" aria-label="Quick actions">
          <Link href="/transactions/add" className="dashboard-quick-action">
            <span className="dashboard-quick-icon add"><ReceiptText size={21} /></span>
            <span>Add transfer</span>
          </Link>
          <Link href="/transactions/add?type=income" className="dashboard-quick-action">
            <span className="dashboard-quick-icon income"><ArrowDownLeft size={21} /></span>
            <span>Add income</span>
          </Link>
          <Link href="/scan" className="dashboard-quick-action">
            <span className="dashboard-quick-icon scan"><Camera size={21} /></span>
            <span>Scan receipt</span>
          </Link>
          <Link href="/transactions" className="dashboard-quick-action">
            <span className="dashboard-quick-icon history"><ReceiptText size={21} /></span>
            <span>History</span>
          </Link>
        </nav>

        <section className="dashboard-planning-grid">
          <article className="dashboard-income-panel">
            <div>
              <p className="eyebrow">This month</p>
              <h2>Income received</h2>
              <strong>{formatCurrency(summary.monthlyIncome)}</strong>
              <p>{summary.monthlyIncomeCount} successful {summary.monthlyIncomeCount === 1 ? "income transaction" : "income transactions"}</p>
            </div>
            <Link href="/transactions/add?type=income" className="secondary-action">Record income</Link>
          </article>

          <section className="dashboard-budget-panel">
            <header>
              <div><p className="eyebrow">Monthly plan</p><h2>Budget progress</h2></div>
              <Link href="/budgets">Manage budgets</Link>
            </header>
            {summary.budgets.length ? (
              <div className="dashboard-budget-list">
                {summary.budgets.map((budget) => (
                  <article key={budget.categoryName} className={budget.percentage >= 100 ? "over" : ""}>
                    <div className="dashboard-budget-label">
                      <strong>{budget.categoryName}</strong>
                      <span>{formatCurrency(budget.spent)} of {formatCurrency(budget.amount)}</span>
                    </div>
                    <div
                      className="dashboard-budget-track"
                      role="progressbar"
                      aria-label={`${budget.categoryName} budget used`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.min(budget.percentage, 100)}
                    >
                      <span style={{ width: `${Math.min(budget.percentage, 100)}%` }} />
                    </div>
                    <small>{budget.percentage}% used</small>
                  </article>
                ))}
              </div>
            ) : (
              <div className="dashboard-budget-empty">
                <p>No budgets set for this month yet.</p>
                <Link href="/budgets" className="secondary-action">Create a budget</Link>
              </div>
            )}
          </section>
        </section>

        <section className="dashboard-reminders">
          <header>
            <div>
              <p className="eyebrow">Stay on top of it</p>
              <h2>Reminders</h2>
            </div>
            <div className="dashboard-reminder-links">
              <Link href="/recurring">Recurring</Link>
              <Link href="/budgets">Budgets</Link>
              <BudgetNotificationControl month={summary.budgetMonth} alerts={summary.budgetAlerts} />
            </div>
          </header>
          {summary.reminders.length ? (
            <div className="dashboard-reminder-list">
              {summary.reminders.map((reminder, index) => (
                <Link className={`dashboard-reminder ${reminder.level}`} href={reminder.href} key={`${reminder.kind}-${reminder.title}-${index}`}>
                  <span className="dashboard-reminder-icon">{reminder.kind === "budget" ? "Budget" : "Due"}</span>
                  <span className="dashboard-reminder-copy"><strong>{reminder.title}</strong><small>{reminder.detail}</small></span>
                  <span className="dashboard-reminder-arrow" aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="dashboard-reminders-empty">Nothing due in the next 7 days, and your budgets are below the 80% warning mark.</p>
          )}
        </section>

        <section className="dashboard-activity">
          <header>
            <div>
              <p className="eyebrow">Latest activity</p>
              <h2>Recent transactions</h2>
              <p className="dashboard-status">
                {summary.transactionCount} transactions recorded · {summary.status.success ?? 0} successful · {summary.status.pending ?? 0} pending · {summary.status.failed ?? 0} failed
              </p>
            </div>
            <Link href="/transactions">View all</Link>
          </header>
          {summary.recentTransactions.length > 0 ? (
            <div className="transaction-table">
              {summary.recentTransactions.map((transaction) => (
                <article key={transaction.id}>
                  <div>
                    <strong>{transaction.personName || transaction.description || "Transaction"}</strong>
                    <p>{new Date(transaction.transactionDate).toLocaleDateString("en-GB", { timeZone: "UTC" })} · {transaction.transactionType}</p>
                    {transaction.description && transaction.personName && <span className="transaction-description-highlight">{transaction.description}</span>}
                  </div>
                  <div className="transaction-amount">
                    <strong className={transaction.transactionType === "income" ? "transaction-positive" : "transaction-negative"}>
                      {transaction.transactionType === "income" ? "+" : "-"}{formatCurrency(transaction.amount)}
                    </strong>
                    <p>{transaction.transactionType}</p>
                  </div>
                  <span className={`status ${transaction.status}`}>{transaction.status}</span>
                  {transaction.receiptUrl && (
                    <a href={transaction.receiptUrl} target="_blank" rel="noreferrer">Receipt</a>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-workspace">
              <ReceiptText size={28} />
              <h2>Your transactions will appear here</h2>
              <p>Add a transaction manually or scan a receipt to begin.</p>
              <div className="dashboard-actions">
                <Link href="/transactions/add">Add transaction</Link>
                <Link href="/scan">Scan receipt</Link>
              </div>
            </div>
          )}
        </section>

        <section className="dashboard-recipients">
          <header>
            <div>
              <p className="eyebrow">People</p>
              <h2>Outgoing totals by recipient</h2>
              <p className="dashboard-status">Expenses and transfers grouped by recipient.</p>
            </div>
            <span className="muted">{summary.recipients.length} recipients</span>
          </header>
          {summary.recipients.length > 0 ? (
            <div className="recipient-grid">
              {summary.recipients.map((recipient) => (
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
      </section>
    </main>
  );
}
