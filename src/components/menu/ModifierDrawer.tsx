"use client";

import { MessageSquarePlus, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  chooseOptions,
  type MenuItem,
  type ModifierGroup,
  type ModifierOption,
} from "@/components/menu/types";
import { useDialogA11y } from "@/components/menu/useDialogA11y";
import { formatTryMinorUnits, toMinorUnits } from "@/lib/money";

function buildInitialSelections(item: MenuItem | null): Record<string, string[]> {
  if (!item) return {};
  const initial: Record<string, string[]> = {};
  for (const { modifierGroup } of item.modifierGroups) {
    if (
      (modifierGroup.isRequired || modifierGroup.minSelect >= 1) &&
      modifierGroup.maxSelect === 1 &&
      modifierGroup.options.length > 0
    ) {
      initial[`${item.id}:${modifierGroup.id}`] = [modifierGroup.options[0].id];
    }
  }
  return initial;
}

export function ModifierDrawer({
  item,
  remainingStock,
  onClose,
  onConfirm,
}: {
  item: MenuItem | null;
  remainingStock: number | null;
  onClose: () => void;
  onConfirm: (item: MenuItem, chosen: ModifierOption[], note: string) => void;
}) {
  const [draftOptions, setDraftOptions] = useState<Record<string, string[]>>(() =>
    buildInitialSelections(item),
  );
  const [draftNote, setDraftNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [modifierError, setModifierError] = useState("");
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useDialogA11y({
    open: item !== null,
    containerRef: drawerRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  if (!item) return null;

  const stockExhausted = remainingStock !== null && remainingStock <= 0;

  function toggleDraftModifier(group: ModifierGroup, optionId: string) {
    if (!item) return;
    const key = `${item.id}:${group.id}`;
    setModifierError("");
    setDraftOptions((current) => {
      const selected = current[key] ?? [];
      const next = selected.includes(optionId)
        ? group.maxSelect === 1 && (group.isRequired || group.minSelect >= 1)
          ? selected
          : selected.filter((id) => id !== optionId)
        : group.maxSelect === 1
          ? [optionId]
          : selected.length < group.maxSelect
            ? [...selected, optionId]
            : selected;
      return { ...current, [key]: next };
    });
  }

  function handleConfirm() {
    if (!item) return;
    if (stockExhausted) {
      setModifierError(`"${item.name}" için günlük stok sınırına ulaşıldı.`);
      return;
    }
    try {
      const chosen = chooseOptions(item, draftOptions);
      onConfirm(item, chosen, draftNote);
    } catch (selectionError) {
      setModifierError(
        selectionError instanceof Error
          ? selectionError.message
          : "Ürün seçeneklerini tamamlayın.",
      );
    }
  }

  const configuredTotal =
    toMinorUnits(item.price) +
    item.modifierGroups.reduce(
      (sum, { modifierGroup }) =>
        sum +
        modifierGroup.options
          .filter((option) =>
            (draftOptions[`${item.id}:${modifierGroup.id}`] ?? []).includes(
              option.id,
            ),
          )
          .reduce(
            (groupSum, option) => groupSum + toMinorUnits(option.priceDelta),
            0,
          ),
      0,
    );

  return (
    <div
      className="modal-backdrop drawer-backdrop menu-modal-backdrop"
      onClick={onClose}
    >
      <section
        ref={drawerRef}
        className="menu-sheet modifier-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modifier-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="menu-sheet-handle" />
        <div className="menu-sheet-header">
          <div>
            <span className="menu-sheet-kicker">ÜRÜN SEÇENEKLERİ</span>
            <h2 id="modifier-title">{item.name}</h2>
          </div>
          <button
            ref={closeButtonRef}
            className="menu-close-btn"
            type="button"
            onClick={onClose}
            aria-label="Seçenekleri kapat"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modifier-drawer-body">
          {item.modifierGroups.map(({ modifierGroup }) => {
            const key = `${item.id}:${modifierGroup.id}`;
            const selected = draftOptions[key] ?? [];
            return (
              <fieldset className="modifier-choice-group" key={modifierGroup.id}>
                <legend>
                  <span>{modifierGroup.name}</span>
                  <small>
                    {modifierGroup.isRequired ? "Zorunlu" : "İsteğe bağlı"}
                    {modifierGroup.maxSelect > 1
                      ? ` · En fazla ${modifierGroup.maxSelect}`
                      : ""}
                  </small>
                </legend>
                {modifierGroup.options.map((option) => (
                  <label className="modifier-choice" key={option.id}>
                    <input
                      type={modifierGroup.maxSelect === 1 ? "radio" : "checkbox"}
                      name={key}
                      checked={selected.includes(option.id)}
                      onChange={() =>
                        toggleDraftModifier(modifierGroup, option.id)
                      }
                    />
                    <span>{option.name}</span>
                    <strong>
                      {toMinorUnits(option.priceDelta) > 0
                        ? `+${formatTryMinorUnits(toMinorUnits(option.priceDelta))}`
                        : "Dahil"}
                    </strong>
                  </label>
                ))}
              </fieldset>
            );
          })}

          {!noteOpen ? (
            <button
              type="button"
              className="menu-note-toggle"
              onClick={() => setNoteOpen(true)}
            >
              <MessageSquarePlus size={16} aria-hidden="true" />
              <span>+ Not ekle</span>
            </button>
          ) : (
            <label className="modifier-note">
              <span>
                Ürün notu <small>(isteğe bağlı)</small>
              </span>
              <textarea
                maxLength={500}
                rows={2}
                value={draftNote}
                placeholder="Örn. soğansız olsun"
                onChange={(event) => setDraftNote(event.target.value)}
              />
            </label>
          )}

          {modifierError && (
            <p className="menu-inline-error" role="alert">
              {modifierError}
            </p>
          )}
        </div>

        <div className="modifier-drawer-footer">
          <button
            className="menu-primary-btn"
            type="button"
            disabled={stockExhausted}
            onClick={handleConfirm}
          >
            {stockExhausted
              ? "Stok Sınırında"
              : `Sepete Ekle • ${formatTryMinorUnits(configuredTotal)}`}
          </button>
        </div>
      </section>
    </div>
  );
}
