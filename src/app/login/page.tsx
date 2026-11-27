"use client";

import { ArrowLeft, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

type LoginResponse = {
  role?: "WAITER" | "KITCHEN" | "CASHIER" | "ADMIN";
  error?: string;
};

function isAllowedDestination(
  role: NonNullable<LoginResponse["role"]>,
  path: string,
) {
  if (role === "ADMIN") return true;
  if (role === "CASHIER") return path === "/cashier" || path.startsWith("/cashier/");
  return (
    path === "/staff" ||
    path.startsWith("/staff/") ||
    path === "/menu"
  );
}

function getAllowedDestination(role: NonNullable<LoginResponse["role"]>) {
  const requestedPath = new URLSearchParams(window.location.search).get("next");
  if (
    requestedPath &&
    requestedPath.startsWith("/") &&
    !requestedPath.startsWith("//") &&
    !requestedPath.startsWith("/login") &&
    isAllowedDestination(role, requestedPath)
  ) {
    return requestedPath;
  }

  if (role === "ADMIN") return "/admin/menu";
  if (role === "CASHIER") return "/cashier";
  return "/staff";
}

export default function LoginPage() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const result = (await response.json()) as LoginResponse;
      if (!response.ok || !result.role) {
        throw new Error(result.error ?? "Giriş yapılamadı.");
      }

      window.location.assign(getAllowedDestination(result.role));
    } catch (loginError) {
      setError(
        loginError instanceof Error ? loginError.message : "Giriş yapılamadı.",
      );
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <a className="login-back-link" href="/"><ArrowLeft size={16} /> Ana sayfa</a>
      <section className="login-card">
        <div className="login-emblem"><ShieldCheck size={24} /></div>
        <span className="eyebrow muted-eyebrow">PERSONEL ERİŞİMİ</span>
        <h1>Tekrar hoş geldiniz</h1>
        <p>Personel veya yönetici PIN kodunuzu girerek devam edin.</p>
        <form className="login-form" onSubmit={(event) => void submitLogin(event)}>
          <label htmlFor="login-pin">4 haneli PIN</label>
          <div className="pin-input-wrap">
            <KeyRound size={17} />
            <input
              id="login-pin"
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{4}"
              maxLength={4}
              minLength={4}
              required
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="••••"
              aria-describedby={error ? "login-error" : undefined}
            />
          </div>
          {error && <p className="login-error" id="login-error" role="alert">{error}</p>}
          <button type="submit" className="login-submit" disabled={submitting || pin.length !== 4}>
            {submitting ? <Loader2 className="spin" size={17} /> : <ShieldCheck size={17} />}
            Güvenli Giriş
          </button>
        </form>
        <small className="login-security-note">Oturumunuz güvenli ve sınırlı süreli bir çerezle korunur.</small>
      </section>
    </main>
  );
}
