"use client";

import { FormEvent, useState } from "react";
import NotificationPopup from "@/components/notification-popup";

export default function ResetPasswordPage() {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    const response = await fetch("/api/password/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password: form.get("password") }) });
    if (response.ok) setSuccess(true);
    else setError((await response.json()).error ?? "Could not reset password.");
  }
  return (
    <main className="auth-page"><section className="auth-card"><h1>Reset password</h1>{success ? <p>Password updated. You can now sign in.</p> : <form className="auth-form" onSubmit={submit}><label>New password<input name="password" type="password" minLength={8} required /></label>{error && <NotificationPopup message={error} onClose={() => setError("")} />}<button>Update password</button></form>}</section></main>
  );
}
