"use client";

import { FormEvent, useState } from "react";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await fetch("/api/password/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: form.get("email") }) });
    setSent(true);
  }
  return (
    <main className="auth-page"><section className="auth-card"><h1>Forgot password</h1>{sent ? <p>If an account exists, a reset link will be sent.</p> : <form className="auth-form" onSubmit={submit}><label>Email<input name="email" type="email" required /></label><button>Send reset link</button></form>}</section></main>
  );
}
