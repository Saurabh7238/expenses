"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import AppSidebar from "@/components/app-sidebar";
import NotificationPopup from "@/components/notification-popup";

type Contact = { _id: string; name: string; mobileNumber: string; email: string };

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(query = "") {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/contacts${query}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not load contacts.");
      setContacts(body.contacts);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load contacts.");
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
      const response = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not save this contact.");
      formElement.reset();
      setNotice(body.duplicate ? "This contact is already in your list." : "Contact added.");
      await load(search ? `?search=${encodeURIComponent(search)}` : "");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this contact.");
    } finally {
      setSaving(false);
    }
  }

  function searchContacts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "");
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">People</p><h1>Contacts</h1></div></header>
        <form className="contact-form" onSubmit={add}>
          <input name="name" placeholder="Name" required maxLength={200} />
          <input name="mobileNumber" placeholder="Mobile number" maxLength={30} />
          <input name="email" type="email" placeholder="Email" />
          <button type="submit" disabled={saving}>{saving ? "Adding..." : "Add contact"}</button>
        </form>
        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        <form className="contact-search" onSubmit={searchContacts}>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search contacts" aria-label="Search contacts" />
          <button type="submit" className="secondary-action" disabled={loading}>Search</button>
        </form>
        {loading ? (
          <p className="muted" role="status">Loading contacts...</p>
        ) : contacts.length === 0 ? (
          <div className="empty-workspace"><h2>No contacts found</h2><p>Add a contact or try a different search.</p></div>
        ) : (
          <div className="transaction-table">
            {contacts.map((contact) => (
              <article key={contact._id}>
                <div>
                  <strong><Link className="transaction-detail-link" href={`/contacts/${contact._id}`}>{contact.name}</Link></strong>
                  <p>{contact.mobileNumber || "No mobile"} · {contact.email || "No email"}</p>
                </div>
                <Link className="secondary-action contact-scan-link" href={`/scan?contactId=${encodeURIComponent(contact._id)}`}>Scan receipt</Link>
                {contact.mobileNumber && (
                  <a href={`https://wa.me/${contact.mobileNumber.replace(/\D/g, "")}?text=${encodeURIComponent("Hello " + contact.name + ",")}`} target="_blank" rel="noreferrer">WhatsApp</a>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
