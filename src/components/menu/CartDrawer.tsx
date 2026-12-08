"use client";

import { Loader2, MessageSquarePlus, Minus, Plus, ShoppingBag, X } from "lucide-react";
import { useRef, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import {
  type CartLine,
  getMaxQuantityForLine,
  lineUnitPrice,
} from "@/components/menu/types";
import { useDialogA11y } from "@/components/menu/useDialogA11y";
import { formatTryMinorUnits } from "@/lib/money";

export function CartDrawer({
  open,
  cart,
  itemCount,
  totalAmount,
  submitting,
  qrToken,
  error,
  onClose,
  onChangeQuantity,
  onUpdateNote,
  onSubmitOrder,
}: {
  open: boolean;
  cart: CartLine[];
  itemCount: number;
  totalAmount: number;
  submitting: boolean;
  qrToken: string;
  error: string;
  onClose: () => void;
  onChangeQuantity: (key: string, change: number) => void;
  onUpdateNote: (key: string, note: string) => void;
  onSubmitOrder: () => void;
}) {
  const [openNoteKeys, setOpenNoteKeys] = useState<Record<string, boolean>>({});
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useDialogA11y({
    open,
    containerRef: drawerRef,
    initialFocusRef: closeButtonRef,
    onClose,
    closeDisabled: submitting,
  });

  if (!open) return null;

  return (
    <div
      className="modal-backdrop drawer-backdrop"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <section
        ref={drawerRef}
        className="menu-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="menu-sheet-handle" />
        <div className="menu-sheet-header">
          <div>
            <span className="menu-sheet-kicker">SİPARİŞ ÖZETİ</span>
            <h2 id="cart-title">
              Sepetiniz <span>({itemCount})</span>
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="menu-close-btn"
            disabled={submitting}
            onClick={onClose}
            aria-label="Sepeti kapat"
          >
            <X size={20} />
          </button>
        </div>

        <div className="drawer-items">
          {cart.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag size={24} />}
              title="Sepetiniz boş"
              description="Menüden ürün ekleyerek siparişinizi oluşturabilirsiniz."
              className="menu-empty-cart"
            />
          ) : (
            cart.map((line) => {
              const maxQuantity = getMaxQuantityForLine(line, cart);
              const atLimit = line.quantity >= maxQuantity;
              const noteVisible =
                Boolean(openNoteKeys[line.key]) || line.note.trim().length > 0;
              return (
                <article className="drawer-item" key={line.key}>
                  <div className="drawer-item-main">
                    <div className="drawer-item-copy">
                      <h3>{line.menuItem.name}</h3>
                      {line.modifiers.length > 0 && (
                        <p>{line.modifiers.map((option) => option.name).join(", ")}</p>
                      )}
                      <strong>
                        {formatTryMinorUnits(lineUnitPrice(line) * line.quantity)}
                      </strong>
                    </div>
                    <div className="menu-card-stepper">
                      <button
                        type="button"
                        className="menu-stepper-btn"
                        disabled={submitting}
                        onClick={() => onChangeQuantity(line.key, -1)}
                        aria-label={`${line.menuItem.name} adedini azalt`}
                      >
                        <Minus size={15} />
                      </button>
                      <span className="menu-stepper-count">{line.quantity}</span>
                      <button
                        type="button"
                        className="menu-stepper-btn"
                        disabled={submitting || atLimit}
                        onClick={() => onChangeQuantity(line.key, 1)}
                        aria-label={`${line.menuItem.name} adedini artır`}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>

                  {!noteVisible ? (
                    <button
                      type="button"
                      className="menu-note-toggle"
                      disabled={submitting}
                      onClick={() =>
                        setOpenNoteKeys((current) => ({ ...current, [line.key]: true }))
                      }
                    >
                      <MessageSquarePlus size={15} aria-hidden="true" />
                      <span>+ Not ekle</span>
                    </button>
                  ) : (
                    <label className="cart-note-field">
                      <span>Ürün notu</span>
                      <input
                        type="text"
                        maxLength={500}
                        disabled={submitting}
                        value={line.note}
                        placeholder="Örn. acısız, sos ayrı"
                        onChange={(event) => onUpdateNote(line.key, event.target.value)}
                      />
                    </label>
                  )}
                </article>
              );
            })
          )}
        </div>

        {error && (
          <p className="menu-inline-error" role="alert">
            {error}
          </p>
        )}

        <div className="drawer-bottom">
          <button
            type="button"
            className="menu-primary-btn"
            onClick={onSubmitOrder}
            disabled={itemCount === 0 || submitting || !qrToken}
          >
            {submitting ? (
              <>
                <Loader2 className="spin" size={18} /> Gönderiliyor...
              </>
            ) : (
              `Siparişi Gönder • ${formatTryMinorUnits(totalAmount)}`
            )}
          </button>
        </div>
      </section>
    </div>
  );
}
