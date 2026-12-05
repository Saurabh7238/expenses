"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function PwaRegister() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        setStatus("Offline support could not be started in this browser.");
      });
    }

    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setStatus("Ledger is installed.");
    };
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function installApp() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setStatus("Ledger is being installed.");
    } catch {
      setStatus("The install prompt could not be opened. Use your browser menu to install Ledger.");
    } finally {
      setInstallPrompt(null);
    }
  }

  if (!installPrompt && !status) return null;
  return (
    <aside className="pwa-prompt" aria-live="polite">
      {installPrompt ? (
        <>
          <span>Install Ledger for quick, app-like access.</span>
          <button type="button" className="header-action" onClick={() => void installApp()}>Install app</button>
          <button type="button" className="pwa-dismiss" onClick={() => setInstallPrompt(null)} aria-label="Dismiss install prompt">×</button>
        </>
      ) : <span>{status}</span>}
    </aside>
  );
}
