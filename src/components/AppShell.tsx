"use client";

import { UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { getHomePathForRole, type AuthRole } from "@/lib/auth";

type NavLink = {
  href: string;
  label: string;
};

const ROLE_LABELS: Record<AuthRole, string> = {
  WAITER: "Garson",
  KITCHEN: "Mutfak",
  CASHIER: "Kasiyer",
  ADMIN: "Yönetici",
};

const STAFF_LINKS: NavLink[] = [{ href: "/staff", label: "Mutfak & Servis" }];
const CASHIER_LINKS: NavLink[] = [{ href: "/cashier", label: "Kasa" }];
const ADMIN_LINKS: NavLink[] = [
  { href: "/admin", label: "Özet" },
  { href: "/admin/menu", label: "Menü" },
  { href: "/admin/tables", label: "Masalar" },
  { href: "/admin/qr", label: "QR Kodları" },
  { href: "/staff", label: "Mutfak & Servis" },
  { href: "/cashier", label: "Kasa" },
];

type AuthMeResponse = {
  authenticated?: boolean;
  fullName?: string | null;
  role: AuthRole | null;
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [role, setRole] = useState<AuthRole | null>(null);
  const [fullName, setFullName] = useState<string>("");

  const isBareRoute =
    pathname === "/" ||
    pathname === "/menu" ||
    pathname.startsWith("/menu/") ||
    pathname === "/login";
  const isCustomerPage =
    pathname === "/menu" || pathname.startsWith("/menu/");

  useEffect(() => {
    if (isBareRoute) return;

    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Oturum durumu alınamadı.");
        return (await response.json()) as AuthMeResponse;
      })
      .then((session) => {
        if (!active) return;
        setRole(session.role);
        setFullName(session.fullName ?? "");
      })
      .catch((error: unknown) => {
        console.error("Ortak gezinme oturum durumunu alamadı:", error);
        if (!active) return;
        setRole(null);
        setFullName("");
      });
    return () => {
      active = false;
    };
  }, [isBareRoute, pathname]);

  const links =
    role === "ADMIN"
      ? ADMIN_LINKS
      : role === "CASHIER"
        ? CASHIER_LINKS
        : role === "WAITER" || role === "KITCHEN"
          ? STAFF_LINKS
          : [];

  const brandHref = role ? getHomePathForRole(role) : "/login";

  return (
    <>
      {!isBareRoute && (
        <header className="app-navbar">
          <div className="app-navbar-inner">
            <Link
              className="brand-mark app-navbar-brand"
              href={brandHref}
              aria-label="Ana ekrana dön"
            >
              <span className="brand-icon" aria-hidden="true">
                <UtensilsCrossed size={17} />
              </span>
              <span>
                lokanta<span className="brand-dot">.</span>
              </span>
            </Link>

            {links.length > 0 && (
              <nav
                className={`app-navbar-links ${
                  links.length === 1 ? "is-single-link" : ""
                }`}
                aria-label="Gezinme menüsü"
              >
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={pathname === link.href ? "page" : undefined}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
            )}

            <div className="app-navbar-auth">
              {role ? (
                <>
                  <div className="app-user-meta">
                    {fullName && (
                      <span className="app-user-name">{fullName}</span>
                    )}
                    <span className="app-role-badge">
                      {ROLE_LABELS[role]}
                    </span>
                  </div>
                  <LogoutButton />
                </>
              ) : (
                <Link className="app-login-link" href="/login">
                  Giriş
                </Link>
              )}
            </div>
          </div>
        </header>
      )}
      {children}
      {!isBareRoute && (
        <footer className="app-footer">
          <span>
            lokanta<span aria-hidden="true">.</span>
          </span>
          <span>Dijital restoran yönetimi</span>
        </footer>
      )}
      {isCustomerPage && (
        <footer className="app-footer app-footer-customer">
          <span>
            lokanta<span aria-hidden="true">.</span>
          </span>
          <span>Afiyet olsun, güzel bir gün dileriz.</span>
        </footer>
      )}
    </>
  );
}
