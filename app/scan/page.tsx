"use client";

import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { createWorker } from "tesseract.js";
import AppSidebar from "@/components/app-sidebar";
import { transactionSchema } from "@/server/validation/transaction";
import { TRANSACTION_CATEGORIES } from "@/lib/transaction-categories";
import NotificationPopup from "@/components/notification-popup";

type Draft = {
  amount: string;
  transactionDate: string;
  transactionTime: string;
  personName: string;
  transactionType: "" | "income" | "expense" | "transfer";
  status: "" | "success" | "pending" | "failed" | "refunded";
  paymentMethod: "" | "upi" | "bank_transfer" | "cash" | "card" | "other";
  bankName: string;
  referenceNumber: string;
  paymentApplication: string;
  categoryName: string;
  description: string;
};

type Duplicate = { personName?: string; amount?: { $numberDecimal?: string } | string; transactionDate?: string };
type LinkedContact = { id: string; name: string; mobileNumber: string; email: string };

const emptyDraft: Draft = {
  amount: "",
  transactionDate: "",
  transactionTime: "",
  personName: "",
  transactionType: "transfer",
  status: "success",
  paymentMethod: "",
  bankName: "",
  referenceNumber: "",
  paymentApplication: "",
  categoryName: "Other",
  description: "",
};

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const SHARE_DB_NAME = "ledger-share-target";
const SHARE_STORE_NAME = "receipts";
const BANK_OPTIONS = [
  { value: "Union Bank of India", label: "Union Bank of India" },
  { value: "State Bank of India", label: "SBI (State Bank of India)" },
  { value: "Central Bank of India", label: "Central Bank of India" },
];
type UploadedReceipt = {
  provider: "gridfs";
  url: string;
  storageKey: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  fileSize: number;
};

function takeSharedReceipt(id: string): Promise<File | null> {
  return new Promise((resolve, reject) => {
    const openRequest = indexedDB.open(SHARE_DB_NAME, 1);
    openRequest.onupgradeneeded = () => {
      openRequest.result.createObjectStore(SHARE_STORE_NAME, { keyPath: "id" });
    };
    openRequest.onerror = () => reject(openRequest.error);
    openRequest.onsuccess = () => {
      const database = openRequest.result;
      const transaction = database.transaction(SHARE_STORE_NAME, "readwrite");
      const store = transaction.objectStore(SHARE_STORE_NAME);
      const getRequest = store.get(id);
      let file: File | null = null;
      getRequest.onsuccess = () => {
        const record = getRequest.result as { file?: Blob; name?: string; type?: string; createdAt?: number } | undefined;
        if (record?.file instanceof Blob) {
          file = record.file instanceof File
            ? record.file
            : new File([record.file], record.name || "shared-receipt", {
              type: record.type || record.file.type,
              lastModified: record.createdAt,
            });
        }
        store.delete(id);
      };
      transaction.oncomplete = () => {
        database.close();
        resolve(file);
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error);
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });
}

async function validateImage(file: File) {
  if (file.size > MAX_FILE_SIZE) throw new Error("Image must be 4 MB or smaller to save with a transaction.");

  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const webp =
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  if (!jpeg && !png && !webp) {
    throw new Error("That file is not a supported JPEG, PNG, or WEBP image.");
  }
}

function extractCounterpartyName(text: string, type: Draft["transactionType"]): string | undefined {
  const outgoingLabels = [
    /\b(?:paid|sent|transferred|payment)\s+to\b/i,
    /\b(?:recipient|receiver|beneficiary|payee|merchant)\b\s*[:：-]?/i,
    /^\s*to(?:\s*[:：-]\s*|\s+)/i,
  ];
  const incomingLabels = [
    /\b(?:received|credited)\s+from\b/i,
    /\bcredited\s+by\b/i,
    /\b(?:paid|sent|transferred)\s+by\b/i,
    /\b(?:sender|payer)\b\s*[:：-]?/i,
    /^\s*from(?:\s*[:：-]\s*|\s+)/i,
  ];
  const labels = type === "income"
    ? incomingLabels
    : type === "expense"
      ? outgoingLabels
      : [...outgoingLabels, ...incomingLabels];
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  for (const label of labels) {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const match = label.exec(line);
      if (!match || match.index === undefined) continue;

      const inlineName = line.slice(match.index + match[0].length).replace(/^[\s:：-]+/, "");
      const possibleNames = [inlineName, ...lines.slice(index + 1, index + 4)];
      for (const possibleName of possibleNames) {
        const name = possibleName
          .replace(/^(?:name|recipient|beneficiary|payee)\s*[:：-]\s*/i, "")
          .replace(/\s*(?:\||·|•).*$/u, "")
          .replace(/\b(?:upi\s*id|vpa|utr|transaction\s*id|reference)\b[\s\S]*$/i, "")
          .replace(/\s+(?:success(?:ful)?|pending|failed|completed)\s*$/i, "")
          .replace(/(?:^|\s)(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*$/u, "")
          .replace(/\s*(?:₹|rs\.?|inr)\s*$/i, "")
          .replace(/\s+[xX*•]?\d[\d\s()\-]{5,}$/u, "")
          .trim()
          .replace(/^[\s,.:;–—-]+|[\s,.:;–—-]+$/gu, "");
        if (
          name.length >= 2 &&
          name.length <= 200 &&
          /\p{L}/u.test(name) &&
          !name.includes("@") &&
          !/^(?:₹|rs\.?|inr|upi|utr|transaction|payment|status|date|time|bank|account|phone|mobile|success|successful|failed|pending|completed)\b/i.test(name)
        ) {
          return name;
        }
      }
    }
  }
  return undefined;
}

function extractReferenceNumber(text: string): string | undefined {
  const label = /\b(?:UTR(?:\s*(?:no\.?|number|id))?|RRN(?:\s*(?:no\.?|number))?|UPI\s*(?:ref(?:erence)?\.?\s*(?:id|no\.?|number)?|(?:transaction|txn)\s*(?:id|no\.?|number|ref(?:erence)?)?)|(?:transaction|txn)\s*(?:id|no\.?|number)|reference\s*(?:id|no\.?|number)?|bank\s*ref(?:erence)?\s*(?:id|no\.?|number)?)\b/i;
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  for (let index = 0; index < lines.length; index += 1) {
    const match = label.exec(lines[index]);
    if (!match || match.index === undefined) continue;

    const inlineValue = lines[index].slice(match.index + match[0].length).replace(/^[\s:#=.-]+/, "");
    for (const candidate of [inlineValue, ...lines.slice(index + 1, index + 3)]) {
      const value = candidate.trim();
      if (/^\d[\d -]{7,34}\d$/.test(value)) {
        const compactValue = value.replace(/[\s-]/g, "");
        if (compactValue.length >= 8 && compactValue.length <= 30) return compactValue;
      }

      const identifier = value.match(/\b[A-Z0-9][A-Z0-9/-]{5,34}\b/i)?.[0];
      if (identifier && /\d/.test(identifier)) return identifier;
    }
  }
  return undefined;
}

function extractDraft(text: string): Partial<Draft> {
  const normalized = text.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ");
  const extracted: Partial<Draft> = {};

  if (/\b(paid\s+to|debited\s+from|sent\s+to|transferred\s+to)\b/i.test(normalized)) {
    extracted.transactionType = "expense";
  } else if (/\b(received\s+from|credited\s+to|money\s+received|credited\s+from|credited\s+by)\b/i.test(normalized)) {
    extracted.transactionType = "income";
  }
  const counterpartyName = extractCounterpartyName(normalized, extracted.transactionType ?? "");
  if (counterpartyName) extracted.personName = counterpartyName;

  const dateMatch =
    normalized.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/) ??
    normalized.match(/\b(\d{4})[/-](\d{1,2})[/-](\d{1,2})\b/);
  const namedDateMatch = normalized.match(
    /\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{4})\b/i,
  );
  if (dateMatch) {
    let year: number;
    let month: number;
    let day: number;
    if (dateMatch[1].length === 4) {
      year = Number(dateMatch[1]);
      month = Number(dateMatch[2]);
      day = Number(dateMatch[3]);
    } else {
      day = Number(dateMatch[1]);
      month = Number(dateMatch[2]);
      year = Number(dateMatch[3]);
      if (year < 100) year += year < 70 ? 2000 : 1900;
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      extracted.transactionDate = `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
    }
  } else if (namedDateMatch) {
    const monthIndex = new Date(`${namedDateMatch[2]} 1, 2000`).getMonth();
    const day = Number(namedDateMatch[1]);
    const year = Number(namedDateMatch[3]);
    const date = new Date(Date.UTC(year, monthIndex, day));
    if (date.getUTCMonth() === monthIndex && date.getUTCDate() === day) {
      extracted.transactionDate = `${year}-${(monthIndex + 1).toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
    }
  }

  const timeMatch = normalized.match(/\b(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)\b/i);
  if (timeMatch) {
    let hour = Number(timeMatch[1]) % 12;
    if (timeMatch[3].toUpperCase() === "PM") hour += 12;
    extracted.transactionTime = `${hour.toString().padStart(2, "0")}:${timeMatch[2]}`;
  } else {
    const twentyFourHourMatch = normalized.match(/\b([01]\d|2[0-3]):([0-5]\d)\b/);
    if (twentyFourHourMatch) extracted.transactionTime = `${twentyFourHourMatch[1]}:${twentyFourHourMatch[2]}`;
  }

  const referenceNumber = extractReferenceNumber(normalized);
  if (referenceNumber) extracted.referenceNumber = referenceNumber;

  const bankNameMatch = normalized.match(
    /\b(?:bank(?:ing)?\s+name)\s*[:\-]?\s*([^\r\n]+)|\bbank\s*[:\-]\s*([^\r\n]+)/i,
  );
  const bankName = (bankNameMatch?.[1] ?? bankNameMatch?.[2] ?? normalized.match(/\b(bank\s+of\s+[^\r\n]+)/i)?.[1])?.trim();
  if (bankName && bankName.length <= 100) extracted.bankName = bankName;

  if (/\b(refunded|refund successful)\b/i.test(normalized)) extracted.status = "refunded";
  else if (/\b(failed|failure|declined)\b/i.test(normalized)) extracted.status = "failed";
  else if (/\b(pending|processing)\b/i.test(normalized)) extracted.status = "pending";
  else if (/\b(successful|success|paid|payment complete|transaction complete)\b/i.test(normalized)) {
    extracted.status = "success";
  }

  if (/\bUPI\b/i.test(normalized)) extracted.paymentMethod = "upi";
  else if (/\b(cash|cash paid)\b/i.test(normalized)) extracted.paymentMethod = "cash";
  else if (/\b(visa|mastercard|credit card|debit card|card payment)\b/i.test(normalized)) {
    extracted.paymentMethod = "card";
  } else if (/\b(bank transfer|NEFT|RTGS|IMPS)\b/i.test(normalized)) {
    extracted.paymentMethod = "bank_transfer";
  }

  if (/\b(Google Pay|GPay)\b/i.test(normalized)) extracted.paymentApplication = "Google Pay";
  else if (/\bPhonePe\b/i.test(normalized)) extracted.paymentApplication = "PhonePe";
  else if (/\bPaytm\b/i.test(normalized)) extracted.paymentApplication = "Paytm";
  else if (/\bBHIM(?:\s+UPI)?\b/i.test(normalized)) extracted.paymentApplication = "BHIM";
  else if (/\bNavi\b/i.test(normalized)) extracted.paymentApplication = "Navi";
  else if (/\bAmazon\s+Pay\b/i.test(normalized)) extracted.paymentApplication = "Amazon Pay";
  else if (/\bCRED\b/i.test(normalized)) extracted.paymentApplication = "CRED";
  else if (/\bMobiKwik\b/i.test(normalized)) extracted.paymentApplication = "MobiKwik";
  else if (/\bAirtel\s+(?:Thanks|Payments)\b/i.test(normalized)) extracted.paymentApplication = "Airtel";
  else if (/\bWhatsApp\s+Pay\b/i.test(normalized)) extracted.paymentApplication = "WhatsApp Pay";
  if (extracted.paymentApplication && !extracted.paymentMethod) extracted.paymentMethod = "upi";

  return extracted;
}

function formatValidationIssues(issues: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }>) {
  return issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.map(String).join(".") : "transaction"}: ${issue.message}`)
    .join("; ");
}

function ScanPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const contactId = searchParams.get("contactId");
  const sharedReceiptId = searchParams.get("sharedReceipt");
  const shareError = searchParams.get("shareError");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectReceiptRef = useRef<((selected: File | null) => Promise<boolean>) | null>(null);
  const runOcrRef = useRef<((receipt: File | null) => Promise<void>) | null>(null);
  const sharedReceiptPromisesRef = useRef(new Map<string, Promise<File | null>>());
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [progress, setProgress] = useState("");
  const [processing, setProcessing] = useState(false);
  const [rawText, setRawText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [possibleDuplicates, setPossibleDuplicates] = useState<Duplicate[]>([]);
  const [uploadedReceipt, setUploadedReceipt] = useState<UploadedReceipt | null>(null);
  const [linkedContact, setLinkedContact] = useState<LinkedContact | null>(null);
  const [contactError, setContactError] = useState("");
  const activeContact = contactId && linkedContact?.id === contactId ? linkedContact : null;
  const contactNotReady = Boolean(contactId && !activeContact);
  const selectedBank = BANK_OPTIONS.some((bank) => bank.value === draft.bankName)
    ? draft.bankName
    : draft.bankName ? "other" : "";

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  useEffect(() => {
    let active = true;
    if (!contactId) return;
    void fetch(`/api/contacts/${encodeURIComponent(contactId)}`)
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error ?? "Could not load this contact.");
        if (!active) return;
        setLinkedContact(body.contact);
        setContactError("");
        setDraft((current) => ({ ...current, personName: body.contact.name }));
      })
      .catch((loadError: unknown) => {
        if (active) setContactError(loadError instanceof Error ? loadError.message : "Could not load this contact.");
      });
    return () => { active = false; };
  }, [contactId]);

  const setPreview = useCallback((selected: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = selected ? URL.createObjectURL(selected) : null;
    setPreviewUrl(previewRef.current);
  }, []);

  const selectReceipt = useCallback(async (selected: File | null) => {
    if (uploadedReceipt) {
      void fetch(`/api/receipts/${uploadedReceipt.storageKey}`, { method: "DELETE" })
        .then((response) => {
          if (!response.ok) console.warn("Could not clean up an unused receipt upload");
        })
        .catch(() => console.warn("Could not clean up an unused receipt upload"));
      setUploadedReceipt(null);
    }
    setError("");
    setDraft({ ...emptyDraft, personName: activeContact?.name ?? "" });
    setRawText("");
    setConfidence(null);
    setPossibleDuplicates([]);
    if (!selected) {
      setFile(null);
      setPreview(null);
      return false;
    }
    try {
      await validateImage(selected);
      setFile(selected);
      setPreview(selected);
      return true;
    } catch (validationError) {
      setFile(null);
      setPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setError(validationError instanceof Error ? validationError.message : "Could not read this file.");
      return false;
    }
  }, [activeContact?.name, setPreview, uploadedReceipt]);

  useEffect(() => {
    selectReceiptRef.current = selectReceipt;
  }, [selectReceipt]);

  async function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    await selectReceipt(event.target.files?.[0] ?? null);
  }

  const runOcr = useCallback(async (receipt: File | null = file) => {
    if (!receipt) return;
    setError("");
    setProcessing(true);
    setProgress("Starting OCR...");

    try {
      const worker = await createWorker("eng+hin", undefined, {
        logger: (message) => {
          if (message.status === "recognizing text") {
            setProgress(`Reading text: ${Math.round(message.progress * 100)}%`);
          } else {
            setProgress(message.status);
          }
        },
      });

      try {
        const result = await worker.recognize(receipt);
        const text = result.data.text.trim();
        setRawText(text);
        setConfidence(Math.round(result.data.confidence));
        setDraft((current) => ({
          ...current,
          ...extractDraft(text),
          ...(activeContact ? { personName: activeContact.name } : {}),
        }));
        if (!text) setError("No readable text was found. Try a clearer, uncropped image.");
        else setProgress("Extraction ready. Review every field before saving.");
      } finally {
        await worker.terminate();
      }
    } catch {
      setProgress("");
      setError("OCR could not start. Check your internet connection so the English/Hindi OCR data can load, then try again.");
    } finally {
      setProcessing(false);
    }
  }, [activeContact, file]);

  useEffect(() => {
    runOcrRef.current = runOcr;
  }, [runOcr]);

  useEffect(() => {
    if (shareError) {
      const message = shareError === "too-large"
        ? "The shared receipt is larger than 4 MB. Share a smaller image."
        : shareError === "missing"
          ? "No receipt image was included. Choose an image in the UPI app and share again."
          : "Could not receive that shared receipt. Please try sharing it again.";
      void Promise.resolve().then(() => setError(message));
      const url = new URL(window.location.href);
      url.searchParams.delete("shareError");
      window.history.replaceState(null, "", url);
    }
    if (!sharedReceiptId) return;

    let sharedReceiptPromise = sharedReceiptPromisesRef.current.get(sharedReceiptId);
    if (!sharedReceiptPromise) {
      sharedReceiptPromise = takeSharedReceipt(sharedReceiptId);
      sharedReceiptPromisesRef.current.set(sharedReceiptId, sharedReceiptPromise);
    }

    let active = true;
    void sharedReceiptPromise
      .then(async (sharedFile) => {
        if (!active) return;
        if (!sharedFile) {
          setError("The shared receipt could not be loaded. Please share it again.");
        } else {
          const accepted = await selectReceiptRef.current?.(sharedFile);
          if (active && accepted) await runOcrRef.current?.(sharedFile);
        }
        const url = new URL(window.location.href);
        url.searchParams.delete("sharedReceipt");
        window.history.replaceState(null, "", url);
      })
      .catch(() => {
        if (active) setError("Could not open the shared receipt. Please share it again.");
      });
    return () => { active = false; };
  }, [sharedReceiptId, shareError]);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function saveTransaction(confirmDuplicate = false) {
    if (contactId && !activeContact) {
      setError(contactError || "Wait for the selected contact to load before saving.");
      return;
    }
    if (!file) {
      setError("Choose a receipt image before saving this scanned transaction.");
      return;
    }
    const idempotencyKey = crypto.randomUUID();
    const basePayload = transactionSchema.safeParse({
      ...draft,
      ...(activeContact ? { contactId: activeContact.id } : {}),
      idempotencyKey,
      confirmDuplicate,
      receipts: [],
    });
    if (!basePayload.success) {
      setError(`Review the transaction fields: ${formatValidationIssues(basePayload.error.issues)}`);
      return;
    }

    setSaving(true);
    setError("");
    setPossibleDuplicates([]);

    try {
      let receipt = uploadedReceipt;
      if (!receipt) {
        const uploadForm = new FormData();
        uploadForm.append("file", file);
        const uploadResponse = await fetch("/api/receipts/upload", {
          method: "POST",
          body: uploadForm,
        });
        const uploadBody = await uploadResponse.json().catch(() => null);
        if (!uploadResponse.ok || !uploadBody?.receipt) {
          setError(uploadBody?.error ?? "Could not save the receipt image.");
          return;
        }
        receipt = uploadBody.receipt as UploadedReceipt;
        setUploadedReceipt(receipt);
      }

      const requestPayload = transactionSchema.safeParse({
        ...basePayload.data,
        receipts: [{ storageKey: receipt.storageKey }],
      });
      if (!requestPayload.success) {
        setError(`Review the transaction fields: ${formatValidationIssues(requestPayload.error.issues)}`);
        return;
      }

      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestPayload.data),
      });
      const body = await response.json().catch(() => null);

      if (response.status === 409 && body?.possibleDuplicates) {
        setPossibleDuplicates(body.possibleDuplicates);
        setError("This may be a duplicate transaction. Confirm below if this is a legitimate repeat.");
        return;
      }
      if (!response.ok) {
        const fieldErrors = body?.fields as Record<string, string[]> | undefined;
        const detail = Array.isArray(body?.details)
          ? formatValidationIssues(body.details.map((item: { field: string; message: string }) => ({
            path: [item.field],
            message: item.message,
          })))
          : fieldErrors
            ? Object.entries(fieldErrors).map(([field, messages]) => `${field}: ${messages.join(", ")}`).join("; ")
            : "";
        setError(detail ? `${body?.error ?? "Invalid transaction details"} — ${detail}` : body?.error ?? "Could not save this transaction.");
        return;
      }

      router.push(activeContact ? `/contacts/${activeContact.id}` : "/transactions");
      router.refresh();
    } catch {
      setError("Could not reach the server. Your extracted draft is still here; try saving again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace transaction-workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">Receipt scanner</p>
            <h1>{activeContact ? `Scan for ${activeContact.name}` : "Scan receipt"}</h1>
          </div>
        </header>

        {contactNotReady && !contactError && <p className="scan-progress" role="status">Loading contact...</p>}
        {activeContact && (
          <p className="linked-contact-note">
            This receipt will be saved to <strong>{activeContact.name}</strong>&apos;s transaction history.
          </p>
        )}
        <div className="scan-drop">
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={onFileChange} disabled={contactNotReady} />
          <strong>{file?.name ?? "Choose a receipt or payment screenshot"}</strong>
          <span>JPEG, PNG, WEBP · Up to 4 MB · OCR runs in your browser</span>
          <span>On Android, install Ledger, then share a receipt image from your UPI app to open it here.</span>
          <button type="button" className="header-action" onClick={() => void runOcr()} disabled={!file || processing || contactNotReady}>
            {processing ? "Reading..." : "Extract details"}
          </button>
        </div>

        {progress && <p className="scan-progress" role="status">{progress}</p>}

        {rawText && (
          <>
            <p className="scan-confidence">OCR confidence: {confidence}% · Extracted text and fields may be incorrect; review before saving.</p>
            <div className="scan-results">
              <aside className="receipt-preview">
                {previewUrl && (
                  <Image
                    src={previewUrl}
                    alt="Receipt selected for this transaction"
                    width={1200}
                    height={1600}
                    unoptimized
                  />
                )}
                <div>
                  <strong>Receipt image</strong>
                  <p>{file?.name}</p>
                  <span>The original image will be saved with this transaction.</span>
                  {previewUrl && <a href={previewUrl} download={file?.name}>Download original</a>}
                </div>
              </aside>
              <form className="transaction-form scan-review-form" onSubmit={(event) => { event.preventDefault(); void saveTransaction(); }}>
              <fieldset>
                <legend>Review extracted transaction</legend>
                <label>Amount
                  <input
                    type="text"
                    value={draft.amount}
                    onFocus={(event) => event.currentTarget.select()}
                    onClick={(event) => event.currentTarget.select()}
                    onChange={(event) => update("amount", event.target.value)}
                    inputMode="decimal"
                    pattern="\d+(?:\.\d{1,2})?"
                    required
                  />
                  <small>Amount is not read by OCR. Enter it manually.</small>
                </label>
                <label>Transaction date<input value={draft.transactionDate} onChange={(event) => update("transactionDate", event.target.value)} type="date" required /></label>
                <label>Time<input value={draft.transactionTime} onChange={(event) => update("transactionTime", event.target.value)} type="time" /></label>
                <label>{activeContact ? "Contact" : "Sender / receiver"}<input value={draft.personName} onChange={(event) => update("personName", event.target.value)} maxLength={200} readOnly={Boolean(activeContact)} />
                  {!draft.personName && <small>Name was not clear in the receipt. Enter the sender or receiver manually.</small>}
                </label>
                <label>Transaction type
                  <select value={draft.transactionType} onChange={(event) => update("transactionType", event.target.value as Draft["transactionType"])} required>
                    <option value="">Select type</option><option value="income">Income</option><option value="expense">Expense</option><option value="transfer">Transfer</option>
                  </select>
                </label>
                <label>Category
                  <select value={draft.categoryName} onChange={(event) => update("categoryName", event.target.value)} required>
                    {TRANSACTION_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label>Status
                  <select value={draft.status} onChange={(event) => update("status", event.target.value as Draft["status"])} required>
                    <option value="">Select or verify status</option><option value="success">Success</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="refunded">Refunded</option>
                  </select>
                </label>
                <label>Payment method
                  <select value={draft.paymentMethod} onChange={(event) => update("paymentMethod", event.target.value as Draft["paymentMethod"])} required>
                    <option value="">Select method</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="card">Card</option><option value="other">Other</option>
                  </select>
                </label>
                <label>UTR / reference<input value={draft.referenceNumber} onChange={(event) => update("referenceNumber", event.target.value)} maxLength={200} />
                  {rawText && !draft.referenceNumber && <small>Reference was not clear in the receipt. Enter the UTR or transaction ID manually.</small>}
                </label>
                {(draft.transactionType === "expense" || draft.transactionType === "transfer") && (
                  <label>Bank
                    <select
                      value={selectedBank}
                      onChange={(event) => update("bankName", event.target.value === "other" ? "" : event.target.value)}
                    >
                      <option value="">Select bank (optional)</option>
                      {BANK_OPTIONS.map((bank) => <option key={bank.value} value={bank.value}>{bank.label}</option>)}
                      <option value="other">Other / enter manually</option>
                    </select>
                    {selectedBank === "other" && (
                      <input
                        value={draft.bankName ?? ""}
                        onChange={(event) => update("bankName", event.target.value)}
                        maxLength={100}
                        placeholder="Enter bank name"
                      />
                    )}
                  </label>
                )}
                <label>Payment application<input value={draft.paymentApplication} onChange={(event) => update("paymentApplication", event.target.value)} maxLength={100} /></label>
                <label className="full-field">Description
                  <textarea
                    value={draft.description}
                    onChange={(event) => update("description", event.target.value)}
                    maxLength={2000}
                    rows={3}
                    placeholder="Add a note about this transaction"
                  />
                </label>
              </fieldset>
              <button type="submit" className="header-action" disabled={saving}>
                {saving ? "Saving..." : "Confirm and save transaction"}
              </button>
              </form>
            </div>
            <details className="ocr-text">
              <summary>Show extracted text</summary>
              <pre>{rawText}</pre>
            </details>
          </>
        )}
      </section>
      {(error || contactError) && (
        <NotificationPopup
          kind={possibleDuplicates.length > 0 || contactError ? "warning" : "error"}
          title={possibleDuplicates.length > 0 ? "Possible duplicate transaction" : contactError ? "Contact unavailable" : undefined}
          message={error || contactError}
          onClose={() => { setError(""); setContactError(""); setPossibleDuplicates([]); }}
        >
          {possibleDuplicates.length > 0 && (
            <div className="duplicate-warning">
              <strong>Matching transaction records</strong>
              {possibleDuplicates.map((duplicate, index) => (
                <p key={`${duplicate.transactionDate}-${index}`}>
                  {duplicate.personName || "Unnamed transaction"} · ₹{typeof duplicate.amount === "string" ? duplicate.amount : duplicate.amount?.$numberDecimal ?? "0"} · {duplicate.transactionDate ? new Date(duplicate.transactionDate).toLocaleDateString() : ""}
                </p>
              ))}
              <button type="button" className="header-action" onClick={() => void saveTransaction(true)} disabled={saving}>
                {saving ? "Saving..." : "Save anyway — I verified this is separate"}
              </button>
            </div>
          )}
        </NotificationPopup>
      )}
    </main>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={<p className="muted">Loading receipt scanner...</p>}>
      <ScanPageContent />
    </Suspense>
  );
}
