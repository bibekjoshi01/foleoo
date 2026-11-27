import { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Leaf, X } from "lucide-react";
import type { Currency, MenuItem } from "../../shared/menu.js";
import { ItemPrice, OfferBadge } from "../ui/ItemPricing.js";
import { YouTubePlayer } from "../ui/YouTubeVideo.js";

function ItemMedia({ item, videoId }: { item: MenuItem; videoId: string }) {
  const track = useRef<HTMLDivElement>(null);
  const trackId = useId();
  const [video, setVideo] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const player = <YouTubePlayer id={videoId} title={item.name} />;
  if (!item.image || photoFailed)
    return <div className="gm-video-only">{player}</div>;

  return (
    <section
      className="gm-media"
      aria-label="Item photo and video"
      aria-roledescription="carousel"
    >
      <div
        className="gm-media-track"
        ref={track}
        id={trackId}
        onScroll={(event) => {
          const el = event.currentTarget;
          setVideo(el.scrollLeft >= el.clientWidth / 2);
        }}
      >
        <div
          className="gm-media-slide"
          inert={video}
          aria-label="Photo"
          role="group"
        >
          <img
            src={item.image}
            alt={item.name}
            onError={() => setPhotoFailed(true)}
          />
        </div>
        <div
          className="gm-media-slide"
          inert={!video}
          aria-label="Video"
          role="group"
        >
          {video && player}
        </div>
      </div>
      <div className="gm-media-nav">
        <span aria-live="polite">
          {video ? "Video · 2 of 2" : "Photo · 1 of 2"}
        </span>
        <button
          type="button"
          className={video ? undefined : "gm-next-media"}
          aria-controls={trackId}
          aria-label={video ? "Previous slide: photo" : "Next slide: video"}
          onClick={() => {
            const el = track.current;
            if (el) el.scrollTo({ left: video ? 0 : el.clientWidth });
          }}
        >
          {video ? (
            <>
              <ChevronLeft size={20} /> Photo
            </>
          ) : (
            <ChevronRight size={23} aria-hidden="true" />
          )}
        </button>
      </div>
    </section>
  );
}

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
  onAdd,
}: {
  item: MenuItem;
  currency: Currency;
  category?: string;
  onClose: () => void;
  onAdd?: () => void;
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
        {item.youtubeVideoId ? (
          <ItemMedia
            key={item.youtubeVideoId}
            item={item}
            videoId={item.youtubeVideoId}
          />
        ) : (
          item.image &&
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
          ))
        )}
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
          {onAdd && (
            <button type="button" className="button primary" onClick={onAdd}>
              Add to Cart
            </button>
          )}
          {item.description && (
            <p className="gm-item-details-description">{item.description}</p>
          )}
        </div>
      </div>
    </dialog>
  );
}
