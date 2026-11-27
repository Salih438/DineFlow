"use client";

import {
  Check,
  CheckCircle2,
  ChefHat,
  ChevronRight,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  Utensils,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { formatTryMinorUnits, toMinorUnits } from "@/lib/money";

type ModifierOption = {
  id: string;
  name: string;
  priceDelta: string | number;
};

type ModifierGroup = {
  id: string;
  name: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  options: ModifierOption[];
};

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: string | number;
  imageUrl: string | null;
  dailyStock: number | null;
  modifierGroups: {
    sortOrder: number;
    modifierGroup: ModifierGroup;
  }[];
};

type Category = {
  id: string;
  name: string;
  sortOrder: number;
  menuItems: MenuItem[];
};

type CartLine = {
  key: string;
  menuItem: MenuItem;
  quantity: number;
  note: string;
  modifiers: ModifierOption[];
};

type TableStatus = "AVAILABLE" | "OCCUPIED" | "BILL_REQUESTED";

function lineUnitPrice(line: CartLine) {
  return (
    toMinorUnits(line.menuItem.price) +
    line.modifiers.reduce((sum, option) => sum + toMinorUnits(option.priceDelta), 0)
  );
}

export default function MenuPage() {
  const [qrToken, setQrToken] = useState("");
  const [tableNumber, setTableNumber] = useState<number | null>(null);
  const [tableStatus, setTableStatus] = useState<TableStatus | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string[]>>({});
  const [configuringItem, setConfiguringItem] = useState<MenuItem | null>(null);
  const [draftOptions, setDraftOptions] = useState<Record<string, string[]>>({});
  const [draftNote, setDraftNote] = useState("");
  const [modifierError, setModifierError] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [requestingService, setRequestingService] = useState(false);
  const [error, setError] = useState("");
  const [menuSyncError, setMenuSyncError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    setQrToken(token);

    async function syncMenu() {
      try {
        const response = await fetch(
          `/api/menu?token=${encodeURIComponent(token)}`,
          { cache: "no-store" },
        );
        const result = (await response.json()) as {
          error?: string;
          categories?: Category[];
          table?: { number: number; status: TableStatus };
        };
        if (!response.ok || !result.categories || !result.table) {
          throw new Error(result.error ?? "Masa QR kodu doğrulanamadı.");
        }
        if (active) {
          setCategories(result.categories);
          setTableNumber(result.table.number);
          setTableStatus(result.table.status);
          setError("");
          setMenuSyncError("");
        }
      } catch (loadError) {
        if (active) {
          const message =
            loadError instanceof Error
              ? loadError.message
              : "Menü yüklenemedi.";
          if (loading) setError(message);
          else setMenuSyncError(message);
        }
      } finally {
        if (active) {
          setLoading(false);
          timer = window.setTimeout(syncMenu, 5000);
        }
      }
    }

    if (!token) {
      setError("Bu menüyü görüntülemek için masadaki QR kodu tarayın.");
      setLoading(false);
    } else {
      void syncMenu();
    }

    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const visibleCategories = useMemo(
    () =>
      activeCategory === "all"
        ? categories
        : categories.filter((category) => category.id === activeCategory),
    [activeCategory, categories],
  );
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const totalAmount = cart.reduce(
    (sum, line) => sum + lineUnitPrice(line) * line.quantity,
    0,
  );

  function chooseOptions(
    item: MenuItem,
    selections: Record<string, string[]>,
  ) {
    return item.modifierGroups.flatMap(({ modifierGroup }) => {
      const selectedIds = selections[`${item.id}:${modifierGroup.id}`] ?? [];
      if (
        selectedIds.length < modifierGroup.minSelect ||
        selectedIds.length > modifierGroup.maxSelect ||
        (modifierGroup.isRequired && selectedIds.length === 0)
      ) {
        throw new Error(`"${modifierGroup.name}" seçimini tamamlayın.`);
      }
      return modifierGroup.options.filter((option) => selectedIds.includes(option.id));
    });
  }

  function toggleDraftModifier(
    item: MenuItem,
    group: ModifierGroup,
    optionId: string,
  ) {
    const key = `${item.id}:${group.id}`;
    setDraftOptions((current) => {
      const selected = current[key] ?? [];
      const next = selected.includes(optionId)
        ? selected.filter((id) => id !== optionId)
        : group.maxSelect === 1
          ? [optionId]
          : selected.length < group.maxSelect
            ? [...selected, optionId]
            : selected;
      return { ...current, [key]: next };
    });
  }

  function addToCart(
    menuItem: MenuItem,
    selections = selectedOptions,
    noteDraft = notes[menuItem.id] ?? "",
  ) {
    const chosen = chooseOptions(menuItem, selections);
    const note = noteDraft.trim();
    const key = `${menuItem.id}:${chosen.map((option) => option.id).sort().join(",")}:${note}`;
    setCart((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        return current.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [
        ...current,
        { key, menuItem, quantity: 1, note, modifiers: chosen },
      ];
    });
    setError("");
    setToast(`${menuItem.name} sepete eklendi.`);
  }

  function openOptions(item: MenuItem) {
    setConfiguringItem(item);
    setDraftOptions(selectedOptions);
    setDraftNote(notes[item.id] ?? "");
    setModifierError("");
    setError("");
  }

  function confirmOptions() {
    if (!configuringItem) return;
    try {
      chooseOptions(configuringItem, draftOptions);
      setSelectedOptions(draftOptions);
      setNotes((current) => ({ ...current, [configuringItem.id]: draftNote }));
      addToCart(configuringItem, draftOptions, draftNote);
      setConfiguringItem(null);
      setModifierError("");
    } catch (selectionError) {
      setModifierError(
        selectionError instanceof Error
          ? selectionError.message
          : "Ürün seçeneklerini tamamlayın.",
      );
    }
  }

  function changeQuantity(key: string, change: number) {
    setCart((current) =>
      current
        .map((line) =>
          line.key === key
            ? { ...line, quantity: line.quantity + change }
            : line,
        )
        .filter((line) => line.quantity > 0),
    );
  }

  async function submitOrder() {
    if (!qrToken || cart.length === 0 || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: qrToken,
          items: cart.map((line) => ({
            menuItemId: line.menuItem.id,
            quantity: line.quantity,
            note: line.note || null,
            modifierOptionIds: line.modifiers.map((option) => option.id),
            expectedUnitPrice: String(line.menuItem.price),
          })),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Sipariş oluşturulamadı.");
      setCart([]);
      setDrawerOpen(false);
      setToast("Siparişiniz mutfağa iletildi.");
    } catch (orderError) {
      setError(
        orderError instanceof Error
          ? orderError.message
          : "Siparişiniz oluşturulamadı. Lütfen tekrar deneyin.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function requestService(type: "CALL_WAITER" | "REQUEST_BILL") {
    if (!qrToken || requestingService) return;
    setRequestingService(true);
    setError("");
    try {
      const response = await fetch("/api/service-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: qrToken, type }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Talep iletilemedi.");
      if (type === "REQUEST_BILL") setTableStatus("BILL_REQUESTED");
      setToast(
        type === "CALL_WAITER"
          ? "Garson çağrınız iletildi."
          : "Hesap isteğiniz iletildi.",
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Talep iletilemedi.",
      );
    } finally {
      setRequestingService(false);
    }
  }

  return (
    <main className="menu-page">
      <header className="menu-header">
        <a className="brand-mark" href="/" aria-label="Lokanta ana sayfa">
          <span className="brand-icon"><Utensils size={19} /></span>
          <span>lokanta<span className="brand-dot">.</span></span>
        </a>
        <div className="restaurant-label">GÜNÜN MENÜSÜ</div>
        {tableNumber !== null ? (
          <div className="table-badge" aria-label={`Masa ${tableNumber}`}>
            <MapPin size={15} />
            Masa {tableNumber}
            <span className="lock-dot" />
          </div>
        ) : (
          <span className="table-prompt">QR kodu doğrulanıyor</span>
        )}
      </header>

      {toast && (
        <div className="app-toast" role="status" aria-live="polite">
          <CheckCircle2 size={20} />
          <span>{toast}</span>
          <button type="button" aria-label="Bildirimi kapat" onClick={() => setToast("")}>
            <X size={17} />
          </button>
        </div>
      )}

      <section className="menu-hero">
        <div className="hero-copy">
          <span className="eyebrow"><span /> TAZE • LEZZETLİ • SİZE ÖZEL</span>
          <h1>Bugün ne<br /><em>yemek istersiniz?</em></h1>
          <p>Mutfağımızdan sofranıza, özenle hazırlanan lezzetler.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-plate"><span>🍲</span></div>
          <span className="hero-leaf leaf-one">✦</span>
          <span className="hero-leaf leaf-two">✦</span>
          <div className="hero-stamp">AFİYET<br />OLSUN</div>
        </div>
      </section>

      <section className="menu-content" aria-label="Menü">
        <div className="section-heading">
          <div>
            <span className="eyebrow muted-eyebrow">ÖZENLE HAZIRLANDI</span>
            <h2>Menümüz</h2>
          </div>
          <span className="fresh-label"><span /> Taze hazırlandı</span>
        </div>

        {tableNumber !== null && (
          <div className="service-request-actions">
            <button type="button" disabled={requestingService} onClick={() => void requestService("CALL_WAITER")}>
              {requestingService ? <Loader2 className="spin" size={16} /> : <ChefHat size={16} />}
              Garson Çağır
            </button>
            <button type="button" disabled={requestingService || tableStatus === "BILL_REQUESTED"} onClick={() => void requestService("REQUEST_BILL")}>
              {requestingService ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
              {tableStatus === "BILL_REQUESTED" ? "Hesap İstendi" : "Hesap İste"}
            </button>
          </div>
        )}

        <nav className="category-tabs" aria-label="Menü kategorileri">
          <button
            className={`category-tab ${activeCategory === "all" ? "selected" : ""}`}
            onClick={() => setActiveCategory("all")}
          >
            Tümü
          </button>
          {categories.map((category) => (
            <button
              className={`category-tab ${activeCategory === category.id ? "selected" : ""}`}
              key={category.id}
              onClick={() => setActiveCategory(category.id)}
            >
              {category.name}
            </button>
          ))}
        </nav>

        {error && <p className="inline-error" role="alert">{error}</p>}
        {menuSyncError && <p className="inline-error" role="alert">{menuSyncError}</p>}
        {loading ? (
          <LoadingSkeleton count={4} label="Menü hazırlanıyor" />
        ) : !tableNumber ? (
          <EmptyState
            icon={<MapPin size={27} />}
            title="Masa QR kodu gerekli"
            description={error || "Sipariş vermek için masanızdaki QR kodu tarayın."}
          />
        ) : (
          <div className="product-list">
            {visibleCategories.map((category) => (
              <section className="product-category" key={category.id}>
                {activeCategory === "all" && (
                  <h3 className="category-title">{category.name}</h3>
                )}
                {category.menuItems.map((menuItem) => (
                  <article className="product-card" key={menuItem.id}>
                    <div className="product-image">
                      {menuItem.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={menuItem.imageUrl} alt="" />
                      ) : (
                        <span aria-hidden="true">🍽️</span>
                      )}
                    </div>
                    <div className="product-info">
                      <h3>{menuItem.name}</h3>
                      <p>{menuItem.description || "Özenle hazırlanmış, taze ve lezzetli."}</p>
                      {menuItem.modifierGroups.length === 0 && (
                        <label className="note-input-wrap">
                          <span>Ürün notu</span>
                          <input
                            type="text"
                            maxLength={500}
                            placeholder="Örn. soğansız olsun"
                            value={notes[menuItem.id] ?? ""}
                            onChange={(event) =>
                              setNotes((current) => ({
                                ...current,
                                [menuItem.id]: event.target.value,
                              }))
                            }
                          />
                        </label>
                      )}
                      <div className="product-buy-row">
                        <strong>{formatTryMinorUnits(toMinorUnits(menuItem.price))}</strong>
                        <button
                          className="add-button"
                          onClick={() => {
                            if (menuItem.modifierGroups.length > 0) {
                              openOptions(menuItem);
                            } else {
                              addToCart(menuItem);
                            }
                          }}
                          aria-label={`${menuItem.name} sepete ekle`}
                        >
                          {menuItem.modifierGroups.length > 0
                            ? <><SlidersHorizontal size={15} /> Seçenekleri Belirle</>
                            : <><Plus size={16} /> Ekle</>}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            ))}
            {categories.every((category) => category.menuItems.length === 0) && (
              <EmptyState
                icon={<Utensils size={27} />}
                title="Menü hazırlanıyor"
                description="Şu anda satışa açık ürün bulunmuyor."
                className="empty-menu"
              />
            )}
          </div>
        )}
      </section>

      {configuringItem && (
        <div
          className="modal-backdrop drawer-backdrop"
          onClick={() => setConfiguringItem(null)}
        >
          <section
            className="modifier-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modifier-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="drawer-handle" />
            <div className="drawer-heading">
              <div>
                <span className="eyebrow muted-eyebrow">TAM İSTEDİĞİNİZ GİBİ</span>
                <h2 id="modifier-title">{configuringItem.name}</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                onClick={() => setConfiguringItem(null)}
                aria-label="Seçenekleri kapat"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modifier-drawer-body">
              {configuringItem.modifierGroups.map(({ modifierGroup }) => {
                const key = `${configuringItem.id}:${modifierGroup.id}`;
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
                            toggleDraftModifier(configuringItem, modifierGroup, option.id)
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
              <label className="modifier-note">
                <span>Ürün notu <small>(isteğe bağlı)</small></span>
                <textarea
                  maxLength={500}
                  rows={2}
                  value={draftNote}
                  placeholder="Örn. soğansız olsun"
                  onChange={(event) => setDraftNote(event.target.value)}
                />
              </label>
              {modifierError && <p className="inline-error" role="alert">{modifierError}</p>}
            </div>
            <div className="modifier-drawer-footer">
              <span>
                Ürün toplamı
                <strong>
                  {formatTryMinorUnits(
                    toMinorUnits(configuringItem.price) +
                    configuringItem.modifierGroups.reduce(
                      (sum, { modifierGroup }) =>
                        sum +
                        modifierGroup.options
                          .filter((option) =>
                            (draftOptions[`${configuringItem.id}:${modifierGroup.id}`] ?? [])
                              .includes(option.id),
                          )
                          .reduce((groupSum, option) => groupSum + toMinorUnits(option.priceDelta), 0),
                      0,
                    ),
                  )}
                </strong>
              </span>
              <button className="checkout-button" type="button" onClick={confirmOptions}>
                <Plus size={18} /> Sepete Ekle
              </button>
            </div>
          </section>
        </div>
      )}

      {itemCount > 0 && (
        <button className="cart-bar" onClick={() => setDrawerOpen(true)}>
          <span className="cart-icon-wrap"><ShoppingBag size={20} /><b>{itemCount}</b></span>
          <span className="cart-bar-label">Sepeti Görüntüle <small>({itemCount} Ürün)</small></span>
          <strong>{formatTryMinorUnits(totalAmount)}</strong>
          <ChevronRight className="cart-chevron" size={18} />
        </button>
      )}

      {drawerOpen && (
        <div className="modal-backdrop drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <section
            className="cart-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="drawer-handle" />
            <div className="drawer-heading">
              <div>
                <span className="eyebrow muted-eyebrow">LEZZETLERİNİZ HAZIR</span>
                <h2 id="cart-title">Sepetiniz <span>({itemCount})</span></h2>
              </div>
              <button className="icon-button" onClick={() => setDrawerOpen(false)} aria-label="Sepeti kapat">
                <X size={20} />
              </button>
            </div>
            <div className="drawer-items">
              {cart.map((line) => (
                <article className="drawer-item" key={line.key}>
                  <div className="drawer-item-main">
                    <div>
                      <h3>{line.menuItem.name}</h3>
                      {line.modifiers.length > 0 && (
                        <p>{line.modifiers.map((option) => option.name).join(", ")}</p>
                      )}
                      {line.note && <p>Not: {line.note}</p>}
                      <strong>{formatTryMinorUnits(lineUnitPrice(line) * line.quantity)}</strong>
                    </div>
                    <div className="quantity-control">
                      <button onClick={() => changeQuantity(line.key, -1)} aria-label={`${line.menuItem.name} adedini azalt`}>
                        <Minus size={14} />
                      </button>
                      <span>{line.quantity}</span>
                      <button onClick={() => changeQuantity(line.key, 1)} aria-label={`${line.menuItem.name} adedini artır`}>
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            {error && <p className="inline-error" role="alert">{error}</p>}
            <div className="drawer-bottom">
              <div className="total-row"><span>Toplam</span><strong>{formatTryMinorUnits(totalAmount)}</strong></div>
              <button
                className="checkout-button"
                onClick={() => void submitOrder()}
                disabled={itemCount === 0 || submitting || !qrToken}
              >
                {submitting ? <Loader2 className="spin" size={18} /> : <><Check size={18} /> Siparişi Onayla</>}
                {!submitting && <span>{formatTryMinorUnits(totalAmount)}</span>}
              </button>
              <p className="secure-note"><Utensils size={14} /> Siparişiniz doğrudan mutfağa iletilir.</p>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
