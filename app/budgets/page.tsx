"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import AppSidebar from "@/components/app-sidebar";
import NotificationPopup from "@/components/notification-popup";

type Category = { _id: string; name: string; type: string; color: string };
type Budget = {
  id: string;
  categoryId: string;
  categoryName: string;
  amount: string;
  spent: string;
};
type BudgetResponse = { month: string; categories: Category[]; budgets: Budget[] };

function formatCurrency(value: number | string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number(value));
}

async function fetchBudgets(month: string): Promise<BudgetResponse> {
  const response = await fetch(`/api/budgets?month=${encodeURIComponent(month)}`);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? "Could not load budgets.");
  return body;
}

export default function BudgetsPage() {
  const [month, setMonth] = useState("");
  const [data, setData] = useState<BudgetResponse | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [editingBudgetId, setEditingBudgetId] = useState("");
  const [deletingBudgetId, setDeletingBudgetId] = useState("");
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const now = new Date();
      setMonth(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 7));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!month) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void fetchBudgets(month)
        .then((result) => {
          if (active) setData(result);
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : "Could not load budgets.");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [month]);

  async function saveBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!month) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updating = Boolean(editingBudgetId);
      const response = await fetch("/api/budgets", {
        method: updating ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updating ? { id: editingBudgetId, amount } : { categoryId, amount, month }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not save budget.");
      setNotice(updating ? "Monthly budget updated." : "Monthly budget saved.");
      setEditingBudgetId("");
      setCategoryId("");
      setAmount("");
      setData(await fetchBudgets(month));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save budget.");
    } finally {
      setSaving(false);
    }
  }

  function editBudget(budget: Budget) {
    setEditingBudgetId(budget.id);
    setCategoryId(budget.categoryId);
    setAmount(budget.amount);
    setError("");
    setNotice("");
    document.getElementById("budget-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function cancelEditing() {
    setEditingBudgetId("");
    setCategoryId("");
    setAmount("");
  }

  async function addExpenseCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newCategoryName.trim();
    if (!name) return;
    setCreatingCategory(true);
    setError("");
    setNotice("");
    try {
      const categoriesResponse = await fetch("/api/categories");
      const categoriesBody = await categoriesResponse.json().catch(() => null);
      if (!categoriesResponse.ok) throw new Error(categoriesBody?.error ?? "Could not check existing categories.");
      const existingCategory = (categoriesBody.categories as Category[]).find(
        (category) => category.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (existingCategory) {
        if (!["expense", "other"].includes(existingCategory.type)) {
          throw new Error(`"${existingCategory.name}" already exists as a ${existingCategory.type} category. Choose another name.`);
        }
        const existingBudget = budgets.find((budget) => budget.categoryId === existingCategory._id);
        setShowCategoryForm(false);
        setNewCategoryName("");
        if (existingBudget) {
          editBudget(existingBudget);
          setNotice(`${existingCategory.name} already has a budget. Its limit is ready to edit.`);
        } else {
          setCategoryId(existingCategory._id);
          setNotice(`${existingCategory.name} already exists and is selected.`);
        }
        return;
      }

      const response = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, type: "expense", color: "#64748b" }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not create expense category.");
      setData(await fetchBudgets(month));
      setCategoryId(body.category._id);
      setNewCategoryName("");
      setShowCategoryForm(false);
      setNotice("Expense category created. Enter its monthly limit to finish setting the budget.");
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create expense category.");
    } finally {
      setCreatingCategory(false);
    }
  }

  async function deleteBudget(budget: Budget) {
    if (!window.confirm(`Delete the ${budget.categoryName} budget for ${month}?`)) return;
    setDeletingBudgetId(budget.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/budgets?id=${encodeURIComponent(budget.id)}`, { method: "DELETE" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not delete budget.");
      if (editingBudgetId === budget.id) cancelEditing();
      setData(await fetchBudgets(month));
      setNotice(`${budget.categoryName} budget deleted.`);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete budget.");
    } finally {
      setDeletingBudgetId("");
    }
  }

  const budgets = data?.budgets ?? [];
  const availableCategories = (data?.categories ?? []).filter(
    (category) => !budgets.some((budget) => budget.categoryId === category._id),
  );
  const editingBudget = budgets.find((budget) => budget.id === editingBudgetId);
  const totalBudget = budgets.reduce((sum, budget) => sum + Number(budget.amount), 0);
  const totalSpent = budgets.reduce((sum, budget) => sum + Number(budget.spent), 0);
  const totalRemaining = totalBudget - totalSpent;
  const monthLabel = month
    ? new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })
    : "";

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace budget-workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">Spending plan</p>
            <h1>Budgets</h1>
            <p className="budget-print-period">{monthLabel} monthly budget record</p>
          </div>
          <div className="report-controls budget-header-controls">
            <label className="report-year">Budget month
              <input
                type="month"
                value={month}
                disabled={saving || Boolean(deletingBudgetId)}
                onChange={(event) => {
                  setMonth(event.target.value);
                  cancelEditing();
                }}
              />
            </label>
            <button
              type="button"
              className="secondary-action"
              onClick={() => window.print()}
              disabled={!data || data.month !== month || loading}
            >
              Print / Save PDF
            </button>
          </div>
        </header>
        <p className="muted budget-explainer">Each month has its own budget record. Select a month to review or print it; spending includes successful expenses only.</p>
        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}

        {data && (
          <div className="metric-grid budget-metrics">
            <article className="metric-card"><p>Planned</p><strong>{formatCurrency(totalBudget)}</strong></article>
            <article className="metric-card"><p>Spent in budgeted categories</p><strong>{formatCurrency(totalSpent)}</strong></article>
            <article className="metric-card"><p>Remaining</p><strong>{formatCurrency(totalRemaining)}</strong></article>
          </div>
        )}

        <form id="budget-form" className="budget-form" onSubmit={saveBudget}>
          <label>Expense category
            <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required disabled={Boolean(editingBudgetId)}>
              <option value="">Choose a category</option>
              {((editingBudgetId ? data?.categories : availableCategories) ?? []).map((category) => (
                <option key={category._id} value={category._id}>{category.name}</option>
              ))}
              {editingBudget && data?.categories.every((category) => category._id !== editingBudget.categoryId) && (
                <option value={editingBudget.categoryId}>{editingBudget.categoryName}</option>
              )}
            </select>
          </label>
          <label>Monthly limit
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" pattern="\d+(?:\.\d{1,2})?" placeholder="0.00" required />
          </label>
          <div className="budget-form-actions">
            <button type="submit" className="header-action" disabled={saving || !month || (!editingBudgetId && availableCategories.length === 0)}>
              {saving ? "Saving..." : editingBudgetId ? "Update budget" : "Set budget"}
            </button>
            {editingBudgetId && <button type="button" className="secondary-action" onClick={cancelEditing} disabled={saving}>Cancel</button>}
            {!editingBudgetId && (
              <button
                type="button"
                className="secondary-action"
                onClick={() => setShowCategoryForm((current) => !current)}
                disabled={creatingCategory}
              >
                {showCategoryForm ? "Cancel category" : "Create category"}
              </button>
            )}
          </div>
        </form>
        {showCategoryForm && !editingBudgetId && (
          <form className="budget-category-form" onSubmit={(event) => void addExpenseCategory(event)}>
            <label>New expense category
              <input
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                maxLength={100}
                placeholder="e.g. Groceries"
                required
              />
            </label>
            <button type="submit" className="header-action" disabled={creatingCategory || !month}>
              {creatingCategory ? "Creating..." : "Add category"}
            </button>
          </form>
        )}
        {!editingBudgetId && budgets.length > 0 && availableCategories.length === 0 && (
          <p className="muted budget-form-note">Every active expense category already has a budget. Edit an existing limit above.</p>
        )}

        {loading ? (
          <p className="muted" role="status">Loading budgets...</p>
        ) : budgets.length === 0 ? (
          <div className="empty-workspace budget-empty">
            <h2>No budgets for this month</h2>
            <p>Choose an expense category above to set your first monthly limit.</p>
            {data?.categories.length === 0 && <p>Add an expense category first. <Link href="/categories">Manage categories</Link></p>}
          </div>
        ) : (
          <div className="budget-grid">
            {budgets.map((budget) => {
              const limit = Number(budget.amount);
              const spent = Number(budget.spent);
              const percentage = limit > 0 ? (spent / limit) * 100 : 0;
              const state = percentage >= 100 ? "over" : percentage >= 80 ? "near" : "within";
              return (
                <article className={`budget-card ${state}`} key={budget.id}>
                  <header>
                    <div><p className="eyebrow">{budget.categoryName}</p><h2>{formatCurrency(spent)} <span>spent</span></h2></div>
                    <span className={`budget-state ${state}`}>
                      {state === "over" ? "Over limit" : state === "near" ? "Near limit" : "On track"}
                    </span>
                  </header>
                  <div
                    className="budget-progress"
                    role="meter"
                    aria-label={`${budget.categoryName} budget used`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(percentage, 100)}
                  >
                    <span style={{ width: `${Math.min(percentage, 100)}%` }} />
                  </div>
                  <footer>
                    <span>
                      {Math.round(percentage)}% used · {spent > limit ? `${formatCurrency(spent - limit)} over` : `${formatCurrency(limit - spent)} left`}
                    </span>
                    <strong>{formatCurrency(limit)} limit</strong>
                  </footer>
                  <div className="budget-card-actions">
                    <button
                      type="button"
                      className="secondary-action"
                      onClick={() => editBudget(budget)}
                      disabled={saving || Boolean(deletingBudgetId)}
                      aria-label={`Edit ${budget.categoryName} budget`}
                    >
                      Edit limit
                    </button>
                    <button
                      type="button"
                      className="danger-action"
                      onClick={() => void deleteBudget(budget)}
                      disabled={saving || Boolean(deletingBudgetId)}
                      aria-label={`Delete ${budget.categoryName} budget`}
                    >
                      {deletingBudgetId === budget.id ? "Deleting..." : "Delete"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
