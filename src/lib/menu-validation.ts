export const MENU_IMAGE_URL_ERROR =
  "Görsel adresi yalnızca https:// veya /menu/ ile başlamalıdır.";

export function normalizeMenuImageUrl(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false, error: MENU_IMAGE_URL_ERROR };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (trimmed.length > 500 || /\s/.test(trimmed)) {
    return { ok: false, error: MENU_IMAGE_URL_ERROR };
  }
  if (trimmed.startsWith("/menu/")) {
    if (trimmed.length <= "/menu/".length || trimmed.includes("..")) {
      return { ok: false, error: MENU_IMAGE_URL_ERROR };
    }
    return { ok: true, value: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { ok: false, error: MENU_IMAGE_URL_ERROR };
    }
    return { ok: true, value: trimmed };
  } catch {
    return { ok: false, error: MENU_IMAGE_URL_ERROR };
  }
}
