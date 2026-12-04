"use client";

import {
  BarChart3,
  CircleDollarSign,
  Loader2,
  Pencil,
  Plus,
  Save,
  Tags,
  Trash2,
  TrendingUp,
  Utensils,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ApiHttpError, readApiJson, redirectToLogin } from "@/lib/client-http";
import { normalizeMenuImageUrl } from "@/lib/menu-validation";
import { formatTryMinorUnits, toMinorUnits } from "@/lib/money";

type AdminMenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: string | number;
  imageUrl: string | null;
  isAvailable: boolean;
  categoryId: string;
};

type AdminCategory = {
  id: string;
  name: string;
  sortOrder: number;
  menuItems: AdminMenuItem[];
};

type AdminStats = {
  revenue: string | number;
  completedOrders: number;
  topProducts: { id: string; name: string; quantity: number }[];
};

export default function AdminMenuPage() {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [busyItemId, setBusyItemId] = useState("");
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [categorySortOrder, setCategorySortOrder] = useState("0");
  const [productName, setProductName] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productCategoryId, setProductCategoryId] = useState("");
  const [productImageUrl, setProductImageUrl] = useState("");
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [editingItemId, setEditingItemId] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editImageUrl, setEditImageUrl] = useState("");
  const dirtyPriceIds = useRef(new Set<string>());

  const refreshData = useCallback(async (preservePriceDrafts = false) => {
    const [menuResponse, statsResponse] = await Promise.all([
      fetch("/api/admin/menu", { cache: "no-store" }),
      fetch("/api/admin/stats", { cache: "no-store" }),
    ]);
    const [menuData, statsData] = await Promise.all([
      readApiJson<AdminCategory[]>(menuResponse, "Menü yönetimi verileri alınamadı."),
      readApiJson<AdminStats>(statsResponse, "Günlük rapor verileri alınamadı."),
    ]);

    setCategories(menuData);
    setStats(statsData);
    setProductCategoryId((current) =>
      menuData.some((category) => category.id === current)
        ? current
        : menuData[0]?.id ?? "",
    );
    setPriceDrafts((current) =>
      Object.fromEntries(
        menuData.flatMap((category) =>
          category.menuItems.map((item) => [
            item.id,
            preservePriceDrafts && dirtyPriceIds.current.has(item.id)
              ? current[item.id] ?? String(item.price)
              : String(item.price),
          ]),
        ),
      ),
    );
    if (!preservePriceDrafts) dirtyPriceIds.current.clear();
  }, []);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let firstLoad = true;

    async function poll() {
      let shouldContinue = true;
      try {
        await refreshData(!firstLoad);
        firstLoad = false;
        if (active) {
          setConnected(true);
          setSyncError("");
        }
      } catch (pollError) {
        if (!active) return;
        if (pollError instanceof ApiHttpError && pollError.status === 401) {
          shouldContinue = false;
          redirectToLogin();
          return;
        }
        if (pollError instanceof ApiHttpError && pollError.status === 403) {
          shouldContinue = false;
          setConnected(false);
          setSyncError("");
          setError(pollError.message);
          return;
        }
        setConnected(false);
        setSyncError("Canlı menü bağlantısı kesildi. Yeniden bağlanılıyor...");
      } finally {
        if (active) {
          setLoading(false);
          if (shouldContinue) timer = window.setTimeout(poll, 4000);
        }
      }
    }
    void poll();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [refreshData]);

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingCategory(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: categoryName,
          sortOrder: Number(categorySortOrder),
        }),
      });
      const category = await readApiJson<AdminCategory>(
        response,
        "Kategori eklenemedi.",
      );
      setCategoryName("");
      setCategorySortOrder(String(category.sortOrder + 1));
      setProductCategoryId(category.id);
      await refreshData();
      setNotice(`"${category.name}" kategorisi eklendi.`);
    } catch (saveError) {
      if (saveError instanceof ApiHttpError && saveError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(saveError instanceof Error ? saveError.message : "Kategori eklenemedi.");
    } finally {
      setSavingCategory(false);
    }
  }

  async function addProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const imageCheck = normalizeMenuImageUrl(productImageUrl);
    if (!imageCheck.ok) {
      setError(imageCheck.error);
      return;
    }
    setSavingProduct(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: productName,
          description: productDescription || null,
          price: Number(productPrice),
          categoryId: productCategoryId,
          imageUrl: imageCheck.value,
          isAvailable: true,
        }),
      });
      await readApiJson<AdminMenuItem>(response, "Ürün eklenemedi.");
      setProductName("");
      setProductDescription("");
      setProductPrice("");
      setProductImageUrl("");
      await refreshData();
      setNotice("Yeni ürün menüye eklendi.");
    } catch (saveError) {
      if (saveError instanceof ApiHttpError && saveError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(saveError instanceof Error ? saveError.message : "Ürün eklenemedi.");
    } finally {
      setSavingProduct(false);
    }
  }

  async function patchItem(
    item: AdminMenuItem,
    update: {
      price?: number;
      isAvailable?: boolean;
      description?: string | null;
      imageUrl?: string | null;
    },
  ) {
    if ("imageUrl" in update) {
      const imageCheck = normalizeMenuImageUrl(update.imageUrl);
      if (!imageCheck.ok) {
        setError(imageCheck.error);
        return false;
      }
      update = { ...update, imageUrl: imageCheck.value };
    }

    setBusyItemId(item.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/menu/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update),
      });
      const updatedItem = await readApiJson<AdminMenuItem>(
        response,
        "Ürün güncellenemedi.",
      );
      setCategories((current) =>
        current.map((category) => ({
          ...category,
          menuItems: category.menuItems.map((menuItem) =>
            menuItem.id === updatedItem.id ? updatedItem : menuItem,
          ),
        })),
      );
      setPriceDrafts((current) => ({
        ...current,
        [updatedItem.id]: String(updatedItem.price),
      }));
      dirtyPriceIds.current.delete(updatedItem.id);
      if (update.isAvailable !== undefined) {
        setNotice(
          `${updatedItem.name} ${updatedItem.isAvailable ? "satışa açıldı" : "tükendi olarak işaretlendi"}.`,
        );
      } else if (update.price !== undefined) {
        setNotice(`${updatedItem.name} fiyatı güncellendi.`);
      } else {
        setNotice(`${updatedItem.name} bilgileri güncellendi.`);
      }
      return true;
    } catch (updateError) {
      if (updateError instanceof ApiHttpError && updateError.status === 401) {
        redirectToLogin();
        return false;
      }
      setError(updateError instanceof Error ? updateError.message : "Ürün güncellenemedi.");
      return false;
    } finally {
      setBusyItemId("");
    }
  }

  function startEditingItem(item: AdminMenuItem) {
    if (editingItemId === item.id) {
      setEditingItemId("");
      return;
    }
    setEditingItemId(item.id);
    setEditDescription(item.description ?? "");
    setEditImageUrl(item.imageUrl ?? "");
    setError("");
  }

  async function saveItemDetails(event: FormEvent<HTMLFormElement>, item: AdminMenuItem) {
    event.preventDefault();
    const ok = await patchItem(item, {
      description: editDescription.trim() || null,
      imageUrl: editImageUrl.trim() || null,
    });
    if (ok) {
      setEditingItemId("");
    }
  }

  async function removeItem(item: AdminMenuItem) {
    if (!window.confirm(`"${item.name}" ürününü menüden kaldırmak istiyor musunuz?`)) return;
    setBusyItemId(item.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/menu/${item.id}`, { method: "DELETE" });
      const result = await readApiJson<{
        deleted: boolean;
        message?: string;
        menuItem?: AdminMenuItem;
      }>(response, "Ürün kaldırılamadı.");
      if (result.deleted) {
        dirtyPriceIds.current.delete(item.id);
        setCategories((current) =>
          current.map((category) => ({
            ...category,
            menuItems: category.menuItems.filter((menuItem) => menuItem.id !== item.id),
          })),
        );
        setNotice(`${item.name} menüden silindi.`);
      } else if (result.menuItem) {
        setCategories((current) =>
          current.map((category) => ({
            ...category,
            menuItems: category.menuItems.map((menuItem) =>
              menuItem.id === item.id ? result.menuItem! : menuItem,
            ),
          })),
        );
        setNotice(result.message ?? `${item.name} satıştan kaldırıldı.`);
      }
    } catch (removeError) {
      if (removeError instanceof ApiHttpError && removeError.status === 401) {
        redirectToLogin();
        return;
      }
      setError(removeError instanceof Error ? removeError.message : "Ürün kaldırılamadı.");
    } finally {
      setBusyItemId("");
    }
  }

  const topProduct = stats?.topProducts[0];
  const itemCount = categories.reduce((count, category) => count + category.menuItems.length, 0);

  return (
    <main className="admin-menu-page">
      <section className="admin-menu-content">
        <div className="admin-menu-heading">
          <div>
            <span className="eyebrow muted-eyebrow">MENÜ & İŞLETME PERFORMANSI</span>
            <h1>Menü Yönetimi</h1>
            <p>Ürünlerinizi güncelleyin, günlük satış performansınızı takip edin.</p>
          </div>
          <div className="admin-heading-meta">
            <span className={`cashier-live-status ${connected ? "connected" : ""}`}><span /> {connected ? "Canlı Bağlantı" : "Bağlanıyor"}</span>
            <span className="admin-date-label">{new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })}</span>
          </div>
        </div>

        {error && <div className="ops-alert" role="alert">{error}</div>}
        {syncError && <div className="ops-alert" role="alert">{syncError}</div>}
        {notice && <div className="ops-success" role="status">{notice}</div>}

        <section className="admin-stats-grid" aria-label="Günlük özet">
          <article className="admin-stat-card">
            <span className="admin-stat-icon admin-stat-revenue"><CircleDollarSign size={20} /></span>
            <span className="admin-stat-copy"><small>GÜNLÜK TOPLAM CİRO</small><strong>{loading ? "—" : formatTryMinorUnits(toMinorUnits(stats?.revenue ?? 0))}</strong><em>Bugün ödenen siparişler</em></span>
          </article>
          <article className="admin-stat-card">
            <span className="admin-stat-icon admin-stat-orders"><BarChart3 size={20} /></span>
            <span className="admin-stat-copy"><small>KAPANAN ADİSYON</small><strong>{loading ? "—" : stats?.completedOrders ?? 0}</strong><em>Tamamlanan hesap sayısı</em></span>
          </article>
          <article className="admin-stat-card">
            <span className="admin-stat-icon admin-stat-popular"><TrendingUp size={20} /></span>
            <span className="admin-stat-copy"><small>EN POPÜLER ÜRÜN</small><strong className="popular-name">{loading ? "—" : topProduct?.name ?? "Henüz yok"}</strong><em>{topProduct ? `Bugün ${topProduct.quantity} adet sipariş` : "Bugün satış verisi yok"}</em></span>
          </article>
        </section>

        <section className="admin-forms-grid">
          <form className="admin-form-card category-form" onSubmit={(event) => void addCategory(event)}>
            <div className="admin-form-title"><span className="form-icon"><Tags size={18} /></span><div><h2>Kategori Ekle</h2><p>Menüyü yeni bir başlıkla düzenleyin.</p></div></div>
            <label className="admin-field"><span>Kategori adı</span><input required maxLength={100} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Örn. Kahvaltılıklar" /></label>
            <label className="admin-field"><span>Sıralama</span><input type="number" step="1" value={categorySortOrder} onChange={(event) => setCategorySortOrder(event.target.value)} /></label>
            <button className="admin-submit-button" type="submit" disabled={savingCategory}>
              {savingCategory ? <Loader2 className="spin" size={16} /> : <Plus size={16} />} Kategori Oluştur
            </button>
          </form>

          <form className="admin-form-card product-form" onSubmit={(event) => void addProduct(event)}>
            <div className="admin-form-title"><span className="form-icon product-form-icon"><Utensils size={18} /></span><div><h2>Ürün Ekle</h2><p>Yeni lezzeti menünüze ekleyin.</p></div></div>
            <div className="admin-form-fields">
              <label className="admin-field"><span>Ürün adı</span><input required maxLength={150} value={productName} onChange={(event) => setProductName(event.target.value)} placeholder="Ürün adı" /></label>
              <label className="admin-field"><span>Kategori</span><select required value={productCategoryId} onChange={(event) => setProductCategoryId(event.target.value)} disabled={categories.length === 0}><option value="" disabled>Kategori seçin</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label>
              <label className="admin-field"><span>Fiyat (₺)</span><input required type="number" min="0.01" max="99999999.99" step="0.01" value={productPrice} onChange={(event) => setProductPrice(event.target.value)} placeholder="0,00" /></label>
              <label className="admin-field"><span>Görsel URL (isteğe bağlı)</span><input type="text" value={productImageUrl} onChange={(event) => setProductImageUrl(event.target.value)} placeholder="https://... veya /menu/ornek.jpg" /></label>
              <label className="admin-field admin-field-wide"><span>Açıklama (isteğe bağlı)</span><input maxLength={500} value={productDescription} onChange={(event) => setProductDescription(event.target.value)} placeholder="Ürün açıklaması" /></label>
            </div>
            <button className="admin-submit-button" type="submit" disabled={savingProduct || categories.length === 0}>
              {savingProduct ? <Loader2 className="spin" size={16} /> : <Plus size={16} />} Ürünü Menüye Ekle
            </button>
          </form>
        </section>

        <section className="admin-products-section">
          <div className="admin-products-heading">
            <div><span className="eyebrow muted-eyebrow">ÜRÜN KATALOĞU</span><h2>Menüdeki Ürünler</h2></div>
            <span>{itemCount} ürün</span>
          </div>
          {loading ? (
            <LoadingSkeleton count={4} label="Menü yükleniyor" />
          ) : categories.length === 0 ? (
            <EmptyState
              icon={<Utensils size={26} />}
              title="Menü henüz hazır değil"
              description="Ürün eklemeye başlamadan önce bir kategori oluşturun."
              className="admin-empty-state-card"
            />
          ) : (
            <div className="admin-category-list">
              {categories.map((category) => (
                <section className="admin-category-card" key={category.id}>
                  <header className="admin-category-heading">
                    <div><span className="category-sort-chip">{String(category.sortOrder).padStart(2, "0")}</span><h3>{category.name}</h3></div>
                    <span>{category.menuItems.length} ürün</span>
                  </header>
                  {category.menuItems.length === 0 ? (
                    <p className="admin-category-empty">Bu kategoride henüz ürün yok.</p>
                  ) : (
                    <div className="admin-item-list">
                      {category.menuItems.map((item) => (
                        <div className="admin-item-block" key={item.id}>
                          <article className={`admin-item-row ${item.isAvailable ? "" : "item-unavailable"}`}>
                            <span className="admin-item-icon"><Utensils size={16} /></span>
                            <div className="admin-item-details">
                              <strong>{item.name}</strong>
                              <small>{item.description || "Açıklama eklenmemiş"}</small>
                              <button
                                type="button"
                                className="admin-item-edit-trigger"
                                aria-expanded={editingItemId === item.id}
                                onClick={() => startEditingItem(item)}
                              >
                                <Pencil size={12} />
                                {editingItemId === item.id ? "Düzenlemeyi kapat" : "Açıklama & Görsel"}
                              </button>
                            </div>
                            <label className="quick-price-field"><span>₺</span><input aria-label={`${item.name} fiyatı`} type="number" min="0.01" max="99999999.99" step="0.01" value={priceDrafts[item.id] ?? String(item.price)} onChange={(event) => {
                              dirtyPriceIds.current.add(item.id);
                              setPriceDrafts((current) => ({ ...current, [item.id]: event.target.value }));
                            }} /></label>
                            <button
                              className="price-save-button"
                              aria-label={`${item.name} fiyatını kaydet`}
                              disabled={busyItemId === item.id || Number(priceDrafts[item.id]) === Number(item.price)}
                              onClick={() => void patchItem(item, { price: Number(priceDrafts[item.id]) })}
                            >
                              {busyItemId === item.id ? <Loader2 className="spin" size={15} /> : <Save size={15} />}
                            </button>
                            <button
                              className={`availability-toggle ${item.isAvailable ? "available" : ""}`}
                              role="switch"
                              aria-checked={item.isAvailable}
                              aria-label={`${item.name}: ${item.isAvailable ? "Satışta" : "Tükendi"}`}
                              disabled={busyItemId === item.id}
                              onClick={() => void patchItem(item, { isAvailable: !item.isAvailable })}
                            >
                              <span />
                            </button>
                            <span className={`availability-label ${item.isAvailable ? "available-text" : ""}`}>{item.isAvailable ? "Satışta" : "Tükendi"}</span>
                            <button className="remove-item-button" aria-label={`${item.name} ürününü kaldır`} disabled={busyItemId === item.id} onClick={() => void removeItem(item)}><Trash2 size={15} /></button>
                          </article>
                          {editingItemId === item.id && (
                            <form className="admin-item-edit-panel" onSubmit={(event) => void saveItemDetails(event, item)}>
                              <label className="admin-field">
                                <span>Açıklama</span>
                                <input
                                  type="text"
                                  maxLength={500}
                                  value={editDescription}
                                  onChange={(event) => setEditDescription(event.target.value)}
                                  placeholder="Ürün açıklaması"
                                />
                              </label>
                              <label className="admin-field">
                                <span>Görsel Adresi (https:// veya /menu/...)</span>
                                <input
                                  type="text"
                                  maxLength={500}
                                  value={editImageUrl}
                                  onChange={(event) => setEditImageUrl(event.target.value)}
                                  placeholder="https://... veya /menu/ornek.jpg"
                                />
                              </label>
                              <div className="admin-item-edit-actions">
                                <button type="button" className="admin-edit-cancel" onClick={() => setEditingItemId("")}>
                                  Vazgeç
                                </button>
                                <button type="submit" className="admin-submit-button" disabled={busyItemId === item.id}>
                                  {busyItemId === item.id ? <Loader2 className="spin" size={15} /> : <Save size={15} />}
                                  Detayları Kaydet
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
