"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AppSidebar from "@/components/app-sidebar";
import { TRANSACTION_CATEGORIES } from "@/lib/transaction-categories";
import NotificationPopup from "@/components/notification-popup";

type TransactionType = "income" | "expense" | "transfer";
type PaymentMethod = "upi" | "bank_transfer" | "cash" | "card" | "other";

type RecipientSuggestion = {
  contactId: string;
  name: string;
  mobileNumber: string;
  email: string;
  paymentMethod: PaymentMethod;
  paymentApplication: string;
  bankName: string;
};
type PossibleDuplicate = {
  personName?: string;
  amount?: string | { $numberDecimal?: string };
  transactionDate?: string;
};

type Draft = {
  personName: string;
  mobileNumber: string;
  email: string;
  amount: string;
  transactionType: TransactionType;
  categoryName: string;
  paymentMethod: PaymentMethod;
  status: "success" | "pending" | "failed" | "refunded";
  transactionDate: string;
  transactionTime: string;
  referenceNumber: string;
  paymentApplication: string;
  bankName: string;
  description: string;
};

const emptyDraft: Draft = {
  personName: "",
  mobileNumber: "",
  email: "",
  amount: "",
  transactionType: "transfer",
  categoryName: "Other",
  paymentMethod: "upi",
  status: "success",
  transactionDate: "",
  transactionTime: "",
  referenceNumber: "",
  paymentApplication: "",
  bankName: "",
  description: "",
};

function normalizeName(value: string) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export default function AddTransactionPage() {
  const router = useRouter();
  const personNameRef = useRef("");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [selectedContactId, setSelectedContactId] = useState("");
  const [suggestions, setSuggestions] = useState<RecipientSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState("");
  const [error, setError] = useState("");
  const [possibleDuplicates, setPossibleDuplicates] = useState<PossibleDuplicate[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const now = new Date();
    const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const initialType = new URLSearchParams(window.location.search).get("type");
    const dateTimer = window.setTimeout(() => {
      setDraft((current) => ({
        ...current,
        transactionDate: localDate,
        ...(initialType === "income" ? { transactionType: "income" } : {}),
      }));
    }, 0);

    return () => window.clearTimeout(dateTimer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoadingSuggestions(true);
      setSuggestionsError("");
      const search = draft.personName.trim();
      const query = search ? `?${new URLSearchParams({ search })}` : "";
      fetch(`/api/transactions/suggestions${query}`, { signal: controller.signal })
        .then(async (response) => {
          const body = await response.json().catch(() => null);
          if (!response.ok) throw new Error(body?.error ?? "Could not load saved recipient suggestions.");
          if (controller.signal.aborted) return;
          setSuggestions(body.suggestions);
          const suggestion = body.suggestions.find(
            (item: RecipientSuggestion) => normalizeName(item.name) === normalizeName(search),
          );
          if (suggestion && normalizeName(personNameRef.current) === normalizeName(search)) {
            personNameRef.current = suggestion.name;
            setSelectedContactId(suggestion.contactId);
            setDraft((current) => ({
              ...current,
              personName: suggestion.name,
              mobileNumber: suggestion.mobileNumber,
              email: suggestion.email,
              paymentMethod: suggestion.paymentMethod,
              paymentApplication: suggestion.paymentApplication,
              bankName: suggestion.bankName,
            }));
          }
        })
        .catch((loadError: unknown) => {
          if (!controller.signal.aborted) {
            setSuggestionsError(loadError instanceof Error ? loadError.message : "Could not load saved recipient suggestions.");
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingSuggestions(false);
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [draft.personName]);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updatePersonName(value: string) {
    personNameRef.current = value;
    const suggestion = suggestions.find((item) => normalizeName(item.name) === normalizeName(value));
    setDraft((current) => ({
      ...current,
      personName: value,
      ...(suggestion ? {
        mobileNumber: suggestion.mobileNumber,
        email: suggestion.email,
        paymentMethod: suggestion.paymentMethod,
        paymentApplication: suggestion.paymentApplication,
        bankName: suggestion.bankName,
      } : selectedContactId ? { mobileNumber: "", email: "" } : {}),
    }));
    setSelectedContactId(suggestion?.contactId ?? "");
  }

  async function saveTransaction(confirmDuplicate = false) {
    setLoading(true);
    setError("");
    setPossibleDuplicates([]);
    try {
      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          ...(selectedContactId ? { contactId: selectedContactId } : {}),
          confirmDuplicate,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 409 && body?.possibleDuplicates) {
        setPossibleDuplicates(body.possibleDuplicates);
        setError(body.error ?? "This transaction may be a duplicate. Review the matching records before saving.");
        return;
      }
      if (!response.ok) {
        setError(body?.error ?? "Could not save transaction.");
        return;
      }

      router.push("/transactions");
      router.refresh();
    } catch {
      setError("Could not reach the server. Your transaction details are still here; try again.");
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveTransaction();
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace transaction-workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">Transactions</p>
            <h1>Add transaction</h1>
          </div>
          <Link href="/transactions" className="secondary-action">Back to transactions</Link>
        </header>
        {suggestionsError && !error && <NotificationPopup kind="warning" title="Recipient suggestions unavailable" message={suggestionsError} onClose={() => setSuggestionsError("")} />}
        <form className="transaction-form" onSubmit={submit}>
          <fieldset>
            <legend>Transaction details</legend>
            <label>
              Person / business
              <input
                name="personName"
                list="recipient-suggestions"
                value={draft.personName}
                onChange={(event) => updatePersonName(event.target.value)}
                maxLength={200}
                autoComplete="off"
              />
              <datalist id="recipient-suggestions">
                {suggestions.map((suggestion) => <option key={`${suggestion.name}-${suggestion.contactId}`} value={suggestion.name} />)}
              </datalist>
              <small className="recipient-suggestion-note">
                {loadingSuggestions
                  ? "Searching saved recipients..."
                  : selectedContactId
                    ? "Saved contact details are linked. Expand optional details to review them."
                    : "Start typing a saved name to find and link a recipient."}
              </small>
            </label>
            <label>Amount<input name="amount" value={draft.amount} onChange={(event) => update("amount", event.target.value)} inputMode="decimal" placeholder="0.00" pattern="\d+(?:\.\d{1,2})?" required /></label>
            <label>Type
              <select name="transactionType" value={draft.transactionType} onChange={(event) => update("transactionType", event.target.value as TransactionType)} required>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="transfer">Transfer</option>
              </select>
            </label>
            <label>Category
              <select name="categoryName" value={draft.categoryName} onChange={(event) => update("categoryName", event.target.value)} required>
                {TRANSACTION_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label>Payment method
              <select name="paymentMethod" value={draft.paymentMethod} onChange={(event) => update("paymentMethod", event.target.value as PaymentMethod)} required>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>Status
              <select name="status" value={draft.status} onChange={(event) => update("status", event.target.value as Draft["status"])}>
                <option value="success">Success</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
                <option value="refunded">Refunded</option>
              </select>
            </label>
            <label>Date<input name="transactionDate" type="date" value={draft.transactionDate} onChange={(event) => update("transactionDate", event.target.value)} required /></label>
            <label>Time<input name="transactionTime" type="time" value={draft.transactionTime} onChange={(event) => update("transactionTime", event.target.value)} /></label>
          </fieldset>
          <details className="transaction-extra-details">
            <summary>
              <span><strong>Optional details</strong><small>Contact, bank, and reference information</small></span>
              <span className="optional-badge">Optional</span>
            </summary>
            <fieldset>
              <legend>Optional details</legend>
              <label>Mobile number<input name="mobileNumber" value={draft.mobileNumber} onChange={(event) => update("mobileNumber", event.target.value)} maxLength={30} autoComplete="tel" readOnly={Boolean(selectedContactId)} /></label>
              <label>Email<input name="email" type="email" value={draft.email} onChange={(event) => update("email", event.target.value)} autoComplete="email" readOnly={Boolean(selectedContactId)} /></label>
              <label>UTR / reference<input name="referenceNumber" value={draft.referenceNumber} onChange={(event) => update("referenceNumber", event.target.value)} maxLength={200} /></label>
              <label>Payment application<input name="paymentApplication" value={draft.paymentApplication} onChange={(event) => update("paymentApplication", event.target.value)} maxLength={100} /></label>
              <label>Bank<input name="bankName" value={draft.bankName} onChange={(event) => update("bankName", event.target.value)} maxLength={100} /></label>
              <label className="full-field">Description
                <textarea
                  name="description"
                  value={draft.description}
                  onChange={(event) => update("description", event.target.value)}
                  maxLength={2000}
                  rows={3}
                  placeholder="Add a note about this transaction"
                />
              </label>
            </fieldset>
          </details>
          <button type="submit" className="header-action" disabled={loading}>
            {loading ? "Saving..." : "Save transaction"}
          </button>
        </form>
      </section>
      {error && (
        <NotificationPopup
          kind={possibleDuplicates.length > 0 ? "warning" : "error"}
          title={possibleDuplicates.length > 0 ? "Possible duplicate transaction" : undefined}
          message={error}
          onClose={() => { setError(""); setPossibleDuplicates([]); }}
        >
          {possibleDuplicates.length > 0 && (
            <div className="duplicate-warning">
              <strong>Matching transaction records</strong>
              {possibleDuplicates.map((duplicate, index) => (
                <p key={`${duplicate.transactionDate}-${index}`}>
                  {duplicate.personName || "Unnamed transaction"} · ₹{typeof duplicate.amount === "string" ? duplicate.amount : duplicate.amount?.$numberDecimal ?? "0"} · {duplicate.transactionDate ? new Date(duplicate.transactionDate).toLocaleDateString() : ""}
                </p>
              ))}
              <button type="button" className="header-action" onClick={() => void saveTransaction(true)} disabled={loading}>
                {loading ? "Saving..." : "Save anyway — I verified this is separate"}
              </button>
            </div>
          )}
        </NotificationPopup>
      )}
    </main>
  );
}
