"use client";

import { ArrowLeft, Check, CreditCard, Loader2, Receipt, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LogoutButton } from "@/components/LogoutButton";

type CashierItem = {
  id: string;
  quantity: number;
  note: string | null;
  unitPrice: string | number;
  menuItem: { id: string; name: string };
};

type CashierOrder = {
  id: string;
  status: string;
  createdAt: string;
  totalAmount: string | number;
  items: CashierItem[];
};

type CashierTable = {
  id: string;
  number: number;
  status: "OCCUPIED";
  orders: CashierOrder[];
};

const money = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 2,
});

export default function CashierPage() {
  const [tables, setTables] = useState<CashierTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState("");
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadTables = useCallback(async () => {
    const response = await fetch("/api/cashier", { cache: "no-store" });
    if (!response.ok) throw new Error("Kasa bilgileri alınamadı.");
    const data = (await response.json()) as CashierTable[];
    setTables(data);
    setSelectedTableId((current) =>
      data.some((table) => table.id === current) ? current : data[0]?.id ?? "",
    );
    setSelectedItemIds([]);
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        await loadTables();
      } catch {
        if (active) setError("Masalar yüklenemedi. Lütfen tekrar deneyin.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [loadTables]);

  const selectedTable = tables.find((table) => table.id === selectedTableId) ?? null;
  const billItems = useMemo(
    () => selectedTable?.orders.flatMap((order) => order.items) ?? [],
    [selectedTable],
  );
  const total = billItems.reduce(
    (sum, item) => sum + Number(item.unitPrice) * item.quantity,
    0,
  );
  const selectedTotal = billItems
    .filter((item) => selectedItemIds.includes(item.id))
    .reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);

  function toggleItem(itemId: string) {
    setSelectedItemIds((current) =>
      current.includes(itemId)
        ? current.filter((id) => id !== itemId)
        : [...current, itemId],
    );
  }

  async function submitPayment(mode: "FULL" | "PARTIAL") {
    if (!selectedTable || paying || (mode === "PARTIAL" && selectedItemIds.length === 0)) return;
    setPaying(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cashier/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          tableId: selectedTable.id,
          ...(mode === "PARTIAL" ? { itemIds: selectedItemIds } : {}),
        }),
      });
      const result = (await response.json()) as { error?: string; closed?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Ödeme tamamlanamadı.");
      setMessage(
        mode === "FULL" || result.closed
          ? `Masa ${selectedTable.number} hesabı kapatıldı.`
          : "Seçilen ürünlerin tahsilatı tamamlandı.",
      );
      await loadTables();
    } catch (paymentError) {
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
      <header className="ops-header">
        <a className="ops-back" href="/"><ArrowLeft size={17} /> Kontrol Paneli</a>
        <a className="brand-mark" href="/" aria-label="Lokanta kontrol paneli">
          <span className="brand-icon"><Receipt size={18} /></span>
          <span>lokanta<span className="brand-dot">.</span></span>
        </a>
        <div className="ops-header-actions"><div className="cashier-header-label"><span /> KASA</div><LogoutButton /></div>
      </header>

      <section className="cashier-layout">
        <aside className="cashier-sidebar">
          <div className="cashier-sidebar-title">
            <div><span className="eyebrow muted-eyebrow">HESAPLAR</span><h1>Aktif Masalar</h1></div>
            <span className="table-count">{tables.length}</span>
          </div>
          {loading ? (
            <div className="ops-loading small-loading"><Loader2 className="spin" /> Yükleniyor</div>
          ) : tables.length === 0 ? (
            <p className="cashier-no-tables">Şu anda açık masa yok.</p>
          ) : (
            <div className="cashier-table-list">
              {tables.map((table) => {
                const tableTotal = table.orders.flatMap((order) => order.items).reduce(
                  (sum, item) => sum + Number(item.unitPrice) * item.quantity,
                  0,
                );
                return (
                  <button
                    className={`cashier-table-option ${table.id === selectedTableId ? "active" : ""}`}
                    key={table.id}
                    onClick={() => { setSelectedTableId(table.id); setSelectedItemIds([]); setMessage(""); }}
                  >
                    <span className="cashier-table-icon"><Receipt size={18} /></span>
                    <span className="cashier-table-copy"><strong>Masa {table.number}</strong><small>{table.orders.length} açık sipariş</small></span>
                    <b>{money.format(tableTotal)}</b>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <section className="cashier-main">
          {error && <div className="ops-alert" role="alert">{error}</div>}
          {message && <div className="ops-success" role="status"><Check size={16} /> {message}</div>}
          {!loading && selectedTable ? (
            <>
              <div className="bill-heading">
                <div><span className="eyebrow muted-eyebrow">ADİSYON DETAYI</span><h2>Masa {selectedTable.number}</h2></div>
                <span className="bill-open-label"><span /> Hesap Açık</span>
              </div>
              <div className="bill-items">
                {selectedTable.orders.map((order) => (
                  <section className="bill-order" key={order.id}>
                    <div className="bill-order-heading">
                      <strong>Sipariş</strong>
                      <span>{new Date(order.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                    {order.items.map((item) => (
                      <label className="bill-item" key={item.id}>
                        <input
                          type="checkbox"
                          checked={selectedItemIds.includes(item.id)}
                          onChange={() => toggleItem(item.id)}
                        />
                        <span className="bill-item-name"><strong>{item.quantity}× {item.menuItem.name}</strong>{item.note && <small>Not: {item.note}</small>}</span>
                        <span className="bill-item-price">{money.format(Number(item.unitPrice) * item.quantity)}</span>
                      </label>
                    ))}
                  </section>
                ))}
                {billItems.length === 0 && <div className="cashier-empty-bill">Bu masada ödenmemiş ürün bulunmuyor.</div>}
              </div>
              <div className="bill-payment">
                <div className="selected-total"><span>Seçilen ürünler</span><strong>{money.format(selectedTotal)}</strong></div>
                <div className="bill-total"><span>Ödenecek Toplam</span><strong>{money.format(total)}</strong></div>
                <button
                  className="partial-pay-button"
                  disabled={paying || selectedItemIds.length === 0}
                  onClick={() => void submitPayment("PARTIAL")}
                >
                  {paying ? <Loader2 className="spin" size={17} /> : <Wallet size={17} />}
                  Seçilenleri Tahsil Et <small>(Alman Usulü)</small>
                </button>
                <button
                  className="full-pay-button"
                  disabled={paying || billItems.length === 0}
                  onClick={() => void submitPayment("FULL")}
                >
                  {paying ? <Loader2 className="spin" size={17} /> : <CreditCard size={17} />}
                  Tüm Hesabı Kapat (Nakit / Kart)
                </button>
              </div>
            </>
          ) : !loading ? (
            <div className="ops-empty cashier-empty">
              <span className="empty-illustration"><Receipt size={28} /></span>
              <h2>Ödenecek adisyon yok</h2>
              <p>Aktif bir masa seçtiğinizde adisyon burada görünür.</p>
            </div>
          ) : null}
        </section>
      </section>
    </main>
  );
}
