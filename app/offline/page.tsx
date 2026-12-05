export default function OfflinePage() {
  return (
    <main className="offline-page">
      <section>
        <p className="eyebrow">Ledger offline</p>
        <h1>You&apos;re offline</h1>
        <p>Reconnect to view your private transactions. Ledger doesn&apos;t store account or financial records on this device for offline use.</p>
        <form action="/" method="get">
          <button className="header-action" type="submit">Try again</button>
        </form>
      </section>
    </main>
  );
}
