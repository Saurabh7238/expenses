"use client";

import { FormEvent, useEffect, useState } from "react";
import AppSidebar from "@/components/app-sidebar";
import NotificationPopup from "@/components/notification-popup";

type Category = { _id: string; name: string; type: string; color: string };

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/categories");
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not load categories.");
      setCategories(body.categories);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load categories.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData(formElement);
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not save this category.");
      formElement.reset();
      setNotice("Category saved.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this category.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">Organization</p><h1>Categories</h1></div></header>
        <form className="contact-form" onSubmit={add}>
          <input name="name" placeholder="Category name" required maxLength={100} />
          <select name="type" defaultValue="expense"><option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option><option value="other">Other</option></select>
          <input name="color" type="color" defaultValue="#64748b" />
          <button type="submit" disabled={saving}>{saving ? "Saving..." : "Add category"}</button>
        </form>
        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {loading ? (
          <p className="muted" role="status">Loading categories...</p>
        ) : categories.length === 0 ? (
          <div className="empty-workspace"><h2>No categories yet</h2><p>Create categories to keep your transactions organized.</p></div>
        ) : (
          <div className="category-grid">
            {categories.map((category) => (
              <article key={category._id}><span style={{ background: category.color }} /><div><strong>{category.name}</strong><p>{category.type}</p></div></article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
