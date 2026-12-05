"use client";

import { FormEvent, useEffect, useState } from "react";
import AppSidebar from "@/components/app-sidebar";
import NotificationPopup from "@/components/notification-popup";

type Frequency = "weekly" | "monthly" | "yearly";
type Template = {
  id: string;
  personName: string;
  amount: string;
  transactionType: "income" | "expense" | "transfer";
  categoryName: string;
  paymentMethod: string;
  paymentApplication: string;
  description: string;
  frequency: Frequency;
  nextRunDate: string;
  isActive: boolean;
};

const frequencyLabels: Record<Frequency, string> = {
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};

function formatCurrency(value: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number(value));
}

export default function RecurringPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [today, setToday] = useState("");
  const [nextRunDate, setNextRunDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadTemplates() {
    setError("");
    try {
      const response = await fetch("/api/recurring");
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not load recurring transactions.");
      setTemplates(body.templates);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load recurring transactions.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const utcDate = new Date().toISOString().slice(0, 10);
      setToday(utcDate);
      setNextRunDate(utcDate);
      void loadTemplates();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function addTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData(event.currentTarget);
      const response = await fetch("/api/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not save this recurring transaction.");
      setNotice("Recurring transaction saved.");
      await loadTemplates();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this recurring transaction.");
    } finally {
      setSaving(false);
    }
  }

  async function generateDue() {
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/recurring/generate", { method: "POST" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not generate due transactions.");
      setNotice(body.message);
      await loadTemplates();
    } catch (generateError) {
      setError(generateError instanceof Error ? generateError.message : "Could not generate due transactions.");
    } finally {
      setGenerating(false);
    }
  }

  async function toggleTemplate(template: Template) {
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/recurring/${template.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !template.isActive }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not update this schedule.");
      setNotice(template.isActive ? "Schedule paused." : "Schedule resumed.");
      await loadTemplates();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update this schedule.");
    }
  }

  async function deleteTemplate(template: Template) {
    if (!window.confirm("Remove this recurring schedule? Previously created transactions will remain.")) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/recurring/${template.id}`, { method: "DELETE" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not remove this schedule.");
      setNotice("Recurring schedule removed.");
      await loadTemplates();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not remove this schedule.");
    }
  }

  const dueCount = templates.filter((template) => template.isActive && template.nextRunDate <= today).length;

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace transaction-workspace">
        <header className="workspace-header">
          <div><p className="eyebrow">Scheduled activity</p><h1>Recurring transactions</h1></div>
          <button type="button" className="header-action" onClick={() => void generateDue()} disabled={generating || loading || dueCount === 0}>
            {generating ? "Creating..." : `Create due entries (${dueCount})`}
          </button>
        </header>
        <p className="muted recurring-explainer">Generated entries are saved as pending for you to review; no payment is made automatically.</p>
        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}

        <form className="transaction-form recurring-form" onSubmit={addTemplate}>
          <fieldset>
            <legend>New schedule</legend>
            <label>Person / business<input name="personName" maxLength={200} /></label>
            <label>Amount<input name="amount" inputMode="decimal" pattern="\d+(?:\.\d{1,2})?" placeholder="0.00" required /></label>
            <label>Type
              <select name="transactionType" defaultValue="expense">
                <option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option>
              </select>
            </label>
            <label>Category<input name="categoryName" defaultValue="Other" maxLength={100} required /></label>
            <label>Payment method
              <select name="paymentMethod" defaultValue="other">
                <option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option>
              </select>
            </label>
            <label>Frequency
              <select name="frequency" defaultValue="monthly">
                <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
              </select>
            </label>
            <label>Next run date<input name="nextRunDate" value={nextRunDate} onChange={(event) => setNextRunDate(event.target.value)} type="date" required /></label>
            <label>Payment application<input name="paymentApplication" maxLength={100} /></label>
            <label className="full-field">Description<textarea name="description" rows={3} maxLength={2000} /></label>
          </fieldset>
          <button type="submit" className="header-action" disabled={saving || !today}>
            {saving ? "Saving..." : "Save schedule"}
          </button>
        </form>

        {loading ? (
          <p className="muted" role="status">Loading schedules...</p>
        ) : templates.length === 0 ? (
          <div className="empty-workspace"><h2>No recurring transactions</h2><p>Create a schedule for regular bills or income.</p></div>
        ) : (
          <div className="recurring-list">
            {templates.map((template) => (
              <article className={template.isActive ? "recurring-card" : "recurring-card paused"} key={template.id}>
                <div className="recurring-main">
                  <strong>{template.personName || template.categoryName}</strong>
                  <p>{frequencyLabels[template.frequency]} · Next: {new Date(`${template.nextRunDate}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC" })}</p>
                  <small>{template.transactionType} · {template.categoryName} · {template.isActive ? "Active" : "Paused"}</small>
                </div>
                <strong className="recurring-amount">{formatCurrency(template.amount)}</strong>
                <div className="recurring-actions">
                  <button type="button" className="secondary-action" onClick={() => void toggleTemplate(template)}>
                    {template.isActive ? "Pause" : "Resume"}
                  </button>
                  <button type="button" className="danger-action" onClick={() => void deleteTemplate(template)}>Remove</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
