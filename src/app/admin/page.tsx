"use client";

import {
  Armchair,
  ArrowUpRight,
  BarChart3,
  Clock3,
  QrCode,
  RefreshCw,
  Utensils,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ApiHttpError, readApiJson, redirectToLogin } from "@/lib/client-http";
import { formatTryMinorUnits, toMinorUnits } from "@/lib/money";

type AdminOverviewStats = {
  revenue: string | number;
  completedOrders: number;
  openTables: number;
  pendingOrders: number;
};

const adminModules = [
  {
    href: "/admin/menu",
    title: "Menü",
    description:
      "Kategorileri, ürünleri, fiyatları ve günlük stok durumunu yönetin.",
    icon: Utensils,
    tone: "sage",
  },
  {
    href: "/admin/tables",
    title: "Masalar",
    description:
      "Yeni masa ekleyin, salon bölümlerini ve aktif masaları düzenleyin.",
    icon: Armchair,
    tone: "teal",
  },
  {
    href: "/admin/qr",
    title: "QR Kodları",
    description:
      "Masalara özel QR kodlarını görüntüleyin ve yazdırmaya hazırlayın.",
    icon: QrCode,
    tone: "amber",
  },
] as const;

export default function AdminHomePage() {
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [forbiddenMessage, setForbiddenMessage] = useState("");

  const loadOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError("");

    try {
      const response = await fetch("/api/admin/stats", { cache: "no-store" });
      const data = await readApiJson<AdminOverviewStats>(
        response,
        "Yönetim özeti alınamadı.",
      );
      setStats(data);
    } catch (fetchError) {
      if (fetchError instanceof ApiHttpError) {
        if (fetchError.status === 401) {
          redirectToLogin();
          return;
        }
        if (fetchError.status === 403) {
          setError("Bu alan için yönetici yetkisi gereklidir.");
          return;
        }
      }
      setError(
        fetchError instanceof Error
          ? fetchError.message
          : "Yönetim özeti şu anda alınamıyor.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("forbidden") === "1") {
      setForbiddenMessage("Bu sayfa için yetkiniz bulunmuyor.");
      window.history.replaceState({}, "", "/admin");
    }
    void loadOverview(false);
  }, [loadOverview]);

  const formattedDate = new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <main className="admin-home-page">
      <div className="admin-home-content">
        {forbiddenMessage && (
          <div className="permission-banner" role="alert">
            <span>{forbiddenMessage}</span>
            <button
              type="button"
              onClick={() => setForbiddenMessage("")}
              aria-label="Uyarıyı kapat"
            >
              ×
            </button>
          </div>
        )}

        <header className="admin-home-heading">
          <div>
            <span className="eyebrow">
              <span aria-hidden="true" />
              YÖNETİM PANELİ
            </span>
            <h1>Günlük Özet</h1>
            <p>Restoranın anlık durumunu izleyin ve yönetim modüllerine geçin.</p>
          </div>
          <div className="admin-home-meta">
            <span className="admin-home-date">{formattedDate}</span>
            <button
              type="button"
              className="admin-home-refresh"
              onClick={() => void loadOverview(true)}
              disabled={refreshing}
            >
              <RefreshCw size={15} className={refreshing ? "spin" : ""} />
              Yenile
            </button>
          </div>
        </header>

        {error && (
          <div className="admin-home-alert" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="admin-home-retry"
              onClick={() => void loadOverview(true)}
            >
              Tekrar Dene
            </button>
          </div>
        )}

        <section aria-label="Günlük özet">
          {loading ? (
            <LoadingSkeleton count={3} label="Günlük özet yükleniyor" />
          ) : stats ? (
            <div className="admin-home-stats">
              <article className="admin-home-stat-card">
                <div className="admin-home-stat-icon sage">
                  <Wallet size={20} />
                </div>
                <div className="admin-home-stat-body">
                  <span>Bugünün Cirosu</span>
                  <strong>
                    {formatTryMinorUnits(toMinorUnits(stats.revenue))}
                  </strong>
                  <small>{stats.completedOrders} tahsil edilmiş adisyon</small>
                </div>
              </article>

              <article className="admin-home-stat-card">
                <div className="admin-home-stat-icon teal">
                  <Armchair size={20} />
                </div>
                <div className="admin-home-stat-body">
                  <span>Açık Masa Sayısı</span>
                  <strong>{stats.openTables}</strong>
                  <small>Şu anda oturumu açık masa</small>
                </div>
              </article>

              <article className="admin-home-stat-card">
                <div
                  className={`admin-home-stat-icon ${
                    stats.pendingOrders > 0 ? "amber" : "sage"
                  }`}
                >
                  <Clock3 size={20} />
                </div>
                <div className="admin-home-stat-body">
                  <span>Bekleyen Sipariş</span>
                  <strong>{stats.pendingOrders}</strong>
                  <small>Mutfak ve servis sırasındaki turlar</small>
                </div>
              </article>
            </div>
          ) : (
            <EmptyState
              icon={<BarChart3 size={28} />}
              title="Özet verisi yüklenemedi"
              description="Günlük ciro, açık masa ve bekleyen sipariş bilgilerini almak için yeniden deneyin."
            />
          )}
        </section>

        <section className="admin-home-modules" aria-label="Yönetim modülleri">
          <h2>Yönetim Araçları</h2>
          <div className="admin-home-tiles">
            {adminModules.map(({ href, title, description, icon: Icon, tone }) => (
              <Link className="admin-home-tile" href={href} key={href}>
                <div className="admin-home-tile-top">
                  <span className={`admin-home-stat-icon ${tone}`}>
                    <Icon size={22} />
                  </span>
                  <span className="admin-home-tile-arrow" aria-hidden="true">
                    <ArrowUpRight size={18} />
                  </span>
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className="admin-home-tile-cta">Modülü aç</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
