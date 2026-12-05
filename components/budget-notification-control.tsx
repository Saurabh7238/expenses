"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";

type BudgetAlert = {
  categoryId: string;
  categoryName: string;
  amount: string;
  spent: string;
  percentage: number;
  level: "near" | "over";
};

const ENABLED_KEY = "ledger-budget-notifications-enabled";
const NOTIFIED_KEY = "ledger-budget-notification-keys";
const SETTING_CHANGE_EVENT = "ledger-budget-notification-setting-change";
const SERVER_SNAPSHOT = "default:false";

function getBrowserSnapshot() {
  if (!("Notification" in window)) return "unsupported:false";
  try {
    return `${Notification.permission}:${window.localStorage.getItem(ENABLED_KEY) === "true"}`;
  } catch {
    return `${Notification.permission}:storage-error`;
  }
}

function subscribeToBrowserSnapshot(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(SETTING_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SETTING_CHANGE_EVENT, onChange);
  };
}

function formatCurrency(value: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number(value));
}

export default function BudgetNotificationControl({
  month,
  alerts,
}: {
  month: string;
  alerts: BudgetAlert[];
}) {
  const router = useRouter();
  const snapshot = useSyncExternalStore(subscribeToBrowserSnapshot, getBrowserSnapshot, () => SERVER_SNAPSHOT);
  const [permission, enabledValue] = snapshot.split(":");
  const enabled = enabledValue === "true";
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!enabled || permission !== "granted" || alerts.length === 0) return;
    let active = true;

    async function showBudgetAlerts() {
      try {
        const savedKeys = window.localStorage.getItem(NOTIFIED_KEY) ?? "";
        const notified = new Set(savedKeys.split("\n").filter(Boolean));
        const registration = "serviceWorker" in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined;

        for (const alert of alerts) {
          if (!active) return;
          const key = `${month}:${alert.categoryId}:${alert.level}`;
          if (notified.has(key)) continue;

          const title = alert.level === "over" ? "Budget limit exceeded" : "Budget nearly reached";
          const body = `${alert.categoryName}: ${formatCurrency(alert.spent)} of ${formatCurrency(alert.amount)} (${alert.percentage}%).`;
          const options = {
            body,
            icon: "/icons/ledger-192.png",
            tag: key,
            data: { url: "/budgets" },
          };

          if (registration) {
            await registration.showNotification(title, options);
          } else {
            const notification = new Notification(title, options);
            notification.onclick = () => {
              window.focus();
              router.push("/budgets");
            };
          }

          notified.add(key);
          window.localStorage.setItem(NOTIFIED_KEY, Array.from(notified).join("\n"));
        }
      } catch (notificationError) {
        setMessage(notificationError instanceof Error
          ? `Budget notification failed: ${notificationError.message}`
          : "Budget notification failed.");
      }
    }

    void showBudgetAlerts();
    return () => {
      active = false;
    };
  }, [alerts, enabled, month, permission, router]);

  async function toggleNotifications() {
    setMessage("");
    try {
      if (enabled) {
        window.localStorage.setItem(ENABLED_KEY, "false");
        window.dispatchEvent(new Event(SETTING_CHANGE_EVENT));
        setMessage("Budget notifications are off on this device.");
        return;
      }

      const nextPermission = permission === "default"
        ? await Notification.requestPermission()
        : permission;
      window.dispatchEvent(new Event(SETTING_CHANGE_EVENT));
      if (nextPermission !== "granted") {
        setMessage(nextPermission === "denied"
          ? "Notifications are blocked. Allow them in your browser settings to enable budget alerts."
          : "Allow notifications in the browser prompt to enable budget alerts.");
        return;
      }

      window.localStorage.setItem(ENABLED_KEY, "true");
      window.dispatchEvent(new Event(SETTING_CHANGE_EVENT));
      setMessage("Budget alerts are enabled. Thresholds are checked when you open the dashboard.");
    } catch (permissionError) {
      setMessage(permissionError instanceof Error
        ? `Could not update notification settings: ${permissionError.message}`
        : "Could not update notification settings.");
    }
  }

  if (permission === "unsupported") {
    return <span className="budget-notification-note">Browser notifications are not supported here.</span>;
  }

  return (
    <div className="budget-notification-control">
      <button
        type="button"
        className="budget-notification-button"
        onClick={() => void toggleNotifications()}
        disabled={permission === "denied" || enabledValue === "storage-error"}
        aria-pressed={enabled}
      >
        {enabled ? "Disable budget alerts" : permission === "denied" ? "Notifications blocked" : "Enable budget alerts"}
      </button>
      {(message || permission === "denied" || enabledValue === "storage-error") && (
        <small role="status">
          {message || (enabledValue === "storage-error"
            ? "Budget notification preferences could not be loaded from this browser."
            : "Allow notifications in your browser settings to enable budget alerts.")}
        </small>
      )}
    </div>
  );
}
