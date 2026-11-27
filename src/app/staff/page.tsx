"use client";

import { ArrowLeft, Check, ChefHat, Clock3, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/LogoutButton";

type StaffOrder = {
  id: string;
  status: "PENDING" | "PREPARING" | "SERVED";
  createdAt: string;
  table: { number: number };
  items: {
    id: string;
    quantity: number;
    note: string | null;
    menuItem: { name: string };
  }[];
};

const statusLabels: Record<StaffOrder["status"], string> = {
  PENDING: "Yeni Sipariş",
  PREPARING: "Hazırlanıyor",
  SERVED: "Teslim Edildi",
};

export default function StaffPage() {
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState("");
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;

    async function pollOrders() {
      try {
        const response = await fetch("/api/orders", { cache: "no-store" });
        if (!response.ok) throw new Error("Siparişler alınamadı.");
        const data = (await response.json()) as StaffOrder[];
        if (active) {
          setOrders(data);
          setError("");
          setLastUpdated(new Date());
        }
      } catch {
        if (active) setError("Sipariş akışı alınamadı. Bağlantı kontrol ediliyor.");
      } finally {
        if (active) {
          setLoading(false);
          timer = window.setTimeout(pollOrders, 4000);
        }
      }
    }

    void pollOrders();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  async function advanceOrder(order: StaffOrder) {
    const status = order.status === "PENDING" ? "PREPARING" : "SERVED";
    setUpdatingId(order.id);
    setError("");
    try {
      const response = await fetch(`/api/orders/${order.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw new Error(result.error ?? "Sipariş durumu güncellenemedi.");
      }
      const updatedOrder = (await response.json()) as StaffOrder;
      setOrders((current) =>
        current.map((item) => item.id === updatedOrder.id ? updatedOrder : item),
      );
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Sipariş durumu güncellenemedi.",
      );
    } finally {
      setUpdatingId("");
    }
  }

  const pendingCount = orders.filter((order) => order.status === "PENDING").length;
  const preparingCount = orders.filter((order) => order.status === "PREPARING").length;

  return (
    <main className="staff-page">
      <header className="ops-header">
        <a className="ops-back" href="/"><ArrowLeft size={17} /> Kontrol Paneli</a>
        <a className="brand-mark" href="/" aria-label="Lokanta kontrol paneli">
          <span className="brand-icon"><ChefHat size={18} /></span>
          <span>lokanta<span className="brand-dot">.</span></span>
        </a>
        <div className="ops-header-actions"><div className="live-indicator"><span className="live-pulse" /> Canlı Akış Aktif</div><LogoutButton /></div>
      </header>

      <section className="ops-content">
        <div className="ops-title-row">
          <div>
            <span className="eyebrow muted-eyebrow">MUTFAK & SERVİS</span>
            <h1>Sipariş Akışı</h1>
            <p className="ops-subtitle">Yeni siparişleri takip edin ve servis durumunu güncelleyin.</p>
          </div>
          <div className="last-updated">
            <RefreshCw size={14} />
            {lastUpdated ? lastUpdated.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "Bağlanıyor"}
          </div>
        </div>

        <div className="staff-stats">
          <div className="staff-stat"><span className="stat-icon stat-orange"><Clock3 size={18} /></span><span><strong>{pendingCount}</strong><small>Yeni Sipariş</small></span></div>
          <div className="staff-stat"><span className="stat-icon stat-green"><ChefHat size={18} /></span><span><strong>{preparingCount}</strong><small>Hazırlanıyor</small></span></div>
          <div className="staff-stat"><span className="stat-icon stat-slate"><Check size={18} /></span><span><strong>{orders.filter((order) => order.status === "SERVED").length}</strong><small>Teslim Edildi</small></span></div>
        </div>

        {error && <div className="ops-alert" role="alert">{error}</div>}
        {loading ? (
          <div className="ops-loading"><Loader2 className="spin" /> Siparişler yükleniyor...</div>
        ) : orders.length === 0 ? (
          <div className="ops-empty">
            <span className="empty-illustration"><ChefHat size={29} /></span>
            <h2>Şimdilik yeni sipariş yok</h2>
            <p>Yeni siparişler geldikçe burada otomatik görünecek.</p>
          </div>
        ) : (
          <div className="staff-order-grid">
            {orders.map((order) => (
              <article className={`staff-order-card status-${order.status.toLowerCase()}`} key={order.id}>
                <header className="staff-card-header">
                  <div className="staff-table-number"><small>MASA</small><strong>{order.table.number}</strong></div>
                  <div className="staff-order-meta">
                    <span className={`order-status-pill status-pill-${order.status.toLowerCase()}`}>
                      <span /> {statusLabels[order.status]}
                    </span>
                    <small><Clock3 size={12} /> {new Date(order.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</small>
                  </div>
                </header>
                <div className="staff-order-items">
                  {order.items.map((item) => (
                    <div className="staff-order-item" key={item.id}>
                      <span className="staff-item-quantity">{item.quantity}×</span>
                      <div><strong>{item.menuItem.name}</strong>{item.note && <p className="customer-note">Not: {item.note}</p>}</div>
                    </div>
                  ))}
                </div>
                {order.status !== "SERVED" && (
                  <button
                    className={`staff-action-button ${order.status === "PREPARING" ? "serve-action" : ""}`}
                    onClick={() => void advanceOrder(order)}
                    disabled={updatingId === order.id}
                  >
                    {updatingId === order.id ? <Loader2 className="spin" size={17} /> : <Check size={17} />}
                    {order.status === "PENDING" ? "Hazırlanıyor'a Al" : "Teslim Edildi İşaretle"}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
