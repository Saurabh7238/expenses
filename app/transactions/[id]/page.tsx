"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import AppSidebar from "@/components/app-sidebar";
import { TRANSACTION_CATEGORIES } from "@/lib/transaction-categories";
import NotificationPopup from "@/components/notification-popup";

type TransactionStatus = "success" | "pending" | "failed" | "refunded";
type TransactionType = "income" | "expense" | "transfer";
type PaymentMethod = "upi" | "bank_transfer" | "cash" | "card" | "other";

type Draft = {
  personName: string;
  mobileNumber: string;
  email: string;
  amount: string;
  transactionType: TransactionType;
  categoryName: string;
  paymentMethod: PaymentMethod;
  status: TransactionStatus;
  transactionDate: string;
  transactionTime: string;
  referenceNumber: string;
  paymentApplication: string;
  bankName: string;
  description: string;
};

type TransactionData = Omit<Draft, "amount"> & {
  _id: string;
  amount: string | { $numberDecimal?: string };
  receipts?: { url: string; mimeType: string; fileSize: number }[];
};

const emptyDraft: Draft = {
  personName: "",
  mobileNumber: "",
  email: "",
  amount: "",
  transactionType: "transfer",
  categoryName: "Other",
  paymentMethod: "other",
  status: "success",
  transactionDate: "",
  transactionTime: "",
  referenceNumber: "",
  paymentApplication: "",
  bankName: "",
  description: "",
};

function draftFromTransaction(transaction: TransactionData): Draft {
  const amount = typeof transaction.amount === "string"
    ? transaction.amount
    : transaction.amount.$numberDecimal ?? "0";
  return {
    personName: transaction.personName ?? "",
    mobileNumber: transaction.mobileNumber ?? "",
    email: transaction.email ?? "",
    amount,
    transactionType: transaction.transactionType,
    categoryName: transaction.categoryName ?? "Other",
    paymentMethod: transaction.paymentMethod,
    status: transaction.status,
    transactionDate: new Date(transaction.transactionDate).toISOString().slice(0, 10),
    transactionTime: transaction.transactionTime ?? "",
    referenceNumber: transaction.referenceNumber ?? "",
    paymentApplication: transaction.paymentApplication ?? "",
    bankName: transaction.bankName ?? "",
    description: transaction.description ?? "",
  };
}

function TransactionDetailContent() {
  const { id } = useParams<{ id: string }>();
  const [transaction, setTransaction] = useState<TransactionData | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void fetch(`/api/transactions/${encodeURIComponent(id)}`)
        .then(async (response) => {
          const body = await response.json().catch(() => null);
          if (!response.ok) throw new Error(body?.error ?? "Could not load this transaction.");
          if (!active) return;
          setTransaction(body.transaction);
          setDraft(draftFromTransaction(body.transaction));
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : "Could not load this transaction.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id]);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/transactions/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not update this transaction.");
      const updated = body.transaction as TransactionData;
      setTransaction(updated);
      setDraft(draftFromTransaction(updated));
      setNotice("Transaction updated. Its saved receipt remains attached.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update this transaction.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace transaction-workspace">
        <header className="workspace-header">
          <div><p className="eyebrow">Transaction record</p><h1>{transaction?.personName || "Transaction details"}</h1></div>
          <Link href="/transactions" className="secondary-action">Back to transactions</Link>
        </header>

        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {loading ? (
          <p className="muted" role="status">Loading transaction...</p>
        ) : !transaction ? (
          <div className="empty-workspace"><h2>Transaction not found</h2><p>It may have been deleted or may not belong to this account.</p></div>
        ) : (
          <>
            <section className="transaction-receipts">
              <div><strong>Attached receipt</strong><p>The original receipt stays linked when you edit this transaction.</p></div>
              {transaction.receipts?.length ? transaction.receipts.map((receipt) => (
                <a key={receipt.url} href={receipt.url} target="_blank" rel="noreferrer">Open receipt</a>
              )) : <span className="muted">No receipt attached</span>}
            </section>

            <form className="transaction-form" onSubmit={save}>
              <fieldset>
                <legend>Edit transaction details</legend>
                <label>Person / business<input value={draft.personName} onChange={(event) => update("personName", event.target.value)} maxLength={200} /></label>
                <label>Amount<input value={draft.amount} onChange={(event) => update("amount", event.target.value)} inputMode="decimal" pattern="\d+(?:\.\d{1,2})?" required /></label>
                <label>Type
                  <select value={draft.transactionType} onChange={(event) => update("transactionType", event.target.value as TransactionType)}>
                    <option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option>
                  </select>
                </label>
                <label>Category
                  <select value={draft.categoryName} onChange={(event) => update("categoryName", event.target.value)} required>
                    {!TRANSACTION_CATEGORIES.some((category) => category === draft.categoryName) && (
                      <option value={draft.categoryName}>{draft.categoryName}</option>
                    )}
                    {TRANSACTION_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label>Payment method
                  <select value={draft.paymentMethod} onChange={(event) => update("paymentMethod", event.target.value as PaymentMethod)}>
                    <option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option>
                  </select>
                </label>
                <label>Status
                  <select value={draft.status} onChange={(event) => update("status", event.target.value as TransactionStatus)}>
                    <option value="success">Success</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="refunded">Refunded</option>
                  </select>
                </label>
                <label>Date<input value={draft.transactionDate} onChange={(event) => update("transactionDate", event.target.value)} type="date" required /></label>
                <label>Time<input value={draft.transactionTime} onChange={(event) => update("transactionTime", event.target.value)} type="time" /></label>
                <label>Mobile number<input value={draft.mobileNumber} onChange={(event) => update("mobileNumber", event.target.value)} maxLength={30} /></label>
                <label>Email<input value={draft.email} onChange={(event) => update("email", event.target.value)} type="email" /></label>
                <label>UTR / reference<input value={draft.referenceNumber} onChange={(event) => update("referenceNumber", event.target.value)} maxLength={200} /></label>
                <label>Payment application<input value={draft.paymentApplication} onChange={(event) => update("paymentApplication", event.target.value)} maxLength={100} /></label>
                <label>Bank<input value={draft.bankName} onChange={(event) => update("bankName", event.target.value)} maxLength={100} /></label>
                <label className="full-field">Description
                  <textarea
                    value={draft.description}
                    onChange={(event) => update("description", event.target.value)}
                    maxLength={2000}
                    rows={3}
                    placeholder="Add a note about this transaction"
                  />
                </label>
              </fieldset>
              <button type="submit" className="header-action" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}

export default function TransactionDetailPage() {
  return (
    <Suspense fallback={<p className="muted">Loading transaction...</p>}>
      <TransactionDetailContent />
    </Suspense>
  );
}
