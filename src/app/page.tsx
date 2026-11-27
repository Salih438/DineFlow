"use client";

import {
  ArrowUpRight,
  BarChart3,
  Armchair,
  ChefHat,
  CreditCard,
  QrCode,
  Utensils,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";

type AuthRole = "WAITER" | "KITCHEN" | "CASHIER" | "ADMIN";

const destinations = [
  {
    href: "/menu",
    label: "Müşteri Deneyimi",
    title: "QR Menü",
    description: "Menüyü görüntüleyin ve masadan sipariş akışını deneyimleyin.",
    icon: Utensils,
    tone: "dashboard-sage",
    number: "01",
  },
  {
    href: "/staff",
    label: "Operasyon",
    title: "Mutfak & Garson",
    description: "Canlı siparişleri takip edin, hazırlık ve servis durumunu yönetin.",
    icon: ChefHat,
    tone: "dashboard-peach",
    number: "02",
  },
  {
    href: "/cashier",
    label: "Finans",
    title: "Kasa & Adisyon",
    description: "Aktif masaları görüntüleyin, tam veya ürün bazlı tahsilat yapın.",
    icon: CreditCard,
    tone: "dashboard-blue",
    number: "03",
  },
  {
    href: "/admin/qr",
    label: "Yönetim",
    title: "Masa QR Kodları",
    description: "Masalara özel QR kodları oluşturun ve yazdırmaya hazırlayın.",
    icon: QrCode,
    tone: "dashboard-lilac",
    number: "04",
  },
  {
    href: "/admin/menu",
    label: "Yönetici",
    title: "Menü & Ciro Yönetimi",
    description: "Ürün ve kategorileri düzenleyin, günlük satış raporunu görüntüleyin.",
    icon: BarChart3,
    tone: "dashboard-gold",
    number: "05",
  },
  {
    href: "/admin/tables",
    label: "Yönetici",
    title: "Masa Yönetimi",
    description: "Yeni masa ekleyin, boş ve kullanılmayan masaları yönetin.",
    icon: Armchair,
    tone: "dashboard-teal",
    number: "06",
  },
];

export default function HomePage() {
  const [role, setRole] = useState<AuthRole | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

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
        console.error("Kontrol paneli oturum durumunu alamadı:", error);
        if (active) setRole(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleDestinations = useMemo(() => {
    if (role === "ADMIN") return destinations;
    if (role === "WAITER" || role === "KITCHEN") {
      return destinations.filter(({ href }) => href === "/menu" || href === "/staff");
    }
    if (role === "CASHIER") {
      return destinations.filter(({ href }) => href === "/cashier");
    }
    return destinations.filter(({ href }) => href === "/menu");
  }, [role]);

  return (
    <main className="dashboard-page">
      <section className="dashboard-content">
        <div className="dashboard-welcome">
          <div>
            <span className="eyebrow muted-eyebrow">HOŞ GELDİNİZ</span>
            <h1>Restoranınız<br /><em>kontrolünüzde.</em></h1>
            <p>{role ? "Rolünüze uygun çalışma alanlarını açın." : "Menüyü görüntüleyin veya personel girişi yapın."}</p>
          </div>
          <div className="dashboard-illustration" aria-hidden="true">
            <div className="dashboard-plate"><span>🍽️</span></div>
            <i>✦</i><b>AFİYET OLSUN</b>
          </div>
        </div>

        <div className="dashboard-section-title">
          <div><span className="eyebrow muted-eyebrow">HIZLI ERİŞİM</span><h2>Çalışma Alanları</h2></div>
          <span>{authLoading ? "YÜKLENİYOR" : `${visibleDestinations.length} MODÜL`}</span>
        </div>
        {authLoading ? (
          <LoadingSkeleton count={4} label="Modüller yükleniyor" />
        ) : (
          <nav className="dashboard-grid" aria-label="Restoran modülleri">
            {visibleDestinations.map(({ href, label, title, description, icon: Icon, tone, number }) => (
              <a className="dashboard-card" href={href} key={href}>
                <div className="dashboard-card-top">
                  <span className={`dashboard-card-icon ${tone}`}><Icon size={21} /></span>
                  <span className="dashboard-card-number">{number}</span>
                </div>
                <span className="dashboard-card-label">{label}</span>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className="dashboard-card-link">Ekrana git <ArrowUpRight size={16} /></span>
              </a>
            ))}
          </nav>
        )}
      </section>
    </main>
  );
}