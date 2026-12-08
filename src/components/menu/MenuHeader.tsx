"use client";

import { Bell, ChevronDown, HelpCircle, Loader2, MapPin, Receipt, Utensils } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
  const [helpOpen, setHelpOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!helpOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        actionsRef.current &&
        event.target instanceof Node &&
        !actionsRef.current.contains(event.target)
      ) {
        setHelpOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setHelpOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [helpOpen]);

  return (
    <header className="menu-header">
      <div className="menu-header-inner">
        <div className="menu-brand" aria-label="Lokanta QR Menü">
          <span className="menu-brand-badge" aria-hidden="true">
            <Utensils size={16} />
          </span>
          <span>
            lokanta<span className="menu-brand-dot">.</span>
          </span>
        </div>

        <div className="menu-header-actions" ref={actionsRef}>
          {tableNumber !== null ? (
            <>
              <div className="menu-table-pill" aria-label={`Masa ${tableNumber}`}>
                <MapPin size={14} aria-hidden="true" />
                <span>Masa {tableNumber}</span>
              </div>
              <button
                type="button"
                className="menu-help-btn"
                aria-expanded={helpOpen}
                aria-haspopup="menu"
                disabled={requestingService}
                onClick={() => setHelpOpen((open) => !open)}
              >
                {requestingService ? (
                  <Loader2 className="spin" size={15} />
                ) : (
                  <HelpCircle size={15} aria-hidden="true" />
                )}
                <span>Yardım</span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>

              {helpOpen && (
                <div className="menu-help-popover" role="menu" aria-label="Masa yardımı">
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-help-item"
                    disabled={requestingService}
                    onClick={() => {
                      setHelpOpen(false);
                      onRequestService("CALL_WAITER");
                    }}
                  >
                    <Bell size={16} aria-hidden="true" />
                    <span>Garson Çağır</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-help-item"
                    disabled={requestingService || tableStatus === "BILL_REQUESTED"}
                    onClick={() => {
                      setHelpOpen(false);
                      onRequestService("REQUEST_BILL");
                    }}
                  >
                    <Receipt size={16} aria-hidden="true" />
                    <span>
                      {tableStatus === "BILL_REQUESTED" ? "Hesap İstendi" : "Hesap İste"}
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <span className="menu-table-pill pending">QR Bekleniyor</span>
          )}
        </div>
      </div>
    </header>
  );
}
