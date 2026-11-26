import type { Currency, Menu, MenuItem, PublicMenu } from "../shared/menu.js";

export function getItemOffer(
  item: Pick<MenuItem, "price" | "offer" | "offerPrice">,
) {
  const price = item.offerPrice;
  if (
    !item.offer ||
    !Number.isFinite(item.price) ||
    item.price <= 0 ||
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    price < 0 ||
    price >= item.price ||
    Math.abs(price * 100 - Math.round(price * 100)) > 0.000001
  )
    return null;
  const regularCents = Math.round(item.price * 100);
  const offerCents = Math.round(price * 100);
  return {
    price,
    percentOff: Math.floor(((regularCents - offerCents) * 100) / regularCents),
  };
}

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
          `${item.name} ${item.description} ${item.label} ${getItemOffer(item) ? "offer" : ""}`,
        ).includes(search)),
  );
}
export function guestMenuSections(
  menu: Menu | PublicMenu,
  matches: MenuItem[],
  category = "all",
) {
  if (category !== "all") {
    const selected = menu.categories.find((section) => section.id === category);
    const items = matches
      .filter((item) => item.category === category)
      .sort((a, b) => Number(!!getItemOffer(b)) - Number(!!getItemOffer(a)));
    return selected && items.length
      ? [{ id: `category-${selected.id}`, name: selected.name, items }]
      : [];
  }
  const offers = matches.filter((item) => getItemOffer(item));
  return [
    ...(offers.length ? [{ id: "offers", name: "Offers", items: offers }] : []),
    ...menu.categories.map((section) => ({
      id: `category-${section.id}`,
      name: section.name,
      items: matches.filter(
        (item) => item.category === section.id && !getItemOffer(item),
      ),
    })),
  ].filter((section) => section.items.length);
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
    advertisement: menu.advertisement,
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
