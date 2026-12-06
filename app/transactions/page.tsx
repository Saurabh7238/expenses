"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import AppSidebar from "@/components/app-sidebar";
import { TRANSACTION_CATEGORIES } from "@/lib/transaction-categories";
import NotificationPopup from "@/components/notification-popup";

type Transaction = {
  _id: string;
  contactId?: string | null;
  personName: string;
  mobileNumber?: string;
  email?: string;
  description?: string;
  amount: { $numberDecimal?: string } | string;
  transactionType: "income" | "expense" | "transfer";
  categoryName: string;
  bankName?: string;
  status: "success" | "pending" | "failed" | "refunded";
  transactionDate: string;
  receipts?: { url: string }[];
};

type Pagination = { page: number; pages: number; total: number };
type RecipientDraft = { personName: string; mobileNumber: string; email: string };

async function fetchTransactionPage(params: URLSearchParams): Promise<{
  transactions: Transaction[];
  pagination: Pagination;
}> {
  const response = await fetch(`/api/transactions?${params.toString()}`);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? "Could not load transactions.");
  return body;
}

export default function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [bankName, setBankName] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pagination, setPagination] = useState<Pagination>({ page: 1, pages: 1, total: 0 });
  const [recipientEdit, setRecipientEdit] = useState<RecipientDraft | null>(null);
  const [recipientSaving, setRecipientSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(page = 1, append = false) {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    const params = new URLSearchParams({ limit: "50", page: String(page) });
    if (person.trim()) params.set("person", person.trim());
    else if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    if (type) params.set("type", type);
    if (category) params.set("category", category);
    if (bankName.trim()) params.set("bank", bankName.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);

    try {
      const body = await fetchTransactionPage(params);
      setTransactions((current) => append ? [...current, ...body.transactions] : body.transactions);
      setPagination(body.pagination);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load transactions.");
    } finally {
      if (append) setLoadingMore(false);
      else setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const initialParams = new URLSearchParams(window.location.search);
      const initialPerson = initialParams.get("person")?.trim() ?? "";
      const initialSearch = initialPerson || initialParams.get("search")?.trim() || "";
      const initialCategory = initialParams.get("category") ?? "";
      const initialBankName = initialParams.get("bank")?.trim() ?? "";
      const params = new URLSearchParams({ limit: "50", page: "1" });
      if (initialCategory) {
        setCategory(initialCategory);
        params.set("category", initialCategory);
      }
      if (initialSearch) {
        setSearch(initialSearch);
        if (initialPerson) {
          setPerson(initialPerson);
          params.set("person", initialPerson);
        } else {
          params.set("search", initialSearch);
        }
      }
      if (initialBankName) {
        setBankName(initialBankName);
        params.set("bank", initialBankName);
      }
      void fetchTransactionPage(params)
        .then((body) => {
          if (!active) return;
          setTransactions(body.transactions);
          setPagination(body.pagination);
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : "Could not load transactions.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  async function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (from && to && from > to) {
      setError("The start date must be on or before the end date.");
      return;
    }
    const params = new URLSearchParams();
    if (person.trim()) params.set("person", person.trim());
    else if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    if (type) params.set("type", type);
    if (category) params.set("category", category);
    if (bankName.trim()) params.set("bank", bankName.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    window.history.replaceState(null, "", params.size > 0 ? `/transactions?${params}` : "/transactions");
    await load();
  }

  async function clearFilters() {
    window.history.replaceState(null, "", "/transactions");
    setSearch("");
    setPerson("");
    setStatus("");
    setType("");
    setCategory("");
    setBankName("");
    setFrom("");
    setTo("");
    setLoading(true);
    setError("");
    try {
      const body = await fetchTransactionPage(new URLSearchParams({ limit: "50", page: "1" }));
      setTransactions(body.transactions);
      setPagination(body.pagination);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load transactions.");
    } finally {
      setLoading(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this transaction?")) return;
    setError("");
    try {
      const response = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not delete transaction.");
      await load();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not delete transaction.");
    }
  }

  async function saveRecipient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recipientEdit) return;
    setRecipientSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/transactions/recipient", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recipientEdit),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not update recipient details.");
      const name = recipientEdit.personName;
      setRecipientEdit(null);
      setNotice(`${name}'s contact details were saved and applied to ${body.matchedTransactionCount} matching transaction records.`);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update recipient details.");
    } finally {
      setRecipientSaving(false);
    }
  }

  function amountValue(amount: Transaction["amount"]) {
    return typeof amount === "string" ? amount : amount.$numberDecimal ?? "0";
  }

  const activeFilterCount = [search.trim(), person.trim(), status, type, category, bankName.trim(), from, to]
    .filter(Boolean).length;

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace transaction-workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">Money activity</p>
            <h1>Transactions</h1>
            {!loading && <p className="muted">{pagination.total} records</p>}
          </div>
          <div className="transaction-header-actions">
            <Link href="/contacts" className="secondary-action">Manage recipients</Link>
            <Link href="/transactions/import" className="secondary-action">Import CSV</Link>
            <Link href="/transactions/add" className="header-action">+ Add transaction</Link>
          </div>
        </header>

        <details className="transaction-filter-panel" open={activeFilterCount > 0}>
          <summary aria-label="Toggle transaction filters">
            <SlidersHorizontal size={18} aria-hidden="true" />
            {activeFilterCount > 0 && <span className="filter-count">{activeFilterCount} active</span>}
          </summary>
          <form className="transaction-filters" onSubmit={applyFilters}>
            <label className="search-filter">Search
              <input value={search} onChange={(event) => { setSearch(event.target.value); setPerson(""); }} placeholder="Person, reference, or category" />
            </label>
            <label>Type
              <select value={type} onChange={(event) => setType(event.target.value)}>
                <option value="">All types</option><option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option>
              </select>
            </label>
            <label>Category
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">All categories</option>
                {TRANSACTION_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label>Bank
              <input value={bankName} onChange={(event) => setBankName(event.target.value)} placeholder="Any bank name" maxLength={100} />
            </label>
            <label>Status
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="">All statuses</option><option value="success">Success</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="refunded">Refunded</option>
              </select>
            </label>
            <label>From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
            <label>To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
            <div className="filter-actions">
              <button type="submit" className="secondary-action filter-icon-action" aria-label="Apply transaction filters" title="Apply filters" disabled={loading}>
                <SlidersHorizontal size={17} aria-hidden="true" />
              </button>
              <button type="button" className="secondary-action" onClick={() => void clearFilters()} disabled={loading}>Clear</button>
            </div>
          </form>
        </details>

        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {loading ? (
          <p className="muted" role="status">Loading transactions...</p>
        ) : transactions.length === 0 ? (
          <div className="empty-workspace">
            <h2>No transactions found</h2>
            <p>Try changing your filters, or add your first record.</p>
            <Link href="/transactions/add">Add transaction</Link>
          </div>
        ) : (
          <>
            <div className="transaction-table transactions-list">
              {transactions.map((transaction) => (
                <article key={transaction._id}>
                  <div>
                    <strong>
                      <Link className="transaction-detail-link" href={`/transactions/${transaction._id}`}>
                        {transaction.personName || transaction.description || "Transaction"}
                      </Link>
                    </strong>
                    <p>{new Date(transaction.transactionDate).toLocaleDateString()} · {transaction.transactionType} · {transaction.categoryName}{transaction.bankName ? ` · ${transaction.bankName}` : ""}</p>
                    {transaction.description && transaction.personName && <span className="transaction-description-highlight">{transaction.description}</span>}
                  </div>
                  <div className="transaction-amount">
                    <strong className={transaction.transactionType === "income" ? "transaction-positive" : "transaction-negative"}>
                      {transaction.transactionType === "income" ? "+" : "-"}₹{Number(amountValue(transaction.amount)).toFixed(2)}
                    </strong>
                    <p className={`status ${transaction.status}`}>{transaction.status}</p>
                  </div>
                  <div className="transaction-card-actions">
                    {transaction.receipts?.[0] && (
                      <a className="secondary-action" href={transaction.receipts[0].url} target="_blank" rel="noreferrer">View receipt</a>
                    )}
                    {transaction.personName && (
                      <button
                        type="button"
                        className="secondary-action recipient-edit-trigger"
                        onClick={() => setRecipientEdit({
                          personName: transaction.personName,
                          mobileNumber: transaction.mobileNumber ?? "",
                          email: transaction.email ?? "",
                        })}
                      >
                        Edit recipient
                      </button>
                    )}
                    <button type="button" className="transaction-delete-action" onClick={() => void remove(transaction._id)}>Delete</button>
                  </div>
                </article>
              ))}
            </div>
            {pagination.page < pagination.pages && (
              <button
                type="button"
                className="secondary-action load-more"
                onClick={() => void load(pagination.page + 1, true)}
                disabled={loadingMore}
              >
                {loadingMore ? "Loading..." : "Load more"}
              </button>
            )}
          </>
        )}
        {recipientEdit && (
          <div className="recipient-edit-backdrop">
            <form className="recipient-edit-dialog" onSubmit={(event) => void saveRecipient(event)} aria-labelledby="recipient-edit-heading">
              <header>
                <div><p className="eyebrow">Saved across transactions</p><h2 id="recipient-edit-heading">Recipient details</h2></div>
                <button type="button" className="recipient-edit-close" onClick={() => setRecipientEdit(null)} aria-label="Close recipient editor" disabled={recipientSaving}>×</button>
              </header>
              <p>Changes will update this recipient&apos;s saved contact and every matching active transaction. Future transactions will use the saved details.</p>
              <label>Recipient<input value={recipientEdit.personName} readOnly /></label>
              <label>Mobile number<input value={recipientEdit.mobileNumber} onChange={(event) => setRecipientEdit((current) => current ? { ...current, mobileNumber: event.target.value } : current)} maxLength={30} autoComplete="tel" /></label>
              <label>Email<input type="email" value={recipientEdit.email} onChange={(event) => setRecipientEdit((current) => current ? { ...current, email: event.target.value } : current)} autoComplete="email" /></label>
              <footer>
                <button type="button" className="secondary-action" onClick={() => setRecipientEdit(null)} disabled={recipientSaving}>Cancel</button>
                <button type="submit" className="header-action" disabled={recipientSaving}>{recipientSaving ? "Saving..." : "Save for recipient"}</button>
              </footer>
            </form>
          </div>
        )}
      </section>
    </main>
  );
}
