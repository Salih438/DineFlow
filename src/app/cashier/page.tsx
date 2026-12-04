"use client";

import { BellRing, Check, CreditCard, Loader2, Receipt, Wallet, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ApiHttpError, readApiJson, redirectToLogin } from "@/lib/client-http";
import { formatTryMinorUnits, toMinorUnits } from "@/lib/money";
import { playNotificationTone } from "@/lib/notification-tone";

type PaymentMethod = "CASH" | "CREDIT_CARD" | "MEAL_CARD";

type CashierItem = {
  id: string;
  quantity: number;
  paidQuantity: number;
  note: string | null;
  unitPrice: string | number;
  modifiers: { optionName: string; priceDelta: string | number }[];
  menuItem: { id: string; name: string };
};

type CashierOrder = {
  id: string;
  orderNumber: number;
  status: string;
  createdAt: string;
  items: CashierItem[];
};

type CashierTable = {
  id: string;
  number: number;
  status: "OCCUPIED" | "BILL_REQUESTED";
  sessionId: string;
  checkId: string;
  checkNumber: number;
  totalAmount: string | number;
  amountDue: string | number;
  orders: CashierOrder[];
};

type CashierServiceRequest = {
  id: string;
  type: "REQUEST_BILL";
  status: "PENDING" | "ACKNOWLEDGED";
  createdAt: string;
  table: { id: string; number: number };
};

function remainingQuantity(item: CashierItem) {
  return Math.max(0, item.quantity - item.paidQuantity);
}

function itemUnitPrice(item: CashierItem) {
  return toMinorUnits(item.unitPrice) +
    item.modifiers.reduce((sum, modifier) => sum + toMinorUnits(modifier.priceDelta), 0);
}

export default function CashierPage() {
  const [tables, setTables] = useState<CashierTable[]>([]);
  const [serviceRequests, setServiceRequests] = useState<CashierServiceRequest[]>([]);
  const [selectedCheckId, setSelectedCheckId] = useState("");
  const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [message, setMessage] = useState("");
  const [connected, setConnected] = useState(false);
  const [resolvingRequestId, setResolvingRequestId] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const previousRequestIds = useRef<Set<string> | null>(null);

  useEffect(() => {
    setForbidden(new URLSearchParams(window.location.search).get("forbidden") === "1");
  }, []);

  const loadTables = useCallback(async () => {
    const [tablesResponse, requestsResponse] = await Promise.all([
      fetch("/api/cashier", { cache: "no-store" }),
      fetch("/api/service-requests", { cache: "no-store" }),
    ]);
    const [data, requests] = await Promise.all([
      readApiJson<CashierTable[]>(tablesResponse, "Kasa bilgileri alınamadı."),
      readApiJson<CashierServiceRequest[]>(requestsResponse, "Hesap çağrıları alınamadı."),
    ]);
    setTables(data);
    const currentRequestIds = new Set(requests.map((request) => request.id));
    if (
      previousRequestIds.current &&
      requests.some((request) => !previousRequestIds.current!.has(request.id))
    ) {
      playNotificationTone();
    }
    previousRequestIds.current = currentRequestIds;
    setServiceRequests(requests);
    setSelectedCheckId((current) =>
      data.some((table) => table.checkId === current)
        ? current
        : data[0]?.checkId ?? "",
    );
    const payableItems = new Map(
      data.flatMap((table) =>
        table.orders.flatMap((order) =>
          order.items.map((item) => [item.id, remainingQuantity(item)] as const),
        ),
      ),
    );
    setSelectedQuantities((current) =>
      Object.fromEntries(
        Object.entries(current).filter(
          ([id, quantity]) => (payableItems.get(id) ?? 0) >= quantity,
        ),
      ),
    );
    setConnected(true);
    setSyncError("");
  }, []);

  async function resolveServiceRequest(requestId: string) {
    setResolvingRequestId(requestId);
    setError("");
    try {
      const response = await fetch(`/api/service-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "RESOLVED" }),
      });
      await readApiJson<unknown>(response, "Hesap çağrısı kapatılamadı.");
      setServiceRequests((current) =>
        current.filter((request) => request.id !== requestId),
      );
      await loadTables();
    } catch (requestError) {
      if (requestError instanceof ApiHttpError && requestError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Hesap çağrısı kapatılamadı.",
      );
    } finally {
      setResolvingRequestId("");
    }
  }

  useEffect(() => {
    let active = true;
    let timer: number | undefined;

    async function poll() {
      let shouldContinue = true;
      try {
        await loadTables();
      } catch (pollError) {
        if (!active) return;
        if (pollError instanceof ApiHttpError && pollError.status === 401) {
          shouldContinue = false;
          redirectToLogin();
          return;
        }
        if (pollError instanceof ApiHttpError && pollError.status === 403) {
          shouldContinue = false;
          setConnected(false);
          setSyncError("");
          setError(pollError.message);
          return;
        }
        setConnected(false);
        setSyncError("Kasa bağlantısı kesildi. Yeniden bağlanılıyor...");
      } finally {
        if (active) {
          setLoading(false);
          if (shouldContinue) timer = window.setTimeout(poll, 4000);
        }
      }
    }
    void poll();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [loadTables]);

  const selectedTable = tables.find((table) => table.checkId === selectedCheckId) ?? null;
  const billItems = useMemo(
    () =>
      selectedTable?.orders.flatMap((order) =>
        order.items.filter((item) => remainingQuantity(item) > 0),
      ) ?? [],
    [selectedTable],
  );
  const total = toMinorUnits(selectedTable?.amountDue ?? 0);
  const selectedTotal = billItems.reduce(
    (sum, item) =>
      sum + itemUnitPrice(item) * (selectedQuantities[item.id] ?? 0),
    0,
  );

  function setItemQuantity(item: CashierItem, quantity: number) {
    const max = remainingQuantity(item);
    const next = Math.max(0, Math.min(max, quantity));
    setSelectedQuantities((current) => {
      const updated = { ...current };
      if (next === 0) delete updated[item.id];
      else updated[item.id] = next;
      return updated;
    });
  }

  async function submitPayment(mode: "FULL" | "PARTIAL") {
    if (
      !selectedTable ||
      paying ||
      (mode === "PARTIAL" && Object.keys(selectedQuantities).length === 0)
    ) return;
    setPaying(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cashier/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          checkId: selectedTable.checkId,
          method,
          ...(mode === "PARTIAL"
            ? {
                items: Object.entries(selectedQuantities).map(([itemId, quantity]) => ({
                  itemId,
                  quantity,
                })),
              }
            : {}),
        }),
      });
      const result = await readApiJson<{
        closed?: boolean;
        paidAmount?: string;
      }>(response, "Ödeme tamamlanamadı.");
      setMessage(
        result.closed
          ? `Masa ${selectedTable.number} adisyonu kapatıldı.`
          : `${formatTryMinorUnits(toMinorUnits(result.paidAmount ?? 0))} tahsil edildi.`,
      );
      setSelectedQuantities({});
      await loadTables();
    } catch (paymentError) {
      if (paymentError instanceof ApiHttpError && paymentError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(
        paymentError instanceof Error
          ? paymentError.message
          : "Ödeme tamamlanamadı.",
      );
    } finally {
      setPaying(false);
    }
  }

  return (
    <main className="cashier-page">
      <section className="cashier-layout">
        <aside className="cashier-sidebar">
          <div className="cashier-sidebar-title">
            <div><span className="eyebrow muted-eyebrow">AÇIK ADİSYONLAR</span><h1>Aktif Masalar</h1></div>
            <span className="table-count">{tables.length}</span>
          </div>
          <div className={`cashier-live-status ${connected ? "connected" : ""}`}>
            <span /> {connected ? "Canlı Bağlantı" : "Bağlanıyor"}
          </div>
          {serviceRequests.length > 0 && (
            <section className="cashier-request-panel" aria-label="Hesap istekleri">
              <h2><BellRing size={16} /> Hesap İstekleri <span>{serviceRequests.length}</span></h2>
              {serviceRequests.map((request) => (
                <article className="cashier-request-card" key={request.id}>
                  <strong>Masa {request.table.number}</strong>
                  <small>{request.status === "ACKNOWLEDGED" ? "İlgileniliyor" : "Hesap bekliyor"}</small>
                  <button
                    type="button"
                    aria-label={`Masa ${request.table.number} hesap isteğini kapat`}
                    disabled={resolvingRequestId === request.id}
                    onClick={() => void resolveServiceRequest(request.id)}
                  >
                    {resolvingRequestId === request.id ? <Loader2 className="spin" size={14} /> : <Check size={14} />}
                    İlgilenildi
                  </button>
                </article>
              ))}
            </section>
          )}
          {syncError && <p className="inline-error" role="alert">{syncError}</p>}
          {loading ? (
            <LoadingSkeleton count={3} compact label="Masalar yükleniyor" />
          ) : tables.length === 0 ? (
            <EmptyState
              icon={<Receipt size={25} />}
              title="Açık adisyon yok"
              description="Yeni sipariş geldiğinde masa burada görünür."
              className="cashier-sidebar-empty"
            />
          ) : (
            <div className="cashier-table-list">
              {tables.map((table) => (
                <button
                  className={`cashier-table-option ${table.checkId === selectedCheckId ? "active" : ""}`}
                  key={table.checkId}
                  onClick={() => {
                    setSelectedCheckId(table.checkId);
                    setSelectedQuantities({});
                    setMessage("");
                  }}
                >
                  <span className="cashier-table-icon"><Receipt size={18} /></span>
                  <span className="cashier-table-copy">
                    <strong>Masa {table.number}</strong>
                    <small>Adisyon #{table.checkNumber}{table.status === "BILL_REQUESTED" ? " · Hesap istendi" : ""}</small>
                  </span>
                  <b>{formatTryMinorUnits(toMinorUnits(table.amountDue))}</b>
                </button>
              ))}
            </div>
          )}
        </aside>

        <section className="cashier-main">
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
          {error && <div className="ops-alert" role="alert">{error}</div>}
          {message && <div className="ops-success" role="status"><Check size={16} /> {message}</div>}
          {!loading && selectedTable ? (
            <>
              <div className="bill-heading">
                <div>
                  <span className="eyebrow muted-eyebrow">ADİSYON #{selectedTable.checkNumber}</span>
                  <h2>Masa {selectedTable.number}</h2>
                </div>
                <span className="bill-open-label"><span /> Hesap Açık</span>
              </div>
              <div className="bill-items">
                {selectedTable.orders.map((order) => (
                  <section className="bill-order" key={order.id}>
                    <div className="bill-order-heading">
                      <strong>Sipariş Turu #{order.orderNumber}</strong>
                      <span>{new Date(order.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    {order.items.map((item) => {
                      const remaining = remainingQuantity(item);
                      if (remaining === 0) return null;
                      const selected = selectedQuantities[item.id] ?? 0;
                      return (
                        <div className="bill-item" key={item.id}>
                          <input
                            type="checkbox"
                            aria-label={`${item.menuItem.name} seç`}
                            checked={selected === remaining}
                            onChange={() => setItemQuantity(item, selected === remaining ? 0 : remaining)}
                          />
                          <span className="bill-item-name">
                            <strong>{item.quantity}× {item.menuItem.name}</strong>
                            {item.paidQuantity > 0 && <small>{item.paidQuantity} adet ödendi · {remaining} adet kaldı</small>}
                            {item.modifiers.length > 0 && <small>{item.modifiers.map((modifier) => modifier.optionName).join(", ")}</small>}
                            {item.note && <small>Not: {item.note}</small>}
                          </span>
                          <span className="bill-item-price">
                            {formatTryMinorUnits(itemUnitPrice(item) * remaining)}
                          </span>
                          <div className="quantity-control">
                            <button
                              onClick={() => setItemQuantity(item, selected - 1)}
                              disabled={selected === 0}
                              aria-label={`${item.menuItem.name} tahsilat adedini azalt`}
                            >
                              <span aria-hidden="true">−</span>
                            </button>
                            <span>{selected}</span>
                            <button
                              onClick={() => setItemQuantity(item, selected + 1)}
                              disabled={selected === remaining}
                              aria-label={`${item.menuItem.name} tahsilat adedini artır`}
                            >
                              <span aria-hidden="true">+</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </section>
                ))}
                {billItems.length === 0 && <div className="cashier-empty-bill">Bu adisyonda ödenmemiş ürün bulunmuyor.</div>}
              </div>
              <div className="bill-payment">
                <label className="admin-field cashier-payment-method">
                  <span>Tahsilat yöntemi</span>
                  <select
                    value={method}
                    onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                  >
                    <option value="CASH">Nakit</option>
                    <option value="CREDIT_CARD">Kredi kartı</option>
                    <option value="MEAL_CARD">Yemek kartı</option>
                  </select>
                </label>
                <div className="selected-total"><span>Seçilen ürünler</span><strong>{formatTryMinorUnits(selectedTotal)}</strong></div>
                <div className="bill-total"><span>Adisyon bakiyesi</span><strong>{formatTryMinorUnits(total)}</strong></div>
                <button
                  className="partial-pay-button"
                  disabled={paying || Object.keys(selectedQuantities).length === 0}
                  onClick={() => void submitPayment("PARTIAL")}
                >
                  {paying ? <Loader2 className="spin" size={17} /> : <Wallet size={17} />}
                  Seçilen adetleri tahsil et
                </button>
                <button
                  className="full-pay-button"
                  disabled={paying || billItems.length === 0}
                  onClick={() => void submitPayment("FULL")}
                >
                  {paying ? <Loader2 className="spin" size={17} /> : <CreditCard size={17} />}
                  Tüm adisyonu tahsil et
                </button>
              </div>
            </>
          ) : !loading ? (
            <EmptyState
              icon={<Receipt size={28} />}
              title="Ödenecek adisyon yok"
              description="Aktif bir masa seçtiğinizde adisyon burada görünür."
              className="cashier-empty"
            />
          ) : <LoadingSkeleton count={2} label="Adisyon yükleniyor" />}
        </section>
      </section>
    </main>
  );
}
