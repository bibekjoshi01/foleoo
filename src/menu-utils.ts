import type { Currency, Menu, PublicMenu } from "../shared/menu.js";

export function formatPrice(value: number, currency: Currency) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}
export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}
export function visibleMenuItems(menu: Menu | PublicMenu, query = "") {
  const search = normalizeSearch(query);
  return menu.items.filter(
    (item) =>
      item.available &&
      (!search ||
        normalizeSearch(
          `${item.name} ${item.description} ${item.label}`,
        ).includes(search)),
  );
}
export function menuSnapshot(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) => {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const object = entry as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(object)
          .sort()
          .map((key) => [key, object[key]]),
      );
    }
    return entry;
  });
}
export function guestContent(menu: Menu | null) {
  if (!menu) return "";
  return menuSnapshot({
    restaurant: menu.restaurant,
    categories: menu.categories,
    items: menu.items,
  });
}
export function contrastText(hex: string) {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)
    ?.map((value) => {
      const number = parseInt(value, 16) / 255;
      return number <= 0.04045
        ? number / 12.92
        : ((number + 0.055) / 1.055) ** 2.4;
    });
  if (!channels || channels.length !== 3 || channels.some(Number.isNaN))
    return "#ffffff";
  const light =
    channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  return 1.05 / (light + 0.05) >= 4.5 ? "#ffffff" : "#000000";
}
export function plural(
  count: number,
  singular: string,
  multiple = `${singular}s`,
) {
  return `${count} ${count === 1 ? singular : multiple}`;
}
