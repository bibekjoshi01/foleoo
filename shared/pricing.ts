import type { MenuItem } from "./menu.js";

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
