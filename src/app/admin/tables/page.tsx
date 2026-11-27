"use client";

import { ArrowLeft, Loader2, Plus, QrCode, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { LogoutButton } from "@/components/LogoutButton";

type TableRecord = {
  id: string;
  number: number;
  status: "AVAILABLE" | "OCCUPIED";
};

export default function AdminTablesPage() {
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [tableNumber, setTableNumber] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyTableId, setBusyTableId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadTables = useCallback(async () => {
    const response = await fetch("/api/tables", { cache: "no-store" });
    if (!response.ok) throw new Error("Masalar yüklenemedi.");
    setTables((await response.json()) as TableRecord[]);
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

  async function getApiError(response: Response, fallback: string) {
    const result = (await response.json()) as { error?: string };
    return result.error ?? fallback;
  }

  async function addTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number: Number(tableNumber) }),
      });
      if (!response.ok) throw new Error(await getApiError(response, "Masa eklenemedi."));
      const table = (await response.json()) as TableRecord;
      setTableNumber("");
      await loadTables();
      setNotice(`Masa ${table.number} eklendi.`);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Masa eklenemedi.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteTable(table: TableRecord) {
    if (!window.confirm(`Masa ${table.number} silinsin mi?`)) return;
    setBusyTableId(table.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/tables/${table.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await getApiError(response, "Masa silinemedi."));
      setTables((current) => current.filter((item) => item.id !== table.id));
      setNotice(`Masa ${table.number} silindi.`);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Masa silinemedi.");
    } finally {
      setBusyTableId("");
    }
  }

  return (
    <main className="admin-tables-page">
      <header className="ops-header">
        <a className="ops-back" href="/"><ArrowLeft size={17} /> Kontrol Paneli</a>
        <a className="brand-mark" href="/" aria-label="Lokanta kontrol paneli">
          <span className="brand-icon"><QrCode size={18} /></span>
          <span>lokanta<span className="brand-dot">.</span></span>
        </a>
        <div className="admin-header-actions"><span className="cashier-header-label"><span /> YÖNETİCİ</span><LogoutButton /></div>
      </header>

      <section className="admin-tables-content">
        <div className="admin-menu-heading">
          <div>
            <span className="eyebrow muted-eyebrow">MASA DÜZENİ</span>
            <h1>Masa Yönetimi</h1>
            <p>Masa numaralarını ve müsaitlik durumlarını yönetin.</p>
          </div>
          <a className="qr-shortcut" href="/admin/qr"><QrCode size={16} /> QR Kodları</a>
        </div>

        {error && <div className="ops-alert" role="alert">{error}</div>}
        {notice && <div className="ops-success" role="status">{notice}</div>}

        <form className="add-table-form" onSubmit={(event) => void addTable(event)}>
          <div className="add-table-copy"><span className="form-icon"><Plus size={18} /></span><div><h2>Yeni masa ekle</h2><p>Her masa için benzersiz bir numara belirleyin.</p></div></div>
          <label className="admin-field"><span>Masa numarası</span><input type="number" min="1" step="1" required value={tableNumber} onChange={(event) => setTableNumber(event.target.value)} placeholder="Örn. 11" /></label>
          <button type="submit" className="admin-submit-button" disabled={saving}>{saving ? <Loader2 className="spin" size={16} /> : <Plus size={16} />} Masa Ekle</button>
        </form>

        <div className="admin-products-heading table-list-heading">
          <div><span className="eyebrow muted-eyebrow">RESTORAN PLANI</span><h2>Tüm Masalar</h2></div>
          <span>{tables.length} masa</span>
        </div>
        {loading ? (
          <div className="ops-loading"><Loader2 className="spin" /> Masalar yükleniyor...</div>
        ) : tables.length === 0 ? (
          <div className="admin-empty">Henüz masa eklenmemiş.</div>
        ) : (
          <div className="admin-table-grid">
            {tables.map((table) => (
              <article className="admin-table-card" key={table.id}>
                <span className="admin-table-card-icon"><QrCode size={19} /></span>
                <div className="admin-table-card-details"><span>Masa</span><strong>{table.number}</strong></div>
                <span className={`table-status ${table.status === "AVAILABLE" ? "table-available" : "table-occupied"}`}>
                  <i /> {table.status === "AVAILABLE" ? "Boş" : "Dolu"}
                </span>
                <button
                  className="remove-item-button table-delete-button"
                  aria-label={`Masa ${table.number} sil`}
                  title={table.status === "OCCUPIED" ? "Dolu masa silinemez" : "Masayı sil"}
                  disabled={table.status !== "AVAILABLE" || busyTableId === table.id}
                  onClick={() => void deleteTable(table)}
                >
                  {busyTableId === table.id ? <Loader2 className="spin" size={15} /> : <Trash2 size={15} />}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
