"use client";

import Image from "next/image";
import { Minus, Plus, SlidersHorizontal, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import type { MenuItem } from "@/components/menu/types";
import { MAX_ORDER_LINE_QUANTITY } from "@/components/menu/types";
import { formatTryMinorUnits, toMinorUnits } from "@/lib/money";

export function ProductCard({
  menuItem,
  quantityInCart,
  remainingStock,
  onQuickAdd,
  onQuickDecrement,
  onOpenOptions,
}: {
  menuItem: MenuItem;
  quantityInCart: number;
  remainingStock: number | null;
  onQuickAdd: (item: MenuItem) => void;
  onQuickDecrement: (item: MenuItem) => void;
  onOpenOptions: (item: MenuItem) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const hasModifiers = menuItem.modifierGroups.length > 0;
  const stockExhausted = remainingStock !== null && remainingStock <= 0;
  const maxReached =
    stockExhausted || quantityInCart >= MAX_ORDER_LINE_QUANTITY;
  const imageUrl = menuItem.imageUrl?.trim() ?? "";
  const isLocalMenuImage = imageUrl.startsWith("/menu/");
  const isRemoteHttpsImage = imageUrl.startsWith("https://");

  return (
    <article className="menu-card">
      <div className="menu-card-media">
        {imageUrl && !imageFailed && isLocalMenuImage ? (
          <Image
            src={imageUrl}
            alt={menuItem.name}
            fill
            sizes="(max-width: 699px) 100vw, (max-width: 1079px) 50vw, 33vw"
            className="menu-card-img"
            onError={() => setImageFailed(true)}
          />
        ) : imageUrl && !imageFailed && isRemoteHttpsImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={menuItem.name}
            loading="lazy"
            className="menu-card-img"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="menu-card-placeholder" aria-hidden="true">
            <span className="menu-card-placeholder-icon">
              <UtensilsCrossed size={24} />
            </span>
          </div>
        )}
        {remainingStock !== null && remainingStock <= 5 && (
          <span className={`menu-stock-badge ${stockExhausted ? "exhausted" : ""}`}>
            {stockExhausted ? "Tükendi" : `Son ${remainingStock} adet`}
          </span>
        )}
      </div>

      <div className="menu-card-body">
        <div className="menu-card-copy">
          <h3>{menuItem.name}</h3>
          <p>{menuItem.description || "Şefin özenle hazırladığı taze lezzet."}</p>
        </div>

        <div className="menu-card-footer">
          <strong className="menu-card-price">
            {formatTryMinorUnits(toMinorUnits(menuItem.price))}
          </strong>

          {hasModifiers ? (
            <button
              type="button"
              className="menu-option-btn"
              disabled={stockExhausted}
              onClick={() => onOpenOptions(menuItem)}
              aria-label={`${menuItem.name} seçeneklerini belirle`}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>
                {stockExhausted
                  ? "Tükendi"
                  : quantityInCart > 0
                    ? `Ekle (${quantityInCart})`
                    : "Seçenekler"}
              </span>
            </button>
          ) : quantityInCart > 0 ? (
            <div className="menu-card-stepper" aria-label={`${menuItem.name} sepet adedi`}>
              <button
                type="button"
                className="menu-stepper-btn"
                onClick={() => onQuickDecrement(menuItem)}
                aria-label={`${menuItem.name} bir azalt`}
              >
                <Minus size={16} />
              </button>
              <span className="menu-stepper-count">{quantityInCart}</span>
              <button
                type="button"
                className="menu-stepper-btn"
                disabled={maxReached}
                onClick={() => onQuickAdd(menuItem)}
                aria-label={`${menuItem.name} bir artır`}
              >
                <Plus size={16} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="menu-quick-add-btn"
              disabled={stockExhausted}
              onClick={() => onQuickAdd(menuItem)}
              aria-label={`${menuItem.name} sepete ekle`}
            >
              <Plus size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
