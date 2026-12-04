"use client";

import { BellRing, Check, ChefHat, Clock3, Loader2, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import type { AuthRole } from "@/lib/auth";
import { ApiHttpError, readApiJson, redirectToLogin } from "@/lib/client-http";
import { playNotificationTone } from "@/lib/notification-tone";

type ServiceRequest = {
  id: string;
  type: "CALL_WAITER" | "REQUEST_BILL";
  status: "PENDING" | "ACKNOWLEDGED";
  createdAt: string;
  table: { number: number };
};

type StaffOrder = {
  id: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  createdAt: string;
  table: { number: number };
  items: {
    id: string;
    quantity: number;
    status: "QUEUED" | "PREPARING" | "READY" | "SERVED" | "VOID";
    note: string | null;
    modifiers: { optionName: string }[];
    menuItem: {
      name: string;
      category: { station: { id: string; name: string } | null };
    };
  }[];
};

const orderStatusLabels: Record<StaffOrder["status"], string> = {
  PENDING: "Yeni Tur",
  IN_PROGRESS: "Hazırlanıyor",
  COMPLETED: "Tamamlandı",
};

const itemStatusLabels: Record<StaffOrder["items"][number]["status"], string> = {
  QUEUED: "Sırada",
  PREPARING: "Hazırlanıyor",
  READY: "Hazır",
  SERVED: "Servis Edildi",
  VOID: "İptal",
};

function canAdvanceItem(
  role: AuthRole | null,
  status: StaffOrder["items"][number]["status"],
) {
  if (role === "ADMIN") {
    return status === "QUEUED" || status === "PREPARING" || status === "READY";
  }
  if (role === "KITCHEN") {
    return status === "QUEUED" || status === "PREPARING";
  }
  if (role === "WAITER") {
    return status === "READY";
  }
  return false;
}

function canResolveServiceRequest(
  role: AuthRole | null,
  type: ServiceRequest["type"],
) {
  if (role === "ADMIN" || role === "WAITER") return true;
  if (role === "KITCHEN") return type === "CALL_WAITER";
  return false;
}

export default function StaffPage() {
  const [role, setRole] = useState<AuthRole | null>(null);
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [serviceRequests, setServiceRequests] = useState<ServiceRequest[]>([]);
  const [activeStation, setActiveStation] = useState("Tümü");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState("");
  const [resolvingRequestId, setResolvingRequestId] = useState("");
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const previousRequestIds = useRef<Set<string> | null>(null);

  useEffect(() => {
    setForbidden(new URLSearchParams(window.location.search).get("forbidden") === "1");
  }, []);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;

    async function pollOrders() {
      let shouldContinue = true;
      try {
        const [ordersResponse, requestsResponse, meResponse] = await Promise.all([
          fetch("/api/orders", { cache: "no-store" }),
          fetch("/api/service-requests", { cache: "no-store" }),
          fetch("/api/auth/me", { cache: "no-store" }),
        ]);
        const [data, requests, me] = await Promise.all([
          readApiJson<StaffOrder[]>(ordersResponse, "Sipariş akışı alınamadı."),
          readApiJson<ServiceRequest[]>(requestsResponse, "Masa talepleri alınamadı."),
          readApiJson<{ role: AuthRole | null }>(meResponse, "Oturum bilgisi alınamadı."),
        ]);
        if (active) {
          setRole(me.role);
          setOrders(data);
          const currentRequestIds = new Set(requests.map((request) => request.id));
          if (
            previousRequestIds.current &&
            requests.some((request) => !previousRequestIds.current!.has(request.id))
          ) {
            playNotificationTone();
          }
          previousRequestIds.current = currentRequestIds;
          setServiceRequests(requests);
          setError("");
          setLastUpdated(new Date());
        }
      } catch (pollError) {
        if (!active) return;
        if (pollError instanceof ApiHttpError && pollError.status === 401) {
          shouldContinue = false;
          redirectToLogin();
          return;
        }
        if (pollError instanceof ApiHttpError && pollError.status === 403) {
          shouldContinue = false;
          setError(pollError.message);
          return;
        }
        setError("Sipariş akışı alınamadı. Bağlantı kontrol ediliyor.");
      } finally {
        if (active) {
          setLoading(false);
          if (shouldContinue) timer = window.setTimeout(pollOrders, 4000);
        }
      }
    }

    void pollOrders();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  async function advanceOrderItem(order: StaffOrder, item: StaffOrder["items"][number]) {
    const status = item.status === "QUEUED"
      ? "PREPARING"
      : item.status === "PREPARING"
        ? "READY"
        : "SERVED";
    setUpdatingId(item.id);
    setError("");
    try {
      const response = await fetch(`/api/orders/${order.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, status }),
      });
      const updatedOrder = await readApiJson<StaffOrder>(
        response,
        "Sipariş durumu güncellenemedi.",
      );
      setOrders((current) =>
        current.map((currentOrder) =>
          currentOrder.id === updatedOrder.id ? updatedOrder : currentOrder,
        ),
      );
    } catch (updateError) {
      if (updateError instanceof ApiHttpError && updateError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Sipariş durumu güncellenemedi.",
      );
    } finally {
      setUpdatingId("");
    }
  }

  async function resolveServiceRequest(requestId: string) {
    setResolvingRequestId(requestId);
    setError("");
    try {
      const response = await fetch(`/api/service-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "RESOLVED" }),
      });
      await readApiJson<unknown>(response, "Masa talebi kapatılamadı.");
      setServiceRequests((current) =>
        current.filter((request) => request.id !== requestId),
      );
    } catch (requestError) {
      if (requestError instanceof ApiHttpError && requestError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Masa talebi kapatılamadı.",
      );
    } finally {
      setResolvingRequestId("");
    }
  }

  const filteredOrders = orders
    .map((order) => ({
      ...order,
      items: order.items.filter(
        (item) =>
          item.status !== "SERVED" &&
          item.status !== "VOID" &&
          (activeStation === "Tümü" ||
            item.menuItem.category.station?.name === activeStation),
      ),
    }))
    .filter((order) => order.items.length > 0);
  const pendingCount = filteredOrders.reduce(
    (count, order) => count + order.items.filter((item) => item.status === "QUEUED").length,
    0,
  );
  const preparingCount = filteredOrders.reduce(
    (count, order) => count + order.items.filter((item) => item.status === "PREPARING").length,
    0,
  );

  return (
    <main className="staff-page">
      <section className="ops-content">
        {forbidden && (
          <div className="permission-banner" role="alert">
            <span>Bu sayfaya erişim yetkiniz bulunmuyor.</span>
            <button
              type="button"
              aria-label="Uyarıyı kapat"
              onClick={() => {
                setForbidden(false);
                const url = new URL(window.location.href);
                url.searchParams.delete("forbidden");
                window.history.replaceState(null, "", url.toString());
              }}
            >
              <X size={17} />
            </button>
          </div>
        )}
        <div className="ops-title-row">
          <div>
            <span className="eyebrow muted-eyebrow">MUTFAK & SERVİS</span>
            <h1>Sipariş Akışı</h1>
            <p className="ops-subtitle">Yeni siparişleri takip edin ve servis durumunu güncelleyin.</p>
          </div>
          <div className="staff-live-meta">
            <div className="live-indicator"><span className="live-pulse" /> Canlı Akış Aktif</div>
            <div className="last-updated">
              <RefreshCw size={14} />
              {lastUpdated ? lastUpdated.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "Bağlanıyor"}
            </div>
          </div>
        </div>

        <div className="staff-stats">
          <div className="staff-stat"><span className="stat-icon stat-orange"><Clock3 size={18} /></span><span><strong>{pendingCount}</strong><small>Yeni Sipariş</small></span></div>
          <div className="staff-stat"><span className="stat-icon stat-green"><ChefHat size={18} /></span><span><strong>{preparingCount}</strong><small>Hazırlanıyor</small></span></div>
          <div className="staff-stat"><span className="stat-icon stat-slate"><Check size={18} /></span><span><strong>{orders.filter((order) => order.status === "COMPLETED").length}</strong><small>Tamamlandı</small></span></div>
        </div>

        {error && <div className="ops-alert" role="alert">{error}</div>}
        <section className="service-request-panel" aria-label="Masa çağrıları">
          <div className="service-request-heading">
            <div>
              <span className="eyebrow muted-eyebrow">CANLI MASA TALEPLERİ</span>
              <h2><BellRing size={18} /> Çağrılar <span className="request-count">{serviceRequests.length}</span></h2>
            </div>
            {serviceRequests.length > 0 && <span className="request-live-dot">Yeni talep</span>}
          </div>
          {serviceRequests.length === 0 ? (
            <p className="service-request-empty">Bekleyen garson veya hesap çağrısı yok.</p>
          ) : (
            <div className="service-request-list">
              {serviceRequests.map((request) => (
                <article className={`service-request-card ${request.type === "REQUEST_BILL" ? "bill-request" : ""}`} key={request.id}>
                  <span className="service-request-icon"><BellRing size={17} /></span>
                  <span className="service-request-copy">
                    <strong>Masa {request.table.number} · {request.type === "CALL_WAITER" ? "Garson çağırıyor" : "Hesap istiyor"}</strong>
                    <small>{request.status === "ACKNOWLEDGED" ? "İlgileniliyor" : "Yeni talep"} · {new Date(request.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</small>
                  </span>
                  {canResolveServiceRequest(role, request.type) && (
                    <button
                      className="resolve-request-button"
                      type="button"
                      disabled={resolvingRequestId === request.id}
                      onClick={() => void resolveServiceRequest(request.id)}
                    >
                      {resolvingRequestId === request.id ? <Loader2 className="spin" size={15} /> : <Check size={15} />}
                      İlgilenildi
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
        <nav className="station-filter" aria-label="Mutfak istasyonu filtresi">
          {["Tümü", "Sıcak Mutfak", "Soğuk Mutfak", "Bar"].map((station) => (
            <button
              type="button"
              key={station}
              className={activeStation === station ? "selected" : ""}
              aria-pressed={activeStation === station}
              onClick={() => setActiveStation(station)}
            >
              {station}
            </button>
          ))}
        </nav>
        {loading ? (
          <LoadingSkeleton count={3} label="Siparişler yükleniyor" />
        ) : filteredOrders.length === 0 ? (
          <div className="ops-empty">
            <span className="empty-illustration"><ChefHat size={29} /></span>
            <h2>Bu istasyonda bekleyen ürün yok</h2>
            <p>Yeni siparişler geldikçe burada otomatik görünecek.</p>
          </div>
        ) : (
          <div className="staff-order-grid">
            {filteredOrders.map((order) => (
              <article className={`staff-order-card status-${order.status.toLowerCase()}`} key={order.id}>
                <header className="staff-card-header">
                  <div className="staff-table-number"><small>MASA</small><strong>{order.table.number}</strong></div>
                  <div className="staff-order-meta">
                    <span className={`order-status-pill status-pill-${order.status.toLowerCase()}`}>
                      <span /> {orderStatusLabels[order.status]}
                    </span>
                    <small><Clock3 size={12} /> {new Date(order.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</small>
                  </div>
                </header>
                <div className="staff-order-items">
                  {order.items.map((item) => (
                    <div className="staff-order-item" key={item.id}>
                      <span className="staff-item-quantity">{item.quantity}×</span>
                      <div>
                        <strong>{item.menuItem.name}</strong>
                        {item.menuItem.category.station && (
                          <small>{item.menuItem.category.station.name}</small>
                        )}
                        {item.modifiers.length > 0 && (
                          <small>{item.modifiers.map((modifier) => modifier.optionName).join(", ")}</small>
                        )}
                        {item.note && <p className="customer-note">Not: {item.note}</p>}
                        <span className="order-status-pill">{itemStatusLabels[item.status]}</span>
                      </div>
                      {canAdvanceItem(role, item.status) && (
                        <button
                          className="staff-action-button"
                          onClick={() => void advanceOrderItem(order, item)}
                          disabled={updatingId === item.id}
                        >
                          {updatingId === item.id ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
                          {item.status === "QUEUED"
                            ? "Hazırlamaya Al"
                            : item.status === "PREPARING"
                              ? "Hazır"
                              : "Servis Et"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
