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
import { LogoutButton } from "@/components/LogoutButton";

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
  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <a className="brand-mark" href="/" aria-label="Lokanta kontrol paneli">
          <span className="brand-icon"><Utensils size={18} /></span>
          <span>lokanta<span className="brand-dot">.</span></span>
        </a>
        <div className="dashboard-header-actions"><span className="dashboard-tag"><span /> RESTORAN YÖNETİMİ</span><LogoutButton /></div>
      </header>

      <section className="dashboard-content">
        <div className="dashboard-welcome">
          <div>
            <span className="eyebrow muted-eyebrow">HOŞ GELDİNİZ</span>
            <h1>Restoranınız<br /><em>kontrolünüzde.</em></h1>
            <p>İhtiyacınız olan ekrana hızlıca geçin.</p>
          </div>
          <div className="dashboard-illustration" aria-hidden="true">
            <div className="dashboard-plate"><span>🍽️</span></div>
            <i>✦</i><b>AFİYET OLSUN</b>
          </div>
        </div>

        <div className="dashboard-section-title">
          <div><span className="eyebrow muted-eyebrow">HIZLI ERİŞİM</span><h2>Çalışma Alanları</h2></div>
          <span>6 MODÜL</span>
        </div>
        <nav className="dashboard-grid" aria-label="Restoran modülleri">
          {destinations.map(({ href, label, title, description, icon: Icon, tone, number }) => (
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
        <footer className="dashboard-footer">Lokanta yönetim paneli <span>•</span> Tüm operasyonlar tek yerde.</footer>
      </section>
    </main>
  );
}