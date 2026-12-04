"use client";

import { Bell, Loader2, MapPin, Receipt, Utensils } from "lucide-react";
import type { TableStatus } from "@/components/menu/types";

export function MenuHeader({
  tableNumber,
  tableStatus,
  requestingService,
  onRequestService,
}: {
  tableNumber: number | null;
  tableStatus: TableStatus | null;
  requestingService: boolean;
  onRequestService: (type: "CALL_WAITER" | "REQUEST_BILL") => void;
}) {
  return (
    <>
      <header className="menu-header">
        <div className="menu-header-inner">
          <div className="menu-brand" aria-label="Lokanta QR Menü">
            <span className="menu-brand-badge" aria-hidden="true">
              <Utensils size={16} />
            </span>
            <span className="menu-brand-name">
              lokanta<span className="menu-brand-dot">.</span>
            </span>
          </div>

          {tableNumber !== null ? (
            <div className="menu-table-pill" aria-label={`Masa ${tableNumber}`}>
              <MapPin size={14} aria-hidden="true" />
              <span>Masa {tableNumber}</span>
            </div>
          ) : (
            <span className="menu-table-pill pending">Doğrulanıyor</span>
          )}
        </div>
      </header>

      {tableNumber !== null && (
        <div className="menu-service-bar">
          <div className="menu-service-actions">
            <button
              type="button"
              className="menu-secondary-btn"
              disabled={requestingService}
              onClick={() => onRequestService("CALL_WAITER")}
            >
              {requestingService ? (
                <Loader2 className="spin" size={14} />
              ) : (
                <Bell size={14} aria-hidden="true" />
              )}
              <span>Garson Çağır</span>
            </button>
            <button
              type="button"
              className="menu-secondary-btn"
              disabled={requestingService || tableStatus === "BILL_REQUESTED"}
              onClick={() => onRequestService("REQUEST_BILL")}
            >
              {requestingService ? (
                <Loader2 className="spin" size={14} />
              ) : (
                <Receipt size={14} aria-hidden="true" />
              )}
              <span>
                {tableStatus === "BILL_REQUESTED" ? "Hesap İstendi" : "Hesap İste"}
              </span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
