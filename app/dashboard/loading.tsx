import AppSidebar from "@/components/app-sidebar";

export default function DashboardLoading() {
  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace dashboard-loading" aria-busy="true">
        <div className="dashboard-loading-heading">
          <p className="eyebrow">My money</p>
          <h1>Opening dashboard</h1>
        </div>
        <p className="dashboard-loading-status" role="status">Loading your latest balance and activity...</p>
        <div className="dashboard-loading-balance" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="dashboard-loading-actions" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="dashboard-loading-panels" aria-hidden="true">
          <span />
          <span />
        </div>
      </section>
    </main>
  );
}
