"use client";

import { ArrowLeft, Loader2, Printer, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { LogoutButton } from "@/components/LogoutButton";

type RestaurantTable = {
  id: string;
  number: number;
  status: "AVAILABLE" | "OCCUPIED";
};

export default function QrAdminPage() {
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [origin, setOrigin] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setOrigin(window.location.origin);

    async function loadTables() {
      try {
        const response = await fetch("/api/tables", { cache: "no-store" });
        if (!response.ok) throw new Error("Masa listesi alınamadı.");
        const data = (await response.json()) as RestaurantTable[];
        if (active) setTables(data);
      } catch {
        if (active) setError("Masalar yüklenemedi. Lütfen tekrar deneyin.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadTables();
    return () => { active = false; };
  }, []);

  return (
    <main className="qr-admin-page">
      <header className="ops-header qr-screen-header">
        <a className="ops-back" href="/"><ArrowLeft size={17} /> Kontrol Paneli</a>
        <a className="brand-mark" href="/" aria-label="Lokanta kontrol paneli">
          <span className="brand-icon"><QrCode size={18} /></span>
          <span>lokanta<span className="brand-dot">.</span></span>
        </a>
        <div className="ops-header-actions"><button className="print-button" onClick={() => window.print()}><Printer size={16} /> Yazdır</button><LogoutButton /></div>
      </header>

      <section className="qr-admin-content">
        <div className="qr-page-title">
          <span className="eyebrow muted-eyebrow">MASA YÖNETİMİ</span>
          <h1>Masa QR Kodları</h1>
          <p>Her masaya ait QR kodu yazdırıp masalara yerleştirin.</p>
        </div>
        {error && <div className="ops-alert" role="alert">{error}</div>}
        {loading ? (
          <div className="ops-loading"><Loader2 className="spin" /> Masalar yükleniyor...</div>
        ) : tables.length === 0 ? (
          <div className="ops-empty"><h2>Masa bulunamadı</h2><p>QR kod oluşturmak için önce masaları ekleyin.</p></div>
        ) : (
          <div className="qr-card-grid">
            {tables.map((table) => {
              const url = `${origin}/menu?table=${table.number}`;
              return (
                <article className="qr-table-card" key={table.id}>
                  <div className="qr-code-frame"><QRCodeSVG value={url} size={166} level="M" includeMargin /></div>
                  <h2>Masa {table.number}</h2>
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
