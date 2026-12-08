import { toMinorUnits } from "@/lib/money";

export type ModifierOption = {
  id: string;
  name: string;
  priceDelta: string | number;
};

export type ModifierGroup = {
  id: string;
  name: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  options: ModifierOption[];
};

export type MenuItem = {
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

export type Category = {
  id: string;
  name: string;
  sortOrder: number;
  menuItems: MenuItem[];
};

export type CartLine = {
  key: string;
  menuItem: MenuItem;
  quantity: number;
  note: string;
  modifiers: ModifierOption[];
};

export type TableStatus = "AVAILABLE" | "OCCUPIED" | "BILL_REQUESTED";

export type ConfirmedOrder = {
  id: string;
  orderNumber: number;
  tableNumber: number;
  itemCount: number;
  totalAmount: string | number;
  createdAt: string;
};

export type OrderSubmitPayload = {
  token: string;
  tableCode?: string;
  idempotencyKey?: string;
  items: {
    menuItemId: string;
    quantity: number;
    note: string | null;
    modifierOptionIds: string[];
    expectedUnitPrice: string;
  }[];
};

export const MAX_ORDER_LINE_QUANTITY = 50;
const CART_STORAGE_PREFIX = "lokanta_cart:";

export function lineUnitPrice(line: CartLine) {
  return (
    toMinorUnits(line.menuItem.price) +
    line.modifiers.reduce((sum, option) => sum + toMinorUnits(option.priceDelta), 0)
  );
}

export function buildCartLineKey(
  menuItemId: string,
  modifierIds: string[],
  note: string,
) {
  const sortedIds = [...modifierIds].sort().join(",");
  return `${menuItemId}:${sortedIds}:${note.trim()}`;
}

export function getCartQuantityForProduct(cart: CartLine[], menuItemId: string) {
  return cart.reduce(
    (sum, line) => (line.menuItem.id === menuItemId ? sum + line.quantity : sum),
    0,
  );
}

export function getRemainingStockForProduct(item: MenuItem, cart: CartLine[]) {
  if (item.dailyStock === null) return null;
  return Math.max(0, item.dailyStock - getCartQuantityForProduct(cart, item.id));
}

export function getMaxQuantityForLine(line: CartLine, cart: CartLine[]) {
  const otherLinesQuantity = cart.reduce(
    (sum, candidate) =>
      candidate.menuItem.id === line.menuItem.id && candidate.key !== line.key
        ? sum + candidate.quantity
        : sum,
    0,
  );
  if (line.menuItem.dailyStock === null) {
    return MAX_ORDER_LINE_QUANTITY;
  }
  return Math.max(
    0,
    Math.min(MAX_ORDER_LINE_QUANTITY, line.menuItem.dailyStock - otherLinesQuantity),
  );
}

export function chooseOptions(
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

function isValidStoredLine(value: unknown): value is CartLine {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<CartLine>;
  return (
    typeof candidate.key === "string" &&
    typeof candidate.quantity === "number" &&
    Number.isSafeInteger(candidate.quantity) &&
    candidate.quantity > 0 &&
    typeof candidate.note === "string" &&
    typeof candidate.menuItem === "object" &&
    candidate.menuItem !== null &&
    typeof candidate.menuItem.id === "string" &&
    Array.isArray(candidate.modifiers)
  );
}

export function loadStoredCart(token: string): CartLine[] {
  if (!token || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${CART_STORAGE_PREFIX}${token}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidStoredLine).slice(0, 30);
  } catch {
    return [];
  }
}

export function saveStoredCart(token: string, cart: CartLine[]) {
  if (!token || typeof window === "undefined") return;
  try {
    if (cart.length === 0) {
      window.localStorage.removeItem(`${CART_STORAGE_PREFIX}${token}`);
    } else {
      window.localStorage.setItem(
        `${CART_STORAGE_PREFIX}${token}`,
        JSON.stringify(cart),
      );
    }
  } catch {
    // Ignore storage quota or private-mode access errors cleanly.
  }
}

export function clearStoredCart(token: string) {
  if (!token || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${CART_STORAGE_PREFIX}${token}`);
  } catch {
    // Ignore storage errors cleanly.
  }
}

export function reconcileCartWithCategories(
  cart: CartLine[],
  categories: Category[],
): { nextCart: CartLine[]; notice: string } {
  if (cart.length === 0) return { nextCart: cart, notice: "" };

  const itemsById = new Map<string, MenuItem>();
  for (const category of categories) {
    for (const item of category.menuItems) {
      itemsById.set(item.id, item);
    }
  }

  let adjusted = false;
  const allocatedByProduct = new Map<string, number>();
  const nextCart: CartLine[] = [];

  for (const line of cart) {
    const freshItem = itemsById.get(line.menuItem.id);
    if (!freshItem) {
      adjusted = true;
      continue;
    }

    const validOptionsById = new Map(
      freshItem.modifierGroups.flatMap((link) =>
        link.modifierGroup.options.map((option) => [option.id, option] as const),
      ),
    );
    const freshModifiers = line.modifiers
      .map((option) => validOptionsById.get(option.id))
      .filter((option): option is ModifierOption => option !== undefined);

    if (freshModifiers.length !== line.modifiers.length) {
      adjusted = true;
    }

    const usedSoFar = allocatedByProduct.get(freshItem.id) ?? 0;
    const stockCap =
      freshItem.dailyStock === null
        ? MAX_ORDER_LINE_QUANTITY
        : Math.max(0, freshItem.dailyStock - usedSoFar);
    const clampedQuantity = Math.min(
      line.quantity,
      MAX_ORDER_LINE_QUANTITY,
      stockCap,
    );

    if (clampedQuantity <= 0) {
      adjusted = true;
      continue;
    }
    if (clampedQuantity !== line.quantity) {
      adjusted = true;
    }

    allocatedByProduct.set(freshItem.id, usedSoFar + clampedQuantity);
    nextCart.push({
      key: line.key,
      menuItem: freshItem,
      quantity: clampedQuantity,
      note: line.note,
      modifiers: freshModifiers,
    });
  }

  return {
    nextCart,
    notice: adjusted
      ? "Bazı ürünlerin stok veya seçenek bilgisi güncellendi."
      : "",
  };
}
