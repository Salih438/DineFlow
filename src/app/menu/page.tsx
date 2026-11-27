"use client";

import {
  Check,
  ChevronRight,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Utensils,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: string | number;
  imageUrl: string | null;
};

type Category = {
  id: string;
  name: string;
  sortOrder: number;
  menuItems: MenuItem[];
};

type RestaurantTable = {
  id: string;
  number: number;
  status: "AVAILABLE" | "OCCUPIED";
};

type CartItem = {
  menuItem: MenuItem;
  quantity: number;
  note: string;
};

const currencyFormatter = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 2,
});

export default function MenuPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(null);
  const [cart, setCart] = useState<Record<string, CartItem>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [activeCategory, setActiveCategory] = useState("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadMenu() {
      try {
        const [menuResponse, tablesResponse] = await Promise.all([
          fetch("/api/menu"),
          fetch("/api/tables"),
        ]);
        if (!menuResponse.ok || !tablesResponse.ok) {
          throw new Error("Menü veya masa bilgileri alınamadı.");
        }

        const [menuData, tableData] = (await Promise.all([
          menuResponse.json(),
          tablesResponse.json(),
        ])) as [Category[], RestaurantTable[]];

        if (!active) return;
        setCategories(menuData);
        setTables(tableData);

        const tableParam = new URLSearchParams(window.location.search).get("table");
        const requestedNumber =
          tableParam && /^\d+$/.test(tableParam) ? Number(tableParam) : NaN;
        const matchingTable = tableData.find(
          (table) => table.number === requestedNumber,
        );
        if (matchingTable) setSelectedTable(matchingTable);
      } catch {
        if (active) setError("Menü yüklenemedi. Lütfen sayfayı yenileyin.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadMenu();
    return () => {
      active = false;
    };
  }, []);

  const visibleCategories = useMemo(
    () =>
      activeCategory === "all"
        ? categories
        : categories.filter((category) => category.id === activeCategory),
    [activeCategory, categories],
  );
  const cartItems = Object.values(cart);
  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmount = cartItems.reduce(
    (sum, item) => sum + Number(item.menuItem.price) * item.quantity,
    0,
  );

  function chooseTable(table: RestaurantTable) {
    setSelectedTable(table);
    const url = new URL(window.location.href);
    url.searchParams.set("table", String(table.number));
    window.history.replaceState(null, "", url.toString());
  }

  function updateProductNote(menuItemId: string, note: string) {
    setNotes((current) => ({ ...current, [menuItemId]: note }));
    setCart((current) => {
      const item = current[menuItemId];
      return item ? { ...current, [menuItemId]: { ...item, note } } : current;
    });
  }

  function addToCart(menuItem: MenuItem) {
    setCart((current) => {
      const existing = current[menuItem.id];
      return {
        ...current,
        [menuItem.id]: {
          menuItem,
          quantity: (existing?.quantity ?? 0) + 1,
          note: notes[menuItem.id] ?? existing?.note ?? "",
        },
      };
    });
  }

  function changeQuantity(menuItemId: string, change: number) {
    setCart((current) => {
      const item = current[menuItemId];
      if (!item) return current;
      const quantity = item.quantity + change;
      if (quantity <= 0) {
        const next = { ...current };
        delete next[menuItemId];
        return next;
      }
      return { ...current, [menuItemId]: { ...item, quantity } };
    });
  }

  async function submitOrder() {
    if (!selectedTable || cartItems.length === 0 || submitting) return;

    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableId: selectedTable.id,
          items: cartItems.map((item) => ({
            menuItemId: item.menuItem.id,
            quantity: item.quantity,
            note: item.note || null,
          })),
        }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw new Error(result.error ?? "Siparişiniz oluşturulamadı.");
      }

      setCart({});
      setDrawerOpen(false);
      window.alert("Siparişiniz mutfağa iletildi");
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

  return (
    <main className="menu-page">
      <header className="menu-header">
        <a className="brand-mark" href="/" aria-label="Lokanta ana sayfa">
          <span className="brand-icon"><Utensils size={19} /></span>
          <span>lokanta<span className="brand-dot">.</span></span>
        </a>
        <div className="restaurant-label">GÜNÜN MENÜSÜ</div>
        {selectedTable ? (
          <div className="table-badge" aria-label={`Masa ${selectedTable.number}`}>
            <MapPin size={15} />
            Masa {selectedTable.number}
            <span className="lock-dot" />
          </div>
        ) : (
          <button className="table-prompt" onClick={() => setError("")}>
            Masa seç <ChevronRight size={15} />
          </button>
        )}
      </header>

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

        {error && !drawerOpen && <p className="inline-error" role="alert">{error}</p>}
        {loading ? (
          <div className="loading-state"><Loader2 className="spin" /> Menü hazırlanıyor...</div>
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
                      <div className="product-buy-row">
                        <strong>{currencyFormatter.format(Number(menuItem.price))}</strong>
                        <button
                          className="add-button"
                          onClick={() => addToCart(menuItem)}
                          aria-label={`${menuItem.name} sepete ekle`}
                        >
                          <Plus size={16} /> Ekle
                        </button>
                      </div>
                      <label className="note-input-wrap">
                        <span>Ürün notu</span>
                        <input
                          type="text"
                          maxLength={500}
                          placeholder="Örn. soğansız olsun"
                          value={notes[menuItem.id] ?? ""}
                          onChange={(event) =>
                            updateProductNote(menuItem.id, event.target.value)
                          }
                        />
                      </label>
                    </div>
                  </article>
                ))}
              </section>
            ))}
            {categories.length === 0 && (
              <div className="empty-menu">Menümüzde şu an ürün bulunmuyor.</div>
            )}
          </div>
        )}
      </section>

      <footer className="menu-footer">
        <span>Güzel bir yemek, güzel bir günün başlangıcıdır.</span>
        <span>Afiyet olsun <span aria-hidden="true">♥</span></span>
      </footer>

      {itemCount > 0 && (
        <button className="cart-bar" onClick={() => setDrawerOpen(true)}>
          <span className="cart-icon-wrap"><ShoppingBag size={20} /><b>{itemCount}</b></span>
          <span className="cart-bar-label">Sepeti Görüntüle <small>({itemCount} Ürün)</small></span>
          <strong>{currencyFormatter.format(totalAmount)}</strong>
          <ChevronRight className="cart-chevron" size={18} />
        </button>
      )}

      {!selectedTable && (
        <div className="modal-backdrop table-backdrop">
          <section className="table-modal" role="dialog" aria-modal="true" aria-labelledby="table-modal-title">
            <div className="modal-emblem"><MapPin size={23} /></div>
            <span className="eyebrow muted-eyebrow">SİZE ÖZEL SERVİS</span>
            <h2 id="table-modal-title">Lütfen Masanızı Seçin</h2>
            <p>Siparişinizi doğru masaya ulaştırabilmemiz için masa numaranızı seçin.</p>
            {loading ? (
              <div className="loading-state"><Loader2 className="spin" /> Masalar yükleniyor...</div>
            ) : tables.length > 0 ? (
              <div className="table-grid">
                {tables.map((table) => (
                  <button
                    className="table-option"
                    key={table.id}
                    onClick={() => chooseTable(table)}
                  >
                    <span>Masa</span><strong>{table.number}</strong>
                  </button>
                ))}
              </div>
            ) : (
              <p className="inline-error">Masa listesi alınamadı. Lütfen sayfayı yenileyin.</p>
            )}
          </section>
        </div>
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
            {cartItems.length === 0 ? (
              <div className="empty-cart">Sepetiniz şu an boş.</div>
            ) : (
              <div className="drawer-items">
                {cartItems.map((item) => (
                  <article className="drawer-item" key={item.menuItem.id}>
                    <div className="drawer-item-main">
                      <div>
                        <h3>{item.menuItem.name}</h3>
                        {item.note && <p>Not: {item.note}</p>}
                        <strong>{currencyFormatter.format(Number(item.menuItem.price) * item.quantity)}</strong>
                      </div>
                      <div className="quantity-control">
                        <button onClick={() => changeQuantity(item.menuItem.id, -1)} aria-label={`${item.menuItem.name} adedini azalt`}>
                          <Minus size={14} />
                        </button>
                        <span>{item.quantity}</span>
                        <button onClick={() => changeQuantity(item.menuItem.id, 1)} aria-label={`${item.menuItem.name} adedini artır`}>
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {error && <p className="inline-error" role="alert">{error}</p>}
            <div className="drawer-bottom">
              <div className="total-row"><span>Toplam</span><strong>{currencyFormatter.format(totalAmount)}</strong></div>
              <button
                className="checkout-button"
                onClick={() => void submitOrder()}
                disabled={itemCount === 0 || submitting}
              >
                {submitting ? <Loader2 className="spin" size={18} /> : <><Check size={18} /> Siparişi Onayla</>}
                {!submitting && <span>{currencyFormatter.format(totalAmount)}</span>}
              </button>
              <p className="secure-note"><Utensils size={14} /> Siparişiniz doğrudan mutfağa iletilir.</p>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}