"use client";

import { CheckCircle2, X } from "lucide-react";
import { useRef } from "react";
import type { ConfirmedOrder } from "@/components/menu/types";
import { useDialogA11y } from "@/components/menu/useDialogA11y";
import { formatTryMinorUnits, toMinorUnits } from "@/lib/money";

export function OrderConfirmationModal({
  order,
  onClose,
}: {
  order: ConfirmedOrder | null;
  onClose: () => void;
}) {
  const modalRef = useRef<HTMLElement>(null);
  const actionButtonRef = useRef<HTMLButtonElement>(null);

  useDialogA11y({
    open: order !== null,
    containerRef: modalRef,
    initialFocusRef: actionButtonRef,
    onClose,
  });

  if (!order) return null;

  return (
    <div className="modal-backdrop table-backdrop menu-modal-backdrop" onClick={onClose}>
      <section
        ref={modalRef}
        className="table-modal confirmation-modal menu-confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-confirm-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="menu-close-btn confirmation-close"
          onClick={onClose}
          aria-label="Onay ekranını kapat"
        >
          <X size={18} />
        </button>
        <div className="modal-emblem confirmation-emblem" aria-hidden="true">
          <CheckCircle2 size={28} />
        </div>
        <span className="menu-sheet-kicker">SİPARİŞ ALINDI</span>
        <h2 id="order-confirm-title">Siparişiniz mutfağa iletildi</h2>
        <p>Masadaki siparişiniz kaydedildi ve hazırlık sırasına alındı.</p>

        <dl className="confirmation-summary">
          <div>
            <dt>Masa</dt>
            <dd>Masa {order.tableNumber}</dd>
          </div>
          <div>
            <dt>Sipariş Turu</dt>
            <dd>#{order.orderNumber}</dd>
          </div>
          <div>
            <dt>Ürün Adedi</dt>
            <dd>{order.itemCount} ürün</dd>
          </div>
          <div>
            <dt>Toplam Tutar</dt>
            <dd>{formatTryMinorUnits(toMinorUnits(order.totalAmount))}</dd>
          </div>
        </dl>

        <button
          ref={actionButtonRef}
          type="button"
          className="menu-primary-btn"
          onClick={onClose}
        >
          Menüye Dön
        </button>
      </section>
    </div>
  );
}
