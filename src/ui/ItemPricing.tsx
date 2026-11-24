import { Tag } from "lucide-react";
import type { Currency, MenuItem } from "../../shared/menu.js";
import { formatPrice, getItemOffer } from "../menu-utils.js";

export function ItemPrice({
  item,
  currency,
}: {
  item: MenuItem;
  currency: Currency;
}) {
  const offer = getItemOffer(item);
  return (
    <span
      className={`menu-item-prices${offer ? " menu-item-prices--offer" : ""}`}
    >
      <strong>
        {offer && <span className="sr-only">Offer Price: </span>}
        {formatPrice(offer?.price ?? item.price, currency)}
      </strong>
      {offer && (
        <del>
          <span className="sr-only">Regular Price: </span>
          {formatPrice(item.price, currency)}
        </del>
      )}
    </span>
  );
}

export function OfferBadge({ item }: { item: MenuItem }) {
  const offer = getItemOffer(item);
  if (!offer) return null;
  return (
    <span className="menu-offer-badge">
      <Tag size={12} aria-hidden="true" />
      Offer
      {offer.percentOff > 0 && (
        <>
          <span aria-hidden="true">·</span>
          {offer.percentOff}% Off
        </>
      )}
    </span>
  );
}
