"use client";

import { ChangeEvent, useState } from "react";
import Link from "next/link";
import AppSidebar from "@/components/app-sidebar";
import { transactionImportRowSchema } from "@/server/validation/transaction";
import NotificationPopup from "@/components/notification-popup";

type ImportTransaction = ReturnType<typeof transactionImportRowSchema.parse>;
type ImportRow = { rowNumber: number; transaction: ImportTransaction };
type RowError = { rowNumber: number; message: string };

const aliases: Record<string, keyof ImportTransaction> = {
  date: "transactionDate",
  "transaction date": "transactionDate",
  transactiondate: "transactionDate",
  person: "personName",
  name: "personName",
  "person name": "personName",
  personname: "personName",
  type: "transactionType",
  "transaction type": "transactionType",
  transactiontype: "transactionType",
  amount: "amount",
  category: "categoryName",
  "category name": "categoryName",
  categoryname: "categoryName",
  status: "status",
  method: "paymentMethod",
  "payment method": "paymentMethod",
  paymentmethod: "paymentMethod",
  time: "transactionTime",
  "transaction time": "transactionTime",
  transactiontime: "transactionTime",
  reference: "referenceNumber",
  "reference number": "referenceNumber",
  referencenumber: "referenceNumber",
  utr: "referenceNumber",
  application: "paymentApplication",
  "payment application": "paymentApplication",
  paymentapplication: "paymentApplication",
  bank: "bankName",
  "bank name": "bankName",
  bankname: "bankName",
  description: "description",
  note: "description",
  mobile: "mobileNumber",
  "mobile number": "mobileNumber",
  mobilenumber: "mobileNumber",
  email: "email",
};

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell.replace(/\r$/, ""));
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
      if (rows.length > 1001) throw new Error("CSV may contain at most 1,000 transactions.");
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(cell.replace(/\r$/, ""));
  if (row.some((value) => value.trim())) rows.push(row);
  if (rows.length < 2) throw new Error("CSV needs a header row and at least one transaction.");
  if (rows[0].length > 30 || rows.some((item) => item.length > 30)) {
    throw new Error("CSV may contain at most 30 columns.");
  }
  if (rows.length > 1001) throw new Error("CSV may contain at most 1,000 transactions.");
  return rows;
}

function parseDate(value: string) {
  const normalized = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
  const dayFirst = normalized.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!dayFirst) return normalized;
  return `${dayFirst[3]}-${dayFirst[2].padStart(2, "0")}-${dayFirst[1].padStart(2, "0")}`;
}

function normalizeValue(field: keyof ImportTransaction, value: string) {
  const trimmed = value.trim();
  if (field === "amount") return trimmed.replace(/^(?:INR|Rs\.?)\s*/i, "").replace(/[₹,\s]/g, "");
  if (field === "transactionDate") return parseDate(trimmed);
  if (field === "transactionType" || field === "paymentMethod" || field === "status") {
    return trimmed.toLowerCase().replace(/[\s-]+/g, "_");
  }
  return trimmed;
}

function makeRows(csv: string) {
  const parsedRows = parseCsv(csv.replace(/^\uFEFF/, ""));
  const fields = parsedRows[0].map((header) => aliases[header.trim().toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().replace(/\s+/g, " ")]);
  if (!fields.includes("transactionDate") || !fields.includes("amount")) {
    throw new Error("CSV must include Date and Amount columns.");
  }

  const rows: ImportRow[] = [];
  const errors: RowError[] = [];
  for (let index = 1; index < parsedRows.length; index += 1) {
    const values = parsedRows[index];
    if (!values.some((value) => value.trim())) continue;
    const record: Record<string, string> = {};
    fields.forEach((field, column) => {
      if (field) record[field] = normalizeValue(field, values[column] ?? "");
    });
    const parsed = transactionImportRowSchema.safeParse({
      personName: record.personName ?? "",
      mobileNumber: record.mobileNumber ?? "",
      email: record.email ?? "",
      amount: record.amount ?? "",
      transactionType: record.transactionType || "expense",
      categoryName: record.categoryName || "Other",
      paymentMethod: record.paymentMethod || "other",
      status: record.status || "pending",
      transactionDate: record.transactionDate ?? "",
      transactionTime: record.transactionTime ?? "",
      referenceNumber: record.referenceNumber ?? "",
      paymentApplication: record.paymentApplication ?? "",
      bankName: record.bankName ?? "",
      description: record.description ?? "",
    });
    if (!parsed.success) {
      errors.push({
        rowNumber: index + 1,
        message: parsed.error.issues.map((issue) => `${issue.path.join(".") || "row"}: ${issue.message}`).join("; "),
      });
      continue;
    }
    const date = new Date(`${parsed.data.transactionDate}T00:00:00.000Z`);
    const [year, month, day] = parsed.data.transactionDate.split("-").map(Number);
    if (
      Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      errors.push({ rowNumber: index + 1, message: "transactionDate: Enter a real calendar date." });
      continue;
    }
    rows.push({ rowNumber: index + 1, transaction: parsed.data });
  }
  return { rows, errors };
}

function csvEscape(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

export default function ImportTransactionsPage() {
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [duplicateRows, setDuplicateRows] = useState<number[]>([]);
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(false);
  const [showRowErrors, setShowRowErrors] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [lastBatchId, setLastBatchId] = useState("");
  const [confirmDuplicates, setConfirmDuplicates] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setRows([]);
    setRowErrors([]);
    setDuplicateRows([]);
    setShowDuplicateWarning(false);
    setShowRowErrors(false);
    setConfirmDuplicates(false);
    setLastBatchId("");
    setError("");
    setNotice("");
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("CSV file must be 2 MB or smaller.");
      event.target.value = "";
      return;
    }

    try {
      const parsed = makeRows(await file.text());
      setRows(parsed.rows);
      setRowErrors(parsed.errors);
      setShowRowErrors(parsed.errors.length > 0);
      if (parsed.rows.length === 0) {
        setError("No valid transaction rows to preview. Fix the listed CSV errors and upload it again.");
        return;
      }
      setLoadingPreview(true);
      const nextBatchId = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
      const response = await fetch("/api/transactions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase: "preview", rows: parsed.rows }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not check for duplicate transactions.");
      setBatchId(nextBatchId);
      setDuplicateRows(body.duplicateRows);
      setShowDuplicateWarning(body.duplicateRows.length > 0);
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "Could not read this CSV file.");
    } finally {
      setLoadingPreview(false);
    }
  }

  async function importRows() {
    if (!batchId || rows.length === 0) return;
    setImporting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/transactions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase: "commit", batchId, rows, confirmDuplicates }),
      });
      const body = await response.json().catch(() => null);
      if (response.status === 409) {
        setDuplicateRows(body?.duplicateRows ?? []);
        setShowDuplicateWarning(true);
        setError(body?.error ?? "Some rows may duplicate existing transactions.");
        return;
      }
      if (!response.ok) throw new Error(body?.error ?? "Could not import transactions.");
      setLastBatchId(body.batchId);
      setRows([]);
      setNotice(`${body.importedCount} transaction${body.importedCount === 1 ? "" : "s"} imported. You can undo this batch from here.`);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "Could not import transactions.");
    } finally {
      setImporting(false);
    }
  }

  async function undoImport() {
    if (!lastBatchId || !window.confirm("Undo this import? Its transactions will be soft-deleted; other records will not be changed.")) return;
    setImporting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/transactions/import/${lastBatchId}`, { method: "DELETE" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not undo this import.");
      setLastBatchId("");
      setNotice(`${body.deletedCount} imported transaction${body.deletedCount === 1 ? "" : "s"} moved to deleted records.`);
    } catch (undoError) {
      setError(undoError instanceof Error ? undoError.message : "Could not undo this import.");
    } finally {
      setImporting(false);
    }
  }

  function downloadTemplate() {
    const headers = ["Date", "Person", "Type", "Amount", "Category", "Status", "Method", "Time", "Reference", "Application", "Bank", "Description", "Mobile", "Email"];
    const blob = new Blob([`${headers.map(csvEscape).join(",")}\r\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ledger-transactions-template.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const duplicateSet = new Set(duplicateRows);

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace transaction-workspace">
        <header className="workspace-header">
          <div><p className="eyebrow">Transaction tools</p><h1>Import CSV</h1></div>
          <Link className="secondary-action" href="/transactions">Back to transactions</Link>
        </header>
        <p className="import-explainer">Import up to 1,000 transactions at a time. Preview and check duplicate warnings before saving; imported batches can be undone.</p>
        <div className="import-panel">
          <label>Choose a CSV file<input type="file" accept=".csv,text/csv" onChange={(event) => void selectFile(event)} /></label>
          <button type="button" className="secondary-action" onClick={downloadTemplate}>Download CSV template</button>
        </div>
        {error && !showDuplicateWarning && !showRowErrors && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}
        {loadingPreview && <p className="muted" role="status">Checking existing transactions for possible duplicates...</p>}
        {(showRowErrors || showDuplicateWarning) && (
          <NotificationPopup
            kind="warning"
            title={showDuplicateWarning ? "Review CSV warnings" : "CSV rows need correction"}
            message={error || [
              showDuplicateWarning ? `${duplicateRows.length} row${duplicateRows.length === 1 ? "" : "s"} may already exist.` : "",
              showRowErrors ? `${rowErrors.length} row${rowErrors.length === 1 ? "" : "s"} will not be imported.` : "",
            ].filter(Boolean).join(" ")}
            onClose={() => { setShowRowErrors(false); setShowDuplicateWarning(false); setError(""); }}
          >
            {showRowErrors && rowErrors.length > 0 && (
              <div className="import-errors">
                {rowErrors.slice(0, 20).map((item) => <p key={item.rowNumber}>Row {item.rowNumber}: {item.message}</p>)}
                {rowErrors.length > 20 && <p>Showing the first 20 errors.</p>}
              </div>
            )}
            {showDuplicateWarning && (
              <div className="duplicate-warning">
                <p>Possible matches are based on transaction date and amount or reference number. Review them before continuing.</p>
                <label className="import-confirm">
                  <input type="checkbox" checked={confirmDuplicates} onChange={(event) => setConfirmDuplicates(event.target.checked)} />
                  I checked the warnings and want to import these rows anyway.
                </label>
                <button type="button" className="secondary-action" onClick={() => { setShowDuplicateWarning(false); setShowRowErrors(false); setError(""); }}>
                  Review import
                </button>
              </div>
            )}
          </NotificationPopup>
        )}
        {rows.length > 0 && (
          <section className="import-preview">
            <header><h2>Preview ({rows.length} valid rows)</h2><span>{rowErrors.length} skipped</span></header>
            <div className="import-preview-table">
              {rows.map(({ rowNumber, transaction }) => (
                <article key={rowNumber} className={duplicateSet.has(rowNumber) ? "possible-duplicate" : ""}>
                  <span>Row {rowNumber}{duplicateSet.has(rowNumber) ? " · Possible duplicate" : ""}</span>
                  <strong>{transaction.personName || transaction.categoryName}</strong>
                  <span>{transaction.transactionDate} · {transaction.transactionType} · {transaction.categoryName}</span>
                  <strong>₹{Number(transaction.amount).toFixed(2)}</strong>
                </article>
              ))}
            </div>
            <button type="button" className="header-action" onClick={() => void importRows()} disabled={importing || loadingPreview || (duplicateRows.length > 0 && !confirmDuplicates)}>
              {importing ? "Importing..." : `Import ${rows.length} valid transactions`}
            </button>
          </section>
        )}
        {lastBatchId && <button type="button" className="danger-action import-undo" onClick={() => void undoImport()} disabled={importing}>Undo last import</button>}
      </section>
    </main>
  );
}
