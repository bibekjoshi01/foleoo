import { useEffect, useId, useRef, useState } from "react";
import { Leaf, X } from "lucide-react";
import type { Currency, MenuItem } from "../../shared/menu.js";
import { ItemPrice, OfferBadge } from "../ui/ItemPricing.js";
import { YouTubeVideo } from "../ui/YouTubeVideo.js";

export function ItemPhoto({ item }: { item: MenuItem }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.image]);
  return item.image && !failed ? (
    <img
      className="gm-item-photo"
      src={item.image}
      alt={item.name}
      width={104}
      height={104}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  ) : null;
}

export function ItemDetails({
  item,
  currency,
  category,
  onClose,
}: {
  item: MenuItem;
  currency: Currency;
  category?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  const close = () => {
    // Close before unmounting so the browser can return focus to the item card.
    ref.current?.close();
    onClose();
  };
  return (
    <dialog
      ref={ref}
      className="gm-item-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="gm-item-details">
        <header>
          <h2 id={titleId}>{item.name}</h2>
          <button type="button" aria-label="Close Item Details" onClick={close}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        {item.image &&
          (failed ? (
            <p className="gm-photo-error" role="status">
              This photo couldn’t be loaded. Please try again.
            </p>
          ) : (
            <img
              src={item.image}
              alt={item.name}
              decoding="async"
              onError={() => setFailed(true)}
            />
          ))}
        <div className="gm-item-details-copy">
          {category && <p className="gm-item-details-category">{category}</p>}
          <div className="gm-item-details-pricing">
            <ItemPrice item={item} currency={currency} />
            <OfferBadge item={item} />
          </div>
          {item.label && (
            <span
              className={`gm-label ${["Vegetarian", "Vegan"].includes(item.label) ? "gm-label--diet" : ""}`}
            >
              {["Vegetarian", "Vegan"].includes(item.label) && (
                <Leaf size={12} aria-hidden="true" />
              )}
              {item.label}
            </span>
          )}
          {item.description && (
            <p className="gm-item-details-description">{item.description}</p>
          )}
          {item.youtubeVideoId && (
            <YouTubeVideo
              key={item.youtubeVideoId}
              id={item.youtubeVideoId}
              title={item.name}
            />
          )}
        </div>
      </div>
    </dialog>
  );
}
