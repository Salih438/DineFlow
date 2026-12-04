"use client";

import { Printer, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ApiHttpError, readApiJson, redirectToLogin } from "@/lib/client-http";

type RestaurantTable = {
  id: string;
  number: number;
  status: "AVAILABLE" | "OCCUPIED" | "BILL_REQUESTED";
  qrToken: string;
  zone: { id: string; name: string } | null;
};

export default function QrAdminPage() {
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [origin, setOrigin] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    setOrigin(window.location.origin);

    async function pollTables() {
      let shouldContinue = true;
      try {
        const response = await fetch("/api/admin/tables", { cache: "no-store" });
        const data = await readApiJson<RestaurantTable[]>(
          response,
          "Masa listesi alınamadı.",
        );
        if (active) {
          setTables(data);
          setError("");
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
        setError("Masa bağlantısı kesildi. Yeniden deneniyor...");
      } finally {
        if (active) {
          setLoading(false);
          if (shouldContinue) timer = window.setTimeout(pollTables, 4000);
        }
      }
    }

    void pollTables();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  return (
    <main className="qr-admin-page">
      <section className="qr-admin-content">
        <div className="qr-page-title">
          <div>
            <span className="eyebrow muted-eyebrow">MASA YÖNETİMİ</span>
            <h1>Masa QR Kodları</h1>
            <p>Her masaya ait QR kodu yazdırıp masalara yerleştirin.</p>
          </div>
          <button className="print-button" onClick={() => window.print()}><Printer size={17} /> Yazdır</button>
        </div>
        {error && <div className="ops-alert" role="alert">{error}</div>}
        {loading ? (
          <LoadingSkeleton count={4} label="Masa QR kodları yükleniyor" />
        ) : tables.length === 0 ? (
          <EmptyState
            icon={<QrCode size={27} />}
            title="Aktif masa bulunamadı"
            description="QR kod oluşturmak için önce masa yönetiminden masa ekleyin."
          />
        ) : (
          <div className="qr-card-grid">
            {tables.map((table) => {
              const url = `${origin}/menu?token=${encodeURIComponent(table.qrToken)}`;
              return (
                <article className="qr-table-card" key={table.id}>
                  <div className="qr-code-frame"><QRCodeSVG value={url} size={166} level="M" includeMargin /></div>
                  <h2>Masa {table.number}</h2>
                  <span className="qr-zone-label">{table.zone?.name ?? "Bölge atanmamış"}</span>
                  <p>Kameranızla taratın ve menüye ulaşın.</p>
                  <span className="qr-table-url">{url}</span>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
