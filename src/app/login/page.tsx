"use client";

import { Delete, Loader2, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getHomePathForRole, type AuthRole } from "@/lib/auth";

type LoginResponse = {
  role?: AuthRole;
  error?: string;
};

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

function isAllowedDestination(role: AuthRole, path: string) {
  if (role === "ADMIN") return true;
  if (role === "CASHIER") {
    return path === "/cashier" || path.startsWith("/cashier/");
  }
  return path === "/staff" || path.startsWith("/staff/") || path === "/menu";
}

function getAllowedDestination(role: AuthRole) {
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

  return getHomePathForRole(role);
}

export default function LoginPage() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);
  const pinRef = useRef("");

  const submitPin = useCallback(async (pinValue: string) => {
    if (submittingRef.current || pinValue.length !== 4) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    setIsRateLimited(false);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinValue }),
      });
      const result = (await response.json()) as LoginResponse;

      if (!response.ok || !result.role) {
        if (response.status === 429) {
          setIsRateLimited(true);
          setError(
            result.error ??
              "Çok fazla hatalı deneme yapıldı. Lütfen 15 dakika sonra tekrar deneyin.",
          );
        } else {
          setError(result.error ?? "PIN kodu hatalı.");
        }
        pinRef.current = "";
        setPin("");
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }

      window.location.assign(getAllowedDestination(result.role));
    } catch {
      setError("Giriş şu anda doğrulanamıyor. Lütfen tekrar deneyin.");
      pinRef.current = "";
      setPin("");
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, []);

  const updatePin = useCallback(
    (nextValue: string) => {
      if (submittingRef.current) return;
      const sanitized = nextValue.replace(/\D/g, "").slice(0, 4);
      pinRef.current = sanitized;
      setPin(sanitized);
      if (sanitized.length > 0) {
        setError("");
        setIsRateLimited(false);
      }
      if (sanitized.length === 4) {
        void submitPin(sanitized);
      }
    },
    [submitPin],
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (submittingRef.current || pinRef.current.length >= 4) return;
      updatePin(`${pinRef.current}${digit}`);
    },
    [updatePin],
  );

  const removeLastDigit = useCallback(() => {
    if (submittingRef.current || pinRef.current.length === 0) return;
    const next = pinRef.current.slice(0, -1);
    pinRef.current = next;
    setPin(next);
    setError("");
    setIsRateLimited(false);
  }, []);

  useEffect(() => {
    function handleWindowKeyDown(event: KeyboardEvent) {
      if (submittingRef.current) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.activeElement === inputRef.current) return;

      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        appendDigit(event.key);
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        removeLastDigit();
        return;
      }
      if (event.key === "Escape" || event.key === "Delete") {
        event.preventDefault();
        pinRef.current = "";
        setPin("");
      }
    }

    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  }, [appendDigit, removeLastDigit]);

  return (
    <main className="login-page">
      <section className="login-card" aria-label="Personel PIN girişi">
        <div className="login-brand">
          <span className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <UtensilsCrossed size={18} />
            </span>
            <span>
              lokanta<span className="brand-dot">.</span>
            </span>
          </span>
        </div>

        <h1>Personel Girişi</h1>
        <p className="login-subtitle">
          Devam etmek için 4 haneli PIN kodunuzu girin.
        </p>

        <div className="login-pin-box">
          <label className="sr-only" htmlFor="login-pin">
            4 haneli PIN
          </label>
          <div
            className={`login-pin-dots ${error ? "has-error" : ""}`}
            aria-hidden="true"
          >
            {[0, 1, 2, 3].map((slotIndex) => {
              const filled = slotIndex < pin.length;
              const current = !submitting && slotIndex === pin.length;
              return (
                <span
                  key={slotIndex}
                  className={`login-pin-slot ${filled ? "filled" : ""} ${
                    current ? "active" : ""
                  }`}
                >
                  <span className="login-pin-dot" />
                </span>
              );
            })}
          </div>
          <input
            ref={inputRef}
            id="login-pin"
            className="login-pin-native-input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]*"
            maxLength={4}
            value={pin}
            disabled={submitting}
            onChange={(event) => updatePin(event.target.value)}
            aria-describedby={error ? "login-error" : undefined}
          />
        </div>

        <div className="login-feedback-slot">
          {submitting ? (
            <p className="login-status" role="status">
              <Loader2 className="spin" size={16} />
              <span>Doğrulanıyor...</span>
            </p>
          ) : error ? (
            <p
              id="login-error"
              className={`login-error-box ${isRateLimited ? "is-locked" : ""}`}
              role="alert"
            >
              {error}
            </p>
          ) : null}
        </div>

        <div className="login-keypad" role="group" aria-label="PIN tuş takımı">
          {KEYPAD_KEYS.map((digit) => (
            <button
              key={digit}
              type="button"
              className="login-key"
              disabled={submitting || pin.length >= 4}
              onClick={() => appendDigit(digit)}
            >
              {digit}
            </button>
          ))}
          <div className="login-key-spacer" aria-hidden="true" />
          <button
            type="button"
            className="login-key"
            disabled={submitting || pin.length >= 4}
            onClick={() => appendDigit("0")}
          >
            0
          </button>
          <button
            type="button"
            className="login-key login-key-backspace"
            disabled={submitting || pin.length === 0}
            onClick={removeLastDigit}
            aria-label="Sil"
          >
            <Delete size={20} />
          </button>
        </div>
      </section>
    </main>
  );
}
