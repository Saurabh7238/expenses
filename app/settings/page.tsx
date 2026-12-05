"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import AppSidebar from "@/components/app-sidebar";
import NotificationPopup from "@/components/notification-popup";
import { decryptBackup, encryptBackup } from "@/app/settings/backup-crypto";

export default function SettingsPage() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [working, setWorking] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState<boolean | null>(null);
  const [twoFactorPassword, setTwoFactorPassword] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorSetup, setTwoFactorSetup] = useState<{ secret: string; authenticatorUri: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/settings/two-factor")
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error ?? "Could not load security settings.");
        if (active) setTwoFactorEnabled(body.enabled);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load security settings.");
      });
    return () => { active = false; };
  }, []);

  async function beginTwoFactorEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/settings/two-factor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: twoFactorPassword }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not start two-factor enrollment.");
      setTwoFactorSetup({ secret: body.secret, authenticatorUri: body.authenticatorUri });
      setTwoFactorPassword("");
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : "Could not start two-factor enrollment.");
    } finally {
      setWorking(false);
    }
  }

  async function confirmTwoFactorEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/settings/two-factor/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: twoFactorCode }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not verify the authenticator code.");
      setTwoFactorEnabled(true);
      setTwoFactorSetup(null);
      setTwoFactorCode("");
      setRecoveryCodes(body.recoveryCodes);
      setNotice("Two-factor authentication is enabled. Save these recovery codes now; they will not be shown again.");
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Could not verify the authenticator code.");
    } finally {
      setWorking(false);
    }
  }

  async function disableTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/settings/two-factor", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: twoFactorPassword, code: twoFactorCode }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not disable two-factor authentication.");
      setTwoFactorEnabled(false);
      setTwoFactorPassword("");
      setTwoFactorCode("");
      setRecoveryCodes([]);
      setNotice("Two-factor authentication has been disabled.");
    } catch (disableError) {
      setError(disableError instanceof Error ? disableError.message : "Could not disable two-factor authentication.");
    } finally {
      setWorking(false);
    }
  }

  function cancelTwoFactorEnrollment() {
    setTwoFactorSetup(null);
    setTwoFactorCode("");
    setError("");
  }

  async function downloadBackup() {
    const passphrase = window.prompt("Choose a strong passphrase for this encrypted backup (at least 12 characters). It is never sent to the server.");
    if (passphrase === null) return;
    if (passphrase.length < 12) {
      setError("Use a passphrase with at least 12 characters.");
      return;
    }
    const confirmation = window.prompt("Enter the same passphrase again to confirm.");
    if (confirmation === null) return;
    if (confirmation !== passphrase) {
      setError("The passphrases do not match.");
      return;
    }
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/backup");
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Could not download your backup.");
      }
      const backupText = await response.text();
      const encryptedText = await encryptBackup(backupText, passphrase);
      const blob = new Blob([encryptedText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ledger-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Your encrypted account backup has been downloaded. Keep the passphrase separately; it cannot be recovered.");
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Could not download your backup.");
    } finally {
      setWorking(false);
    }
  }

  function chooseBackup(event: ChangeEvent<HTMLInputElement>) {
    setError("");
    setNotice("");
    const file = event.target.files?.[0] ?? null;
    if (file && file.size > 14 * 1024 * 1024) {
      setBackupFile(null);
      event.target.value = "";
      setError("Backup file must be 14 MB or smaller.");
      return;
    }
    setBackupFile(file);
  }

  async function restoreBackup() {
    if (!backupFile) return;
    const confirmed = window.confirm(
      "Restore this backup by merging its records into your account? Existing records will not be deleted. Receipt image files and account credentials are not included.",
    );
    if (!confirmed) return;

    setWorking(true);
    setError("");
    setNotice("");
    try {
      let payload = await backupFile.text();
      try {
        const parsed: unknown = JSON.parse(payload);
        if (
          typeof parsed === "object" &&
          parsed !== null &&
          "format" in parsed &&
          parsed.format === "ledger-encrypted-backup"
        ) {
          const passphrase = window.prompt("Enter the passphrase used to encrypt this backup.");
          if (passphrase === null) return;
          payload = await decryptBackup(payload, passphrase);
        }
      } catch {
        throw new Error("Could not decrypt this backup. Check the passphrase and try again.");
      }
      const response = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? "Could not restore this backup.");
      const counts = body.counts;
      setNotice(
        `Restore complete: ${counts.transactionsAdded} new transactions, ${counts.contactsAdded} new contacts, ${counts.categoriesMerged} categories, ${counts.budgetsMerged} budgets, and ${counts.recurringMerged} new recurring schedules.`,
      );
      setBackupFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "Could not restore this backup.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <main className="app-shell">
      <AppSidebar />
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">Preferences</p><h1>Settings</h1></div></header>
        <p className="settings-intro">Manage account security and review how Ledger handles email and receipt storage.</p>
        <div className="settings-grid">
          <article>
            <span className="settings-label">Account</span>
            <h2>Security</h2>
            <p>Password reset links are sent to the email address on your account.</p>
            <Link href="/forgot-password">Reset password</Link>
          </article>
          <article>
            <span className="settings-label">Server managed</span>
            <h2>Email delivery</h2>
            <p>Email delivery is configured by the administrator through private server environment settings.</p>
          </article>
          <article>
            <span className="settings-label">Private storage</span>
            <h2>Receipt storage</h2>
            <p>Receipt files are stored separately and can only be opened by the account that uploaded them.</p>
          </article>
        </div>
        <section className="security-panel" aria-labelledby="two-factor-heading">
          <div className="security-panel-heading">
            <div><span className="settings-label">Sign-in protection</span><h2 id="two-factor-heading">Authenticator app</h2></div>
            <span className={`security-status ${twoFactorEnabled ? "enabled" : ""}`}>
              {twoFactorEnabled === null ? "Checking..." : twoFactorEnabled ? "Enabled" : "Not enabled"}
            </span>
          </div>
          <p>Use a time-based code from an authenticator app when signing in. Your authenticator secret is encrypted in the database.</p>
          {twoFactorEnabled === false && !twoFactorSetup && (
            <form className="security-form" onSubmit={(event) => void beginTwoFactorEnrollment(event)}>
              <label>Current password<input type="password" autoComplete="current-password" value={twoFactorPassword} onChange={(event) => setTwoFactorPassword(event.target.value)} minLength={8} required /></label>
              <button type="submit" className="header-action" disabled={working || twoFactorEnabled === null}>Set up authenticator</button>
            </form>
          )}
          {twoFactorSetup && (
            <div className="two-factor-setup">
              <p>In your authenticator app, add an account using this setup key:</p>
              <code className="two-factor-secret">{twoFactorSetup.secret}</code>
              <details><summary>Manual setup details</summary><code className="two-factor-uri">{twoFactorSetup.authenticatorUri}</code></details>
              <form className="security-form" onSubmit={(event) => void confirmTwoFactorEnrollment(event)}>
                <label>6-digit authenticator code<input type="text" inputMode="numeric" autoComplete="one-time-code" value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value)} maxLength={6} required /></label>
                <button type="submit" className="header-action" disabled={working}>{working ? "Verifying..." : "Verify and enable"}</button>
                <button type="button" className="secondary-action" onClick={cancelTwoFactorEnrollment} disabled={working}>Cancel setup</button>
              </form>
            </div>
          )}
          {twoFactorEnabled && (
            <form className="security-form" onSubmit={(event) => void disableTwoFactor(event)}>
              <label>Current password<input type="password" autoComplete="current-password" value={twoFactorPassword} onChange={(event) => setTwoFactorPassword(event.target.value)} minLength={8} required /></label>
              <label>Authenticator code<input type="text" inputMode="numeric" autoComplete="one-time-code" value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value)} maxLength={6} required /></label>
              <button type="submit" className="danger-action" disabled={working}>Disable two-factor</button>
            </form>
          )}
          {recoveryCodes.length > 0 && (
            <div className="recovery-codes">
              <strong>One-time recovery codes</strong>
              <p>Store these somewhere private. Each code can be used once if you lose access to your authenticator.</p>
              <code>{recoveryCodes.join("  ·  ")}</code>
            </div>
          )}
        </section>
        <section className="backup-panel" aria-labelledby="backup-heading">
          <div>
            <span className="settings-label">Your data</span>
            <h2 id="backup-heading">Backup and restore</h2>
            <p>
              Download transactions, contacts, categories, budgets, and recurring schedules as a passphrase-encrypted JSON file.
              Restore decrypts in this browser, merges data, and skips transactions already imported from that backup.
            </p>
            <p className="backup-warning">
              Your passphrase never leaves this browser and cannot be recovered. Receipt image files, account credentials, and login details are not included.
            </p>
          </div>
          <div className="backup-actions">
            <button type="button" className="header-action" onClick={() => void downloadBackup()} disabled={working}>
              Download backup
            </button>
            <label className="backup-file">
              Choose backup file
              <input ref={fileInput} type="file" accept=".json,application/json" onChange={chooseBackup} disabled={working} />
            </label>
            {backupFile && <span className="muted backup-filename">{backupFile.name}</span>}
            <button type="button" className="secondary-action" onClick={() => void restoreBackup()} disabled={working || !backupFile}>
              {working ? "Working..." : "Restore backup"}
            </button>
          </div>
        </section>
        {error && <NotificationPopup message={error} onClose={() => setError("")} />}
        {notice && <p className="form-notice" role="status">{notice}</p>}
      </section>
    </main>
  );
}
