"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

type NotificationPopupProps = {
  title?: string;
  message: string;
  kind?: "error" | "warning";
  onClose: () => void;
  children?: ReactNode;
};

export default function NotificationPopup({
  title,
  message,
  kind = "error",
  onClose,
  children,
}: NotificationPopupProps) {
  const popupRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === "Tab") {
        const focusable = popupRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusable?.length) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return (
    <div
      className="notification-popup-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={popupRef}
        className={`notification-popup ${kind}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="notification-popup-title"
        aria-describedby="notification-popup-message"
      >
        <header>
          <h2 id="notification-popup-title">{title ?? (kind === "warning" ? "Please review" : "Something went wrong")}</h2>
          <button ref={closeButtonRef} type="button" onClick={onClose} aria-label="Close notification">×</button>
        </header>
        <p id="notification-popup-message">{message}</p>
        {children}
      </section>
    </div>
  );
}
