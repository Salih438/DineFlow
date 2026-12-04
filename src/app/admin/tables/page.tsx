"use client";

import { Archive, Loader2, Plus, QrCode, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ApiHttpError, readApiJson, redirectToLogin } from "@/lib/client-http";

type TableRecord = {
  id: string;
  number: number;
  status: "AVAILABLE" | "OCCUPIED" | "BILL_REQUESTED";
  isActive: boolean;
  zoneId: string | null;
  zone: { id: string; name: string } | null;
};

type ZoneRecord = { id: string; name: string; sortOrder: number };

export default function AdminTablesPage() {
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [zones, setZones] = useState<ZoneRecord[]>([]);
  const [tableNumber, setTableNumber] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyTableId, setBusyTableId] = useState("");
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [notice, setNotice] = useState("");

  const loadTables = useCallback(async () => {
    const [tableResponse, zoneResponse] = await Promise.all([
      fetch("/api/admin/tables", { cache: "no-store" }),
      fetch("/api/admin/zones", { cache: "no-store" }),
    ]);
    const [tablesData, zonesData] = await Promise.all([
      readApiJson<TableRecord[]>(tableResponse, "Masa bilgileri yüklenemedi."),
      readApiJson<ZoneRecord[]>(zoneResponse, "Bölge bilgileri yüklenemedi."),
    ]);
    setTables(tablesData);
    setZones(zonesData);
  }, []);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    async function poll() {
      let shouldContinue = true;
      try {
        await loadTables();
        if (active) setSyncError("");
      } catch (pollError) {
        if (!active) return;
        if (pollError instanceof ApiHttpError && pollError.status === 401) {
          shouldContinue = false;
          redirectToLogin();
          return;
        }
        if (pollError instanceof ApiHttpError && pollError.status === 403) {
          shouldContinue = false;
          setSyncError("");
          setError(pollError.message);
          return;
        }
        setSyncError("Masa bağlantısı kesildi. Yeniden deneniyor...");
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

  async function addTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          number: Number(tableNumber),
          zoneId: zoneId || null,
        }),
      });
      const table = await readApiJson<TableRecord>(response, "Masa eklenemedi.");
      setTableNumber("");
      await loadTables();
      setNotice(`Masa ${table.number} eklendi.`);
    } catch (addError) {
      if (addError instanceof ApiHttpError && addError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(addError instanceof Error ? addError.message : "Masa eklenemedi.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteTable(table: TableRecord) {
    if (!window.confirm(`Masa ${table.number} arşivlensin veya silinsin mi?`)) return;
    setBusyTableId(table.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/tables/${table.id}`, { method: "DELETE" });
      const result = await readApiJson<{ deleted: boolean; archived: boolean }>(
        response,
        "Masa silinemedi.",
      );
      if (result.archived) {
        setTables((current) => current.map((item) =>
          item.id === table.id ? { ...item, isActive: false } : item,
        ));
        setNotice(`Masa ${table.number} geçmiş siparişleri korumak için arşivlendi.`);
      } else {
        setTables((current) => current.filter((item) => item.id !== table.id));
        setNotice(`Masa ${table.number} silindi.`);
      }
    } catch (deleteError) {
      if (deleteError instanceof ApiHttpError && deleteError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(deleteError instanceof Error ? deleteError.message : "Masa silinemedi.");
    } finally {
      setBusyTableId("");
    }
  }

  async function restoreTable(table: TableRecord) {
    setBusyTableId(table.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/tables/${table.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true }),
      });
      await readApiJson<TableRecord>(response, "Masa etkinleştirilemedi.");
      setTables((current) => current.map((item) =>
        item.id === table.id ? { ...item, isActive: true } : item,
      ));
      setNotice(`Masa ${table.number} yeniden etkinleştirildi.`);
    } catch (restoreError) {
      if (restoreError instanceof ApiHttpError && restoreError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(restoreError instanceof Error ? restoreError.message : "Masa etkinleştirilemedi.");
    } finally {
      setBusyTableId("");
    }
  }

  return (
    <main className="admin-tables-page">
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
        {syncError && <div className="ops-alert" role="alert">{syncError}</div>}
        {notice && <div className="ops-success" role="status">{notice}</div>}

        <form className="add-table-form" onSubmit={(event) => void addTable(event)}>
          <div className="add-table-copy"><span className="form-icon"><Plus size={18} /></span><div><h2>Yeni masa ekle</h2><p>Her masa için benzersiz bir numara belirleyin.</p></div></div>
          <label className="admin-field"><span>Masa numarası</span><input type="number" min="1" step="1" required value={tableNumber} onChange={(event) => setTableNumber(event.target.value)} placeholder="Örn. 11" /></label>
          <label className="admin-field"><span>Bölge</span><select value={zoneId} onChange={(event) => setZoneId(event.target.value)}><option value="">Bölge seçin</option>{zones.map((zone) => <option value={zone.id} key={zone.id}>{zone.name}</option>)}</select></label>
          <button type="submit" className="admin-submit-button" disabled={saving}>{saving ? <Loader2 className="spin" size={16} /> : <Plus size={16} />} Masa Ekle</button>
        </form>

        <div className="admin-products-heading table-list-heading">
          <div><span className="eyebrow muted-eyebrow">RESTORAN PLANI</span><h2>Tüm Masalar</h2></div>
          <span>{tables.length} masa</span>
        </div>
        {loading ? (
          <LoadingSkeleton count={4} label="Masalar yükleniyor" />
        ) : tables.length === 0 ? (
          <EmptyState
            icon={<QrCode size={26} />}
            title="Henüz masa yok"
            description="Yeni masa eklediğinizde QR kodu otomatik oluşturulabilir."
          />
        ) : (
          <div className="admin-table-grid">
            {tables.map((table) => (
              <article className="admin-table-card" key={table.id}>
                <span className="admin-table-card-icon"><QrCode size={19} /></span>
                <div className="admin-table-card-details"><span>{table.zone?.name ?? "Bölgesiz"}</span><strong>Masa {table.number}</strong></div>
                <span className={`table-status ${!table.isActive ? "table-archived" : table.status === "AVAILABLE" ? "table-available" : "table-occupied"}`}>
                  <i /> {!table.isActive ? "Arşiv" : table.status === "AVAILABLE" ? "Boş" : "Dolu"}
                </span>
                <button
                  className={`remove-item-button table-delete-button ${table.isActive ? "" : "restore-table-button"}`}
                  aria-label={table.isActive ? `Masa ${table.number} arşivle veya sil` : `Masa ${table.number} yeniden etkinleştir`}
                  title={!table.isActive ? "Masayı yeniden etkinleştir" : table.status === "OCCUPIED" ? "Dolu masa arşivlenemez" : "Masayı arşivle veya sil"}
                  disabled={(table.isActive && table.status !== "AVAILABLE") || busyTableId === table.id}
                  onClick={() => void (table.isActive ? deleteTable(table) : restoreTable(table))}
                >
                  {busyTableId === table.id
                    ? <Loader2 className="spin" size={17} />
                    : table.isActive ? <Archive size={17} /> : <RotateCcw size={17} />}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
