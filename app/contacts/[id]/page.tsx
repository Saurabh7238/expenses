"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import AppSidebar from "@/components/app-sidebar";
import { TRANSACTION_CATEGORIES } from "@/lib/transaction-categories";
import NotificationPopup from "@/components/notification-popup";

type Contact = {
  id: string;
  name: string;
  mobileNumber: string;
  email: string;
  notes: string;
};
type ContactChoice = { id: string; name: string };

type Transaction = {
  _id: string;
  personName: string;
  amount: string | { $numberDecimal?: string };
  transactionType: "income" | "expense" | "transfer";
  categoryName: string;
  description?: string;
  status: string;
  transactionDate: string;
  receipts?: { url: string }[];
};

function amountValue(amount: Transaction["amount"]) {
  return typeof amount === "string" ? amount : amount.$numberDecimal ?? "0";
}

function ContactDetailContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [contact, setContact] = useState<Contact | null>(null);
  const [contactChoices, setContactChoices] = useState<ContactChoice[]>([]);
  const [draft, setDraft] = useState({ name: "", mobileNumber: "", email: "", notes: "" });
  const [editing, setEditing] = useState(false);
  const [targetContactId, setTargetContactId] = useState("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [category, setCategory] = useState("");
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [transactionLoading, setTransactionLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadContactTransactions(categoryFilter: string) {
    setTransactionLoading(true);
    setError("");
    const params = new URLSearchParams({ contactId: id, limit: "50" });
    if (categoryFilter) params.set("category", categoryFilter);
    try {
      const response = await fetch(`/api/transactions?${params.toString()}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not load this contact's transactions.");
      setTransactions(body.transactions);
      setTotal(body.pagination.total);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load this contact's transactions.");
    } finally {
      setTransactionLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const [contactResponse, transactionResponse, contactsResponse] = await Promise.all([
            fetch(`/api/contacts/${encodeURIComponent(id)}`),
            fetch(`/api/transactions?contactId=${encodeURIComponent(id)}&limit=50`),
            fetch("/api/contacts"),
          ]);
          const [contactBody, transactionBody, contactsBody] = await Promise.all([
            contactResponse.json().catch(() => null),
            transactionResponse.json().catch(() => null),
            contactsResponse.json().catch(() => null),
          ]);
          if (!contactResponse.ok) throw new Error(contactBody?.error ?? "Could not load this contact.");
          if (!transactionResponse.ok) throw new Error(transactionBody?.error ?? "Could not load this contact's transactions.");
          if (!contactsResponse.ok) throw new Error(contactsBody?.error ?? "Could not load contacts.");
          if (!active) return;
          setContact(contactBody.contact);
          setDraft({
            name: contactBody.contact.name ?? "",
            mobileNumber: contactBody.contact.mobileNumber ?? "",
            email: contactBody.contact.email ?? "",
            notes: contactBody.contact.notes ?? "",
          });
          setContactChoices(contactsBody.contacts
            .filter((choice: { _id: string }) => choice._id !== id)
            .map((choice: { _id: string; name: string }) => ({ id: choice._id, name: choice.name })));
          setTransactions(transactionBody.transactions);
          setTotal(transactionBody.pagination.total);
        } catch (loadError) {
          if (active) setError(loadError instanceof Error ? loadError.message : "Could not load this contact.");
        } finally {
          if (active) setLoading(false);
        }
      })();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [id]);

  const scanHref = `/scan?contactId=${encodeURIComponent(id)}`;

  async function saveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/contacts/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not update contact.");
      setContact(body.contact);
      setDraft({
        name: body.contact.name ?? "",
        mobileNumber: body.contact.mobileNumber ?? "",
        email: body.contact.email ?? "",
        notes: body.contact.notes ?? "",
      });
      setEditing(false);
      setNotice("Contact updated.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update contact.");
    } finally {
      setSaving(false);
    }
  }

  async function archiveContact() {
    if (!window.confirm("Archive this contact? Its transaction records will remain in your ledger.")) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/contacts/${encodeURIComponent(id)}`, { method: "DELETE" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not archive contact.");
      router.push("/contacts");
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Could not archive contact.");
    } finally {
      setSaving(false);
    }
  }

  async function mergeContact() {
    if (!targetContactId) return;
    const target = contactChoices.find((choice) => choice.id === targetContactId);
    if (!window.confirm(`Merge ${contact?.name ?? "this contact"} into ${target?.name ?? "the selected contact"}? Transactions will be moved; the other contact will be archived.`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/contacts/${encodeURIComponent(id)}/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetContactId }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not merge contacts.");
      router.push(`/contacts/${body.targetContactId}`);
    } catch (mergeError) {
      setError(mergeError instanceof Error ? mergeError.message : "Could not merge contacts.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace transaction-workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">Contact record</p>
            <h1>{contact?.name ?? "Person details"}</h1>
          </div>
          {contact && (
            <div className="contact-page-actions">
              <Link className="header-action" href={scanHref}>Scan receipt for this person</Link>
              <button type="button" className="secondary-action" onClick={() => setEditing((current) => !current)} disabled={saving}>
                {editing ? "Cancel edit" : "Edit"}
              </button>
              <button type="button" className="danger-action" onClick={() => void archiveContact()} disabled={saving}>Archive</button>
            </div>
          )}
        </header>
        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {editing && contact && (
          <form className="contact-edit-form" onSubmit={(event) => void saveContact(event)}>
            <label>Name<input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} maxLength={200} required /></label>
            <label>Mobile<input value={draft.mobileNumber} onChange={(event) => setDraft((current) => ({ ...current, mobileNumber: event.target.value }))} maxLength={30} /></label>
            <label>Email<input value={draft.email} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} type="email" /></label>
            <label className="full-field">Notes<textarea value={draft.notes} onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))} maxLength={2000} rows={3} /></label>
            <button type="submit" className="header-action" disabled={saving}>{saving ? "Saving..." : "Save contact"}</button>
          </form>
        )}
        {contact && contactChoices.length > 0 && (
          <section className="contact-merge-panel">
            <div><strong>Merge duplicate contact</strong><p>Move this contact&apos;s linked transactions to another contact, then archive this one.</p></div>
            <select aria-label="Merge into contact" value={targetContactId} onChange={(event) => setTargetContactId(event.target.value)}>
              <option value="">Choose a contact</option>
              {contactChoices.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
            </select>
            <button type="button" className="secondary-action" onClick={() => void mergeContact()} disabled={!targetContactId || saving}>Merge contacts</button>
          </section>
        )}
        <div className="contact-profile">
          <div>
            <strong>{contact?.name ?? "Contact"}</strong>
            <p>{contact?.mobileNumber || "No mobile number"} · {contact?.email || "No email"}</p>
            {contact?.notes && <p>{contact.notes}</p>}
          </div>
          {contact?.mobileNumber && (
            <a href={`https://wa.me/${contact.mobileNumber.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${contact.name},`)}`} target="_blank" rel="noreferrer">
              Message on WhatsApp
            </a>
          )}
        </div>
        <section className="contact-transactions" aria-labelledby="contact-transactions-heading">
          <header>
            <div>
              <p className="eyebrow">Activity</p>
              <h2 id="contact-transactions-heading">Transactions ({total})</h2>
            </div>
            <div className="contact-transaction-actions">
              <details className="contact-category-filter">
                <summary aria-label="Show recipient transaction filters" title="Filter transactions">
                  <SlidersHorizontal size={18} aria-hidden="true" />
                </summary>
                <div className="contact-category-filter-panel">
                  <label>
                    Category
                    <select
                      aria-label="Filter this recipient's transactions by category"
                      value={category}
                      onChange={(event) => {
                        setCategory(event.target.value);
                        void loadContactTransactions(event.target.value);
                      }}
                      disabled={loading || transactionLoading}
                    >
                      <option value="">All categories</option>
                      {TRANSACTION_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                </div>
              </details>
              {contact && <Link className="secondary-action" href={`/transactions?person=${encodeURIComponent(contact.name)}${category ? `&category=${encodeURIComponent(category)}` : ""}`}>View all</Link>}
            </div>
          </header>
          {loading ? (
            <p className="muted" role="status">Loading contact records...</p>
          ) : !contact ? (
            <div className="empty-workspace"><h2>Contact not found</h2><p>This contact may have been removed or may not belong to your account.</p></div>
          ) : transactionLoading ? (
            <p className="muted" role="status">Filtering transactions...</p>
          ) : transactions.length === 0 ? (
            <div className="empty-workspace contact-empty">
              <h2>No matching transactions for {contact.name}</h2>
              <p>{category ? "Try another category or choose All categories." : "Scan a receipt to add the first transaction to this contact."}</p>
              <Link href={scanHref}>Scan receipt</Link>
            </div>
          ) : (
            <div className="transaction-table">
              {transactions.map((transaction) => (
                <article key={transaction._id}>
                  <div>
                    <strong><Link className="transaction-detail-link" href={`/transactions/${transaction._id}`}>{transaction.categoryName}</Link></strong>
                    <p>{new Date(transaction.transactionDate).toLocaleDateString()} · {transaction.transactionType} · {transaction.status}</p>
                    {transaction.description && <span className="transaction-description-highlight">{transaction.description}</span>}
                  </div>
                  <strong className={`transaction-amount ${transaction.transactionType === "income" ? "transaction-positive" : "transaction-negative"}`}>
                    {transaction.transactionType === "income" ? "+" : "-"}₹{Number(amountValue(transaction.amount)).toFixed(2)}
                  </strong>
                  {transaction.receipts?.[0] && <a href={transaction.receipts[0].url} target="_blank" rel="noreferrer">Receipt</a>}
                </article>
              ))}
              {total > transactions.length && (
                <Link className="secondary-action contact-view-all" href={`/transactions?person=${encodeURIComponent(contact.name)}${category ? `&category=${encodeURIComponent(category)}` : ""}`}>
                  View all {total} transactions
                </Link>
              )}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

export default function ContactDetailPage() {
  return (
    <Suspense fallback={<p className="muted">Loading contact...</p>}>
      <ContactDetailContent />
    </Suspense>
  );
}
