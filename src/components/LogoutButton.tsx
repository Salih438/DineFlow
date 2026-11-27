"use client";

import { LogOut, Loader2 } from "lucide-react";
import { useState } from "react";

export function LogoutButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Çıkış yapılamadı. Lütfen tekrar deneyin.");
      window.location.assign("/login");
    } catch (logoutError) {
      setError(
        logoutError instanceof Error
          ? logoutError.message
          : "Çıkış yapılamadı. Lütfen tekrar deneyin.",
      );
      setLoading(false);
    }
  }

  return (
    <div className="logout-control">
      <button className="logout-button" onClick={() => void logout()} disabled={loading}>
        {loading ? <Loader2 className="spin" size={15} /> : <LogOut size={15} />}
        Çıkış
      </button>
      {error && <span className="logout-error" role="alert">{error}</span>}
    </div>
  );
}
