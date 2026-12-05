"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AppSidebar from "@/components/app-sidebar";

type MonthReport = {
  month: string;
  label: string;
  income: string;
  expense: string;
  transfer: string;
  transactionCount: number;
};

type DayReport = {
  date: string;
  income: string;
  expense: string;
  transfer: string;
};

type CategoryReport = { name: string; amount: string; count: number };
type BreakdownReport = { name: string; amount: string; count: number };
type Report = {
  year: number | null;
  period: { startDate: string; endDate: string };
  totals: { income: string; expense: string; transfer: string; net: string };
  months: MonthReport[];
  days: DayReport[];
  categories: CategoryReport[];
  contacts: BreakdownReport[];
  paymentMethods: BreakdownReport[];
};

const chartColors = ["#4f46e5", "#0f766e", "#d97706", "#be123c", "#0284c7", "#7c3aed"];

function formatCurrency(value: string | number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number(value));
}

function groupDaysByMonth(days: DayReport[]) {
  const grouped = new Map<string, DayReport[]>();
  for (const day of days) {
    const month = day.date.slice(0, 7);
    const monthDays = grouped.get(month) ?? [];
    monthDays.push(day);
    grouped.set(month, monthDays);
  }
  return Array.from(grouped.entries());
}

function formatMonth(month: string) {
  return new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function getActivityLevel(count: number) {
  if (count > 15) return "high";
  if (count > 5) return "medium";
  return "low";
}

export default function ReportsPage() {
  const [year, setYear] = useState<number | null>(null);
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [rangeMode, setRangeMode] = useState<"year" | "custom">("year");
  const [report, setReport] = useState<Report | null>(null);
  const [loadingReport, setLoadingReport] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const now = new Date();
      setYear(now.getUTCFullYear());
      setRangeStart(`${now.getUTCFullYear()}-01-01`);
      setRangeEnd(now.toISOString().slice(0, 10));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (year === null) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingReport(true);
      setError("");
      const params = rangeMode === "custom"
        ? new URLSearchParams({ startDate: rangeStart, endDate: rangeEnd })
        : new URLSearchParams({ year: String(year) });
      void fetch(`/api/reports/summary?${params}`)
        .then(async (response) => {
          const body = await response.json().catch(() => null);
          if (!response.ok) throw new Error(body?.error ?? "Could not load report data.");
          if (active) setReport(body);
        })
        .catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : "Could not load report data.");
        })
        .finally(() => {
          if (active) setLoadingReport(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [year, rangeMode, rangeStart, rangeEnd]);

  async function downloadCsv() {
    if (year === null) return;
    setDownloading(true);
    setError("");
    setNotice("");
    try {
      const params = rangeMode === "custom"
        ? new URLSearchParams({ startDate: rangeStart, endDate: rangeEnd })
        : new URLSearchParams({ year: String(year) });
      const response = await fetch(`/api/reports/csv?${params}`);
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Could not export your transactions.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `transactions-${rangeMode === "custom" ? `${rangeStart}-to-${rangeEnd}` : year}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      const periodLabel = rangeMode === "custom" ? `${rangeStart} to ${rangeEnd}` : String(year);
      setNotice(`Your ${periodLabel} transaction report has been downloaded.`);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Could not export your transactions.");
    } finally {
      setDownloading(false);
    }
  }

  const yearOptions = year === null ? [] : Array.from({ length: 7 }, (_, index) => year - index);
  const reportDaysByMonth = report ? groupDaysByMonth(report.days) : [];
  const latestReportMonth = reportDaysByMonth[reportDaysByMonth.length - 1]?.[0];

  function applyCustomRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRangeMode("custom");
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace">
        <header className="workspace-header">
          <div><p className="eyebrow">Analytics</p><h1>Reports</h1></div>
          <div className="report-controls">
            <label className="report-year">Report year
              <select value={year ?? ""} disabled={year === null} onChange={(event) => { setRangeMode("year"); setYear(Number(event.target.value)); }}>
                {year === null && <option value="" disabled>Loading</option>}
                {yearOptions.map((optionYear) => (
                  <option key={optionYear} value={optionYear}>{optionYear}</option>
                ))}
              </select>
            </label>
            <form className="report-range-form" onSubmit={applyCustomRange}>
              <label>From<input type="date" value={rangeStart} max={rangeEnd || undefined} onChange={(event) => setRangeStart(event.target.value)} required /></label>
              <label>To<input type="date" value={rangeEnd} min={rangeStart || undefined} onChange={(event) => setRangeEnd(event.target.value)} required /></label>
              <button className="secondary-action" type="submit">Apply range</button>
            </form>
            <button type="button" className="secondary-action report-print-button" onClick={() => window.print()}>Print / Save PDF</button>
          </div>
        </header>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-notice" role="status">{notice}</p>}

        {loadingReport || !report ? (
          <p className="muted" role="status">{year === null ? "Loading report..." : `Loading ${year} report...`}</p>
        ) : (
          <>
            {reportDaysByMonth.length > 0 && (
              <section className="report-panel report-daily-panel">
                <header>
                  <div>
                    <h2>Daily cash flow</h2>
                    <p>Every date in each month is listed, including days with no transactions.</p>
                  </div>
                </header>
                <div className="report-daily-months">
                  {reportDaysByMonth.map(([month, days]) => {
                    const monthReport = report.months.find((item) => item.month === month);
                    const transactionCount = monthReport?.transactionCount ?? 0;
                    const activityLevel = getActivityLevel(transactionCount);
                    return (
                      <details className="report-daily-month" key={month} open={month === latestReportMonth}>
                        <summary>
                          <strong>{formatMonth(month)}</strong>
                          <span className="report-month-range">{days[0].date.slice(-2)}–{days[days.length - 1].date.slice(-2)}</span>
                          <span
                            className={`report-month-count report-month-count-${activityLevel}`}
                            aria-label={`${transactionCount} successful ${transactionCount === 1 ? "transaction" : "transactions"}, ${activityLevel} activity`}
                            title={`${transactionCount} successful ${transactionCount === 1 ? "transaction" : "transactions"} · ${activityLevel} activity`}
                          >
                            {transactionCount} {transactionCount === 1 ? "transaction" : "transactions"}
                          </span>
                        </summary>
                        <div className="report-daily-table-wrapper">
                          <table className="report-daily-table">
                            <thead>
                              <tr><th scope="col">Date</th><th scope="col">Income</th><th scope="col">Expenses</th><th scope="col">Transfers</th></tr>
                            </thead>
                            <tbody>
                              {days.map((day) => (
                                <tr key={day.date}>
                                  <th scope="row">{Number(day.date.slice(-2))}</th>
                                  <td>{formatCurrency(day.income)}</td>
                                  <td>{formatCurrency(day.expense)}</td>
                                  <td>{formatCurrency(day.transfer)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    );
                  })}
                </div>
              </section>
            )}
            <p className="report-note">Totals include successful transactions from {report.period.startDate} through {report.period.endDate}. Transfers are shown separately and deducted from net balance.</p>
            <div className="metric-grid report-metrics">
              <article className="metric-card"><p>Income</p><strong>{formatCurrency(report.totals.income)}</strong></article>
              <article className="metric-card"><p>Expenses</p><strong>{formatCurrency(report.totals.expense)}</strong></article>
              <article className="metric-card"><p>Transfers</p><strong>{formatCurrency(report.totals.transfer)}</strong></article>
              <article className="metric-card"><p>Net balance</p><strong>{formatCurrency(report.totals.net)}</strong></article>
            </div>

            <div className="report-chart-grid">
              <section className="report-panel">
                <header><div><h2>Monthly cash flow</h2><p>Income, expenses, and transfers</p></div></header>
                <div className="report-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.months} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} />
                      <YAxis tickFormatter={(value: number) => `₹${Number(value).toLocaleString("en-IN")}`} width={72} />
                      <Tooltip formatter={(value) => formatCurrency(String(value ?? 0))} />
                      <Legend />
                      <Bar dataKey="income" name="Income" fill="#059669" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="expense" name="Expenses" fill="#e11d48" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="transfer" name="Transfers" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="report-panel">
                <header><div><h2>Spending by category</h2><p>Successful expenses for {report.period.startDate} through {report.period.endDate}</p></div></header>
                {report.categories.length > 0 ? (
                  <div className="report-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={report.categories.map((category) => ({ ...category, value: Number(category.amount) }))}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={58}
                          outerRadius={96}
                          paddingAngle={2}
                        >
                          {report.categories.map((category, index) => (
                            <Cell key={category.name} fill={chartColors[index % chartColors.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value) => formatCurrency(String(value ?? 0))} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="report-empty">No successful expenses recorded for this year.</div>
                )}
              </section>
            </div>
            <div className="report-breakdown-grid">
              <section className="report-panel">
                <header><div><h2>Spending by person</h2><p>Expense totals grouped by recorded recipient</p></div></header>
                {report.contacts.length ? <div className="report-breakdown-list">{report.contacts.map((item) => (
                  <div key={item.name}><span><strong>{item.name}</strong><small>{item.count} {item.count === 1 ? "expense" : "expenses"}</small></span><strong>{formatCurrency(item.amount)}</strong></div>
                ))}</div> : <div className="report-empty">No person-linked expenses in this period.</div>}
              </section>
              <section className="report-panel">
                <header><div><h2>Spending by payment method</h2><p>Successful expenses by payment channel</p></div></header>
                {report.paymentMethods.length ? <div className="report-breakdown-list">{report.paymentMethods.map((item) => (
                  <div key={item.name}><span><strong>{item.name.replaceAll("_", " ")}</strong><small>{item.count} {item.count === 1 ? "expense" : "expenses"}</small></span><strong>{formatCurrency(item.amount)}</strong></div>
                ))}</div> : <div className="report-empty">No expenses in this period.</div>}
              </section>
            </div>
          </>
        )}

        <section className="report-card">
          <div className="report-icon" aria-hidden="true">CSV</div>
          <div>
            <p className="eyebrow">Data export</p>
            <h2>{rangeMode === "custom" ? `${rangeStart} to ${rangeEnd} report` : `${year ?? "Yearly"} transaction report`}</h2>
            <p>Download transaction dates, amounts, categories, payment methods, references, and notes for the selected period.</p>
          </div>
          <button className="header-action" onClick={() => void downloadCsv()} disabled={downloading || year === null}>
            {downloading ? "Preparing report..." : "Download CSV"}
          </button>
        </section>
      </section>
    </main>
  );
}
