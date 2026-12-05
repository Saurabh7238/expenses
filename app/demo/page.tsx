import Link from "next/link";
import { notFound } from "next/navigation";

const transactions = [
  { person: "Ananya Sharma", category: "Rent", date: "04 Dec 2026", amount: "-₹18,000.00", type: "expense", status: "success" },
  { person: "Northstar Studio", category: "Freelance", date: "03 Dec 2026", amount: "+₹24,500.00", type: "income", status: "success" },
  { person: "Rohan Mehta", category: "Dinner", date: "02 Dec 2026", amount: "-₹1,280.00", type: "expense", status: "success" },
  { person: "Savings account", category: "Monthly savings", date: "01 Dec 2026", amount: "₹5,000.00", type: "transfer", status: "pending" },
];

const recipients = [
  { name: "Ananya Sharma", count: "8 transactions", total: "₹24,600" },
  { name: "Rohan Mehta", count: "5 transactions", total: "₹8,450" },
  { name: "Northstar Studio", count: "3 transactions", total: "₹62,000" },
];

export default function DemoPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main className="demo-page">
      <header className="demo-header">
        <Link href="/" className="demo-brand">Ledger</Link>
        <span className="demo-badge">Development demo · sample data only</span>
        <Link href="/login" className="secondary-action">Back to sign in</Link>
      </header>

      <section className="demo-workspace">
        <header className="demo-title">
          <div><p className="eyebrow">Preview workspace</p><h1>Your money, at a glance.</h1><p>Explore a sample Ledger dashboard without signing in or connecting to your database.</p></div>
          <Link href="/login" className="header-action">Sign in to your account</Link>
        </header>

        <div className="metric-grid">
          <article className="metric-card"><p>Total income</p><strong>₹64,000.00</strong></article>
          <article className="metric-card"><p>Total expenses</p><strong>₹32,480.00</strong></article>
          <article className="metric-card"><p>Total transfers</p><strong>₹9,500.00</strong><span>4 transfers</span></article>
          <article className="metric-card"><p>Net balance</p><strong>₹31,520.00</strong></article>
        </div>

        <section className="dashboard-reminders">
          <header><div><p className="eyebrow">Stay on top of it</p><h2>Reminders</h2></div></header>
          <div className="dashboard-reminder-list">
            <article className="dashboard-reminder near"><span className="dashboard-reminder-icon">Due</span><span className="dashboard-reminder-copy"><strong>Internet bill</strong><small>Due 08 Dec 2026 · ₹999.00</small></span></article>
            <article className="dashboard-reminder over"><span className="dashboard-reminder-icon">Budget</span><span className="dashboard-reminder-copy"><strong>Dining</strong><small>92% of this month&apos;s budget used · ₹4,600 of ₹5,000</small></span></article>
          </div>
        </section>

        <section className="dashboard-activity">
          <header><div><p className="eyebrow">Latest activity</p><h2>Recent transactions</h2><p className="dashboard-status">24 sample transactions · 21 successful · 2 pending · 1 failed</p></div></header>
          <div className="transaction-table demo-transactions">
            {transactions.map((transaction) => (
              <article key={`${transaction.person}-${transaction.category}`}>
                <div><strong>{transaction.person}</strong><p>{transaction.date} · {transaction.category}</p></div>
                <div className="transaction-amount"><strong>{transaction.amount}</strong><p>{transaction.type}</p></div>
                <span className={`status ${transaction.status}`}>{transaction.status}</span>
              </article>
            ))}
          </div>
        </section>

        <section className="dashboard-recipients">
          <header><div><p className="eyebrow">People</p><h2>Outgoing totals by recipient</h2><p className="dashboard-status">Sample recipient summaries</p></div><span className="muted">3 recipients</span></header>
          <div className="recipient-grid">
            {recipients.map((recipient) => (
              <article key={recipient.name} className="recipient-card">
                <span className="recipient-avatar" aria-hidden="true">{recipient.name[0]}</span>
                <span className="recipient-details"><strong>{recipient.name}</strong><small>{recipient.count}</small></span>
                <strong className="recipient-total">{recipient.total}</strong>
                <span className="recipient-action">Sample transactions</span>
              </article>
            ))}
          </div>
        </section>

        <p className="demo-privacy-note">This preview is made-up sample data. It does not read or change your account, transactions, contacts, or database.</p>
      </section>
    </main>
  );
}
