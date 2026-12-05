import Link from "next/link";

export default function Home() {
  return (
    <main className="landing-page">
      <section>
        <p className="eyebrow">Ledger</p>
        <h1>Know where every rupee goes.</h1>
        <p className="muted">
          A private, accurate transaction workspace for income, expenses, contacts, receipts, and reports.
        </p>
        <div className="landing-actions">
          <Link href="/register" className="primary-link">Create account</Link>
          <Link href="/login" className="secondary-link">Sign in</Link>
          {process.env.NODE_ENV === "development" && (
            <Link href="/demo" className="secondary-link">Preview demo</Link>
          )}
        </div>
        {process.env.NODE_ENV === "development" && (
          <p className="demo-entry-note">Development preview uses sample data only.</p>
        )}
      </section>
    </main>
  );
}
