"use client";

import { CheckCircle2, MapPin, Utensils, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { CartDrawer } from "@/components/menu/CartDrawer";
import { MenuHeader } from "@/components/menu/MenuHeader";
import { ModifierDrawer } from "@/components/menu/ModifierDrawer";
import { OrderConfirmationModal } from "@/components/menu/OrderConfirmationModal";
import { ProductCard } from "@/components/menu/ProductCard";
import {
  buildCartLineKey,
  type CartLine,
  type Category,
  clearStoredCart,
  type ConfirmedOrder,
  getCartQuantityForProduct,
  getMaxQuantityForLine,
  getRemainingStockForProduct,
  lineUnitPrice,
  loadStoredCart,
  MAX_ORDER_LINE_QUANTITY,
  type MenuItem,
  type ModifierOption,
  type OrderSubmitPayload,
  reconcileCartWithCategories,
  saveStoredCart,
  type TableStatus,
} from "@/components/menu/types";
import { formatTryMinorUnits } from "@/lib/money";

type DevTableOption = {
  number: number;
  qrToken: string;
};

function buildOrderPayload(
  token: string,
  cart: CartLine[],
  options?: { tableCode?: string; idempotencyKey?: string },
): OrderSubmitPayload {
  return {
    token,
    ...(options?.tableCode ? { tableCode: options.tableCode } : {}),
    ...(options?.idempotencyKey
      ? { idempotencyKey: options.idempotencyKey }
      : {}),
    items: cart.map((line) => ({
      menuItemId: line.menuItem.id,
      quantity: line.quantity,
      note: line.note.trim() || null,
      modifierOptionIds: line.modifiers.map((option) => option.id),
      expectedUnitPrice: String(line.menuItem.price),
    })),
  };
}

export function MenuClient({ isDevelopment }: { isDevelopment: boolean }) {
  const [qrToken, setQrToken] = useState("");
  const [tokenChecked, setTokenChecked] = useState(false);
  const [devTables, setDevTables] = useState<DevTableOption[]>([]);
  const [tableNumber, setTableNumber] = useState<number | null>(null);
  const [tableStatus, setTableStatus] = useState<TableStatus | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartPulse, setCartPulse] = useState(0);
  const [isCartPulsing, setIsCartPulsing] = useState(false);
  const [configuringItem, setConfiguringItem] = useState<MenuItem | null>(null);
  const [activeCategory, setActiveCategory] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [requestingService, setRequestingService] = useState(false);
  const [error, setError] = useState("");
  const [menuSyncError, setMenuSyncError] = useState("");
  const [serviceNotice, setServiceNotice] = useState("");

  const hasLoadedRef = useRef(false);
  const cartHydratedRef = useRef(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    setQrToken(token);
    setTokenChecked(true);
    if (token) {
      setCart(loadStoredCart(token));
    }
    cartHydratedRef.current = true;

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
          hasLoadedRef.current = true;
          const freshCategories = result.categories;
          setCategories(freshCategories);
          setTableNumber(result.table.number);
          setTableStatus(result.table.status);
          setError("");
          setMenuSyncError("");
          setCart((current) =>
            reconcileCartWithCategories(current, freshCategories).nextCart,
          );
        }
      } catch (loadError) {
        if (!active) return;
        const message =
          loadError instanceof Error ? loadError.message : "Menü yüklenemedi.";
        if (!hasLoadedRef.current) {
          setError(message);
        } else {
          setMenuSyncError(message);
        }
      } finally {
        if (active) {
          setLoading(false);
          timer = window.setTimeout(syncMenu, 5000);
        }
      }
    }

    if (!token) {
      setLoading(false);
      if (isDevelopment) {
        fetch("/api/tables", { cache: "no-store" })
          .then(async (response) => {
            if (!response.ok) return [];
            return (await response.json()) as DevTableOption[];
          })
          .then((tables) => {
            if (active) setDevTables(tables);
          })
          .catch(() => {
            if (active) setDevTables([]);
          });
      }
    } else {
      void syncMenu();
    }

    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isDevelopment]);

  useEffect(() => {
    if (!cartHydratedRef.current || !qrToken) return;
    saveStoredCart(qrToken, cart);
  }, [cart, qrToken]);

  useEffect(() => {
    if (cartPulse === 0) return;
    setIsCartPulsing(true);
    const timer = window.setTimeout(() => setIsCartPulsing(false), 320);
    return () => window.clearTimeout(timer);
  }, [cartPulse]);

  useEffect(() => {
    if (!serviceNotice) return;
    const timer = window.setTimeout(() => setServiceNotice(""), 3500);
    return () => window.clearTimeout(timer);
  }, [serviceNotice]);

  const categoriesWithItems = useMemo(
    () => categories.filter((category) => category.menuItems.length > 0),
    [categories],
  );

  useEffect(() => {
    if (categoriesWithItems.length === 0) return;
    setActiveCategory((current) =>
      categoriesWithItems.some((c) => c.id === current)
        ? current
        : categoriesWithItems[0].id,
    );
  }, [categoriesWithItems]);

  useEffect(() => {
    if (categoriesWithItems.length === 0) return;
    const visibleEntries = new Map<string, IntersectionObserverEntry>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const categoryId = entry.target.getAttribute("data-category-id");
          if (!categoryId) continue;
          if (entry.isIntersecting) {
            visibleEntries.set(categoryId, entry);
          } else {
            visibleEntries.delete(categoryId);
          }
        }
        if (visibleEntries.size > 0) {
          const orderedMatch = categoriesWithItems.find((category) =>
            visibleEntries.has(category.id),
          );
          if (orderedMatch) {
            setActiveCategory((previous) =>
              previous === orderedMatch.id ? previous : orderedMatch.id,
            );
          }
        }
      },
      {
        rootMargin: "-130px 0px -60% 0px",
        threshold: 0,
      },
    );

    for (const category of categoriesWithItems) {
      const element = sectionRefs.current[category.id];
      if (element) observer.observe(element);
    }

    return () => observer.disconnect();
  }, [categoriesWithItems]);

  useEffect(() => {
    if (!activeCategory) return;
    const chip = tabRefs.current[activeCategory];
    chip?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "nearest",
    });
  }, [activeCategory]);

  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const totalAmount = cart.reduce(
    (sum, line) => sum + lineUnitPrice(line) * line.quantity,
    0,
  );

  function selectCategory(categoryId: string) {
    setActiveCategory(categoryId);
    const section = sectionRefs.current[categoryId];
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function addLineToCart(
    menuItem: MenuItem,
    modifiers: ModifierOption[] = [],
    noteDraft = "",
  ) {
    const remainingStock = getRemainingStockForProduct(menuItem, cart);
    if (remainingStock !== null && remainingStock <= 0) {
      setError(`"${menuItem.name}" için günlük stok sınırına ulaşıldı.`);
      return;
    }

    const note = noteDraft.trim();
    const sortedOptionIds = modifiers.map((option) => option.id).sort().join(",");
    const matchesLine = (line: CartLine) =>
      line.menuItem.id === menuItem.id &&
      line.note.trim() === note &&
      line.modifiers.map((option) => option.id).sort().join(",") === sortedOptionIds;

    const existingLine = cart.find(matchesLine);
    if (existingLine && existingLine.quantity >= MAX_ORDER_LINE_QUANTITY) {
      setError(
        `Bir kalemden tek seferde en fazla ${MAX_ORDER_LINE_QUANTITY} adet eklenebilir.`,
      );
      return;
    }

    const key = existingLine
      ? existingLine.key
      : `${buildCartLineKey(
          menuItem.id,
          modifiers.map((option) => option.id),
          note,
        )}:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setCart((current) => {
      const currentRemaining = getRemainingStockForProduct(menuItem, current);
      if (currentRemaining !== null && currentRemaining <= 0) return current;
      const currentExisting = current.find(matchesLine);
      if (currentExisting) {
        if (currentExisting.quantity >= MAX_ORDER_LINE_QUANTITY) return current;
        return current.map((line) =>
          line.key === currentExisting.key
            ? { ...line, quantity: line.quantity + 1 }
            : line,
        );
      }
      return [...current, { key, menuItem, quantity: 1, note, modifiers }];
    });
    setError("");
    setCartPulse((count) => count + 1);
  }

  function decrementSimpleProduct(menuItem: MenuItem) {
    setCart((current) => {
      let targetIndex = -1;
      for (let i = current.length - 1; i >= 0; i -= 1) {
        if (current[i].menuItem.id === menuItem.id) {
          targetIndex = i;
          break;
        }
      }
      if (targetIndex === -1) return current;
      return current
        .map((line, idx) =>
          idx === targetIndex ? { ...line, quantity: line.quantity - 1 } : line,
        )
        .filter((line) => line.quantity > 0);
    });
    setCartPulse((count) => count + 1);
  }

  function changeQuantity(key: string, change: number) {
    setCart((current) =>
      current
        .map((line) => {
          if (line.key !== key) return line;
          const maxQuantity = getMaxQuantityForLine(line, current);
          const nextQuantity = Math.min(maxQuantity, line.quantity + change);
          return { ...line, quantity: nextQuantity };
        })
        .filter((line) => line.quantity > 0),
    );
    setCartPulse((count) => count + 1);
  }

  function updateCartNote(key: string, note: string) {
    setCart((current) =>
      current.map((line) => (line.key === key ? { ...line, note } : line)),
    );
  }

  async function sendOrder(options?: {
    tableCode?: string;
    idempotencyKey?: string;
  }) {
    if (!qrToken || cart.length === 0 || submitting) return;
    setSubmitting(true);
    setError("");
    const submittedItemCount = itemCount;

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildOrderPayload(qrToken, cart, options)),
      });
      const result = (await response.json()) as {
        id?: string;
        orderNumber?: number;
        totalAmount?: string | number;
        createdAt?: string;
        error?: string;
      };
      if (!response.ok || !result.id) {
        throw new Error(result.error ?? "Sipariş oluşturulamadı.");
      }

      clearStoredCart(qrToken);
      setCart([]);
      setDrawerOpen(false);
      setTableStatus((current) =>
        current === "AVAILABLE" ? "OCCUPIED" : current,
      );
      setConfirmedOrder({
        id: result.id,
        orderNumber: result.orderNumber ?? 1,
        tableNumber: tableNumber ?? 0,
        itemCount: submittedItemCount,
        totalAmount: result.totalAmount ?? (totalAmount / 100).toFixed(2),
        createdAt: result.createdAt ?? new Date().toISOString(),
      });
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
      setServiceNotice(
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
      <MenuHeader
        tableNumber={tableNumber}
        tableStatus={tableStatus}
        requestingService={requestingService}
        onRequestService={(type) => void requestService(type)}
      />

      {serviceNotice && (
        <div className="app-toast menu-toast" role="status" aria-live="polite">
          <CheckCircle2 size={18} />
          <span>{serviceNotice}</span>
          <button
            type="button"
            aria-label="Bildirimi kapat"
            onClick={() => setServiceNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <section className="menu-content" aria-label="Menü">
        {categoriesWithItems.length > 0 && (
          <nav className="menu-category-tabs" aria-label="Menü kategorileri">
            {categoriesWithItems.map((category) => (
              <button
                ref={(el) => {
                  tabRefs.current[category.id] = el;
                }}
                type="button"
                className={`menu-category-chip ${
                  activeCategory === category.id ? "selected" : ""
                }`}
                key={category.id}
                onClick={() => selectCategory(category.id)}
              >
                {category.name}
              </button>
            ))}
          </nav>
        )}

        {error && !drawerOpen && qrToken && (
          <p className="menu-inline-error" role="alert">
            {error}
          </p>
        )}
        {menuSyncError && (
          <p className="menu-inline-error" role="alert">
            {menuSyncError}
          </p>
        )}

        {loading ? (
          <LoadingSkeleton count={4} label="Menü hazırlanıyor" />
        ) : tokenChecked && !qrToken ? (
          <div className="menu-no-token-wrap">
            <EmptyState
              icon={<MapPin size={27} />}
              title="Lütfen masanızdaki QR kodu okutun"
              description="Menüyü görüntülemek ve sipariş vermek için masanızdaki QR kodu telefonunuzun kamerasıyla okutun."
            />
            {isDevelopment && devTables.length > 0 && (
              <section
                className="menu-dev-picker"
                aria-label="Geliştirme modu masa seçici"
              >
                <div className="menu-dev-picker-head">
                  <strong>Test Masa Seçici</strong>
                  <span className="menu-dev-badge">Geliştirme</span>
                </div>
                <div className="menu-dev-table-grid">
                  {devTables.map((table) => (
                    <a
                      key={table.number}
                      className="menu-dev-table-btn"
                      href={`/menu?token=${encodeURIComponent(table.qrToken)}`}
                    >
                      Masa {table.number}
                    </a>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : !tableNumber ? (
          <EmptyState
            icon={<MapPin size={27} />}
            title="Lütfen masanızdaki QR kodu okutun"
            description={error || "QR kod doğrulanamadı. Lütfen masanızdaki kodu tekrar okutun."}
          />
        ) : categoriesWithItems.length === 0 ? (
          <EmptyState
            icon={<Utensils size={27} />}
            title="Menü hazırlanıyor"
            description="Şu anda satışa açık ürün bulunmuyor."
            className="empty-menu"
          />
        ) : (
          <div className="menu-sections">
            {categoriesWithItems.map((category) => (
              <section
                className="menu-category-section"
                key={category.id}
                id={`menu-category-${category.id}`}
                data-category-id={category.id}
                ref={(el) => {
                  sectionRefs.current[category.id] = el;
                }}
              >
                <div className="menu-category-heading">
                  <h2>{category.name}</h2>
                  <span>{category.menuItems.length} çeşit</span>
                </div>
                <div className="menu-card-grid">
                  {category.menuItems.map((menuItem) => (
                    <ProductCard
                      key={menuItem.id}
                      menuItem={menuItem}
                      quantityInCart={getCartQuantityForProduct(cart, menuItem.id)}
                      remainingStock={getRemainingStockForProduct(menuItem, cart)}
                      onQuickAdd={(item) => addLineToCart(item)}
                      onQuickDecrement={(item) => decrementSimpleProduct(item)}
                      onOpenOptions={(item) => {
                        setError("");
                        setConfiguringItem(item);
                      }}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      <ModifierDrawer
        key={configuringItem?.id ?? "closed"}
        item={configuringItem}
        remainingStock={
          configuringItem
            ? getRemainingStockForProduct(configuringItem, cart)
            : null
        }
        onClose={() => setConfiguringItem(null)}
        onConfirm={(item, chosen, note) => {
          addLineToCart(item, chosen, note);
          setConfiguringItem(null);
        }}
      />

      {itemCount > 0 && (
        <button
          type="button"
          className={`menu-cart-bar ${isCartPulsing ? "pulse" : ""}`}
          onClick={() => {
            setError("");
            setDrawerOpen(true);
          }}
        >
          <span className="menu-cart-bar-dot" aria-hidden="true" />
          <span className="menu-cart-bar-text">
            Sepeti gör • {itemCount} ürün • {formatTryMinorUnits(totalAmount)}
          </span>
        </button>
      )}

      <CartDrawer
        open={drawerOpen}
        cart={cart}
        itemCount={itemCount}
        totalAmount={totalAmount}
        submitting={submitting}
        qrToken={qrToken}
        error={error}
        onClose={() => setDrawerOpen(false)}
        onChangeQuantity={changeQuantity}
        onUpdateNote={updateCartNote}
        onSubmitOrder={() => void sendOrder()}
      />

      <OrderConfirmationModal
        order={confirmedOrder}
        onClose={() => setConfirmedOrder(null)}
      />
    </main>
  );
}
