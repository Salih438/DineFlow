"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/LogoutButton";

type AuthRole = "WAITER" | "KITCHEN" | "CASHIER" | "ADMIN";

const staffLinks = [
  { href: "/", label: "Panel" },
  { href: "/menu", label: "QR Menü" },
  { href: "/staff", label: "Mutfak & Servis" },
];

const adminLinks = [
  ...staffLinks,
  { href: "/cashier", label: "Kasa" },
  { href: "/admin/menu", label: "Menü & Ciro" },
  { href: "/admin/tables", label: "Masalar" },
  { href: "/admin/qr", label: "QR Kodları" },
];

const cashierLinks = [
  { href: "/", label: "Panel" },
  { href: "/cashier", label: "Kasa" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [role, setRole] = useState<AuthRole | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Oturum durumu alınamadı.");
        return (await response.json()) as { role: AuthRole | null };
      })
      .then((session) => {
        if (active) setRole(session.role);
      })
      .catch((error: unknown) => {
        console.error("Ortak gezinme oturum durumunu alamadı:", error);
        if (active) setRole(null);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const isCustomerPage = pathname === "/menu";
  const isLoginPage = pathname === "/login";
  const links =
    role === "ADMIN"
      ? adminLinks
      : role === "CASHIER"
        ? cashierLinks
        : role === "WAITER" || role === "KITCHEN"
          ? staffLinks
          : [];

  return (
    <>
      {!isCustomerPage && !isLoginPage && (
        <header className="app-navbar">
          <div className="app-navbar-inner">
            <a className="brand-mark app-navbar-brand" href="/" aria-label="Lokanta ana sayfa">
              <span className="brand-icon">L</span>
              <span>lokanta<span className="brand-dot">.</span></span>
            </a>
            <nav className="app-navbar-links" aria-label="Modüller">
              {links.map((link) => (
                <a
                  aria-current={pathname === link.href ? "page" : undefined}
                  href={link.href}
                  key={link.href}
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <div className="app-navbar-auth">
              {role ? (
                <>
                  <span className="app-role-badge">{role}</span>
                  <LogoutButton />
                </>
              ) : (
                <a className="app-login-link" href="/login">Personel / Yönetici Girişi</a>
              )}
            </div>
          </div>
        </header>
      )}
      {children}
      <footer className={`app-footer ${isCustomerPage ? "app-footer-customer" : ""}`}>
        <span>lokanta<span aria-hidden="true">.</span></span>
        <span>{isCustomerPage ? "Afiyet olsun, güzel bir gün dileriz." : "Dijital restoran yönetimi"}</span>
      </footer>
    </>
  );
}
