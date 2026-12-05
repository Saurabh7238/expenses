"use client";

import { signIn } from "next-auth/react";
import { FormEvent, useState } from "react";
import Link from "next/link";
import NotificationPopup from "@/components/notification-popup";

export default function LoginPage() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);

    const result = await signIn("credentials", {
      email: String(form.get("email")),
      password: String(form.get("password")),
      twoFactorCode: String(form.get("twoFactorCode") ?? ""),
      callbackUrl: "/dashboard",
      redirect: false,
    });

    if (result?.error) {
      setError("Invalid email, password, or authenticator code.");
      setLoading(false);
      return;
    }

    window.location.assign(result?.url ?? "/dashboard");
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div>
          <p className="eyebrow">Personal finance</p>
          <h1>Welcome back</h1>
          <p className="muted">Sign in to manage your transactions.</p>
        </div>
        <form onSubmit={onSubmit} method="post" action="/api/auth/callback/credentials" className="auth-form">
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required minLength={8} />
          </label>
          <label>
            Authenticator code
            <input name="twoFactorCode" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={64} />
            <small>Leave blank unless two-factor authentication is enabled. Recovery codes also work here.</small>
          </label>
          {error && <NotificationPopup message={error} onClose={() => setError("")} />}
          <button type="submit" disabled={loading}>{loading ? "Signing in..." : "Sign in"}</button>
        </form>
        <p className="auth-footer">
          <Link href="/forgot-password">Forgot password?</Link>
          <br />
          New here? <Link href="/register">Create an account</Link>
          {process.env.NODE_ENV === "development" && (
            <>
              <br />
              <Link href="/demo">Preview with sample data</Link>
            </>
          )}
        </p>
      </section>
    </main>
  );
}
