import {
  Fragment,
  useEffect,
  useId,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Info,
  Leaf,
  MapPin,
  MessageCircle,
  Globe,
  Phone,
  Play,
  Search,
  Utensils,
  Wifi,
  X,
} from "lucide-react";
import type { Advertisement, Menu, PublicMenu } from "../../shared/menu.js";
import type { PublicSocialLink } from "../../shared/social.js";
import {
  contrastText,
  guestMenuSections,
  getItemOffer,
  plural,
  visibleMenuItems,
} from "../menu-utils.js";
import "./guest.css";
import { ItemPrice, OfferBadge } from "../ui/ItemPricing.js";
import { ItemPhoto, ItemDetails } from "./ItemDetails.js";
import GuestFeedback from "./GuestFeedback.js";
import { Dialog } from "../ui/common.js";
import SocialIcon from "../ui/SocialIcon.js";
function MenuAd({ ad, preview }: { ad: Advertisement; preview: boolean }) {
  const format = ad.format ?? "card";
  if (!ad.enabled) return null;
  if (format === "banner") {
    if (!ad.image) return null;
    const image = (
      <img src={ad.image} alt={ad.headline.trim() || "Venue promotion"} />
    );
    return (
      <aside className="gm-ad gm-ad-banner" aria-label="Advertisement">
        <small>Advertisement</small>
        {ad.link && !preview ? (
          <a href={ad.link} target="_blank" rel="sponsored noopener noreferrer">
            {image}
          </a>
        ) : (
          image
        )}
      </aside>
    );
  }
  if (!ad.headline.trim()) return null;
  return (
    <aside className={`gm-ad gm-ad-${format}`} aria-label="Advertisement">
      <div className="gm-ad-copy">
        <small>Advertisement</small>
        <h2>{ad.headline}</h2>
        {ad.message && <p>{ad.message}</p>}
        {ad.link &&
          (preview ? (
            <span className="gm-ad-link">Learn More ↗</span>
          ) : (
            <a
              className="gm-ad-link"
              href={ad.link}
              target="_blank"
              rel="sponsored noopener noreferrer"
            >
              Learn More ↗
            </a>
          ))}
      </div>
      {format !== "text" && ad.image && <img src={ad.image} alt="" />}
    </aside>
  );
}
function GuestWifi({ name, password }: { name: string; password: string }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  return (
    <details className="gm-wifi">
      <summary>
        <Wifi size={17} aria-hidden="true" />
        Guest Wi-Fi
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="gm-wifi-content">
        <div>
          <span>Network</span>
          <strong>{name}</strong>
        </div>
        {password ? (
          <div>
            <span>Password</span>
            <strong className="gm-wifi-password">{password}</strong>
            <button
              type="button"
              aria-label="Copy Wi-Fi Password"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(password);
                  setCopied(true);
                  setError("");
                } catch {
                  setError("Select and copy the password above.");
                }
              }}
            >
              {copied ? <Check size={17} /> : <Copy size={17} />}
            </button>
          </div>
        ) : (
          <p>Ask a member of staff for the password.</p>
        )}
        <span className="gm-wifi-feedback" role="status">
          {copied ? "Password copied." : error}
        </span>
      </div>
    </details>
  );
}
export default function GuestMenu({
  menu,
  preview = false,
  feedbackEnabled = false,
  socialLinks = [],
  onAdd,
  quantities = {},
  orderActions,
}: {
  menu: Menu | PublicMenu;
  preview?: boolean;
  feedbackEnabled?: boolean;
  socialLinks?: PublicSocialLink[];
  onAdd?: (id: string) => void;
  quantities?: Record<string, number>;
  orderActions?: ReactNode;
}) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showVenueAbout, setShowVenueAbout] = useState(false);
  const instanceId = useId();
  const resultsId = `${instanceId}-menu-items`;
  const available = visibleMenuItems(menu);
  const selectedItem = available.find((item) => item.id === selectedId);
  const matches = visibleMenuItems(menu, query);
  const categories = menu.categories.filter((category) =>
    available.some((item) => item.category === category.id),
  );
  useEffect(() => {
    if (category !== "all" && !categories.some((item) => item.id === category))
      setCategory("all");
  }, [category, categories]);
  const shown = matches.filter(
    (item) => category === "all" || item.category === category,
  );
  const sections = guestMenuSections(menu, matches, category);
  const placement = menu.advertisement?.placement ?? "top";
  const ad = menu.advertisement?.enabled ? (
    <MenuAd ad={menu.advertisement} preview={preview} />
  ) : null;
  const middleItem =
    ad && placement === "middle"
      ? sections.flatMap((section) => section.items)[
          Math.ceil(shown.length / 2) - 1
        ]
      : undefined;
  const restaurant = menu.restaurant;
  const hasVenueDetails = Boolean(
    restaurant.description ||
    restaurant.address ||
    restaurant.hours ||
    restaurant.wifi ||
    restaurant.contactNumber ||
    restaurant.website ||
    socialLinks.length > 0,
  );
  const navigation = (
    <>
      <button
        type="button"
        className={category === "all" ? "is-selected" : ""}
        aria-pressed={category === "all"}
        onClick={() => setCategory("all")}
      >
        <span>All Items</span>
        <span>{matches.length}</span>
      </button>
      {categories.map((item) => (
        <button
          type="button"
          key={item.id}
          className={category === item.id ? "is-selected" : ""}
          aria-pressed={category === item.id}
          onClick={() => setCategory(item.id)}
        >
          <span>{item.name}</span>
          <span>
            {matches.filter((match) => match.category === item.id).length}
          </span>
        </button>
      ))}
    </>
  );
  return (
    <div
      className="gm-root"
      style={
        {
          "--gm-accent": restaurant.accent,
          "--gm-on-accent": contrastText(restaurant.accent),
        } as CSSProperties
      }
    >
      {!preview && (
        <a className="gm-skip" href={`#${resultsId}`}>
          Skip to Menu
        </a>
      )}
      <header className="gm-header">
        <div className="gm-container">
          {hasVenueDetails && (
            <button
              type="button"
              className="gm-mobile-about"
              aria-haspopup="dialog"
              onClick={() => setShowVenueAbout(true)}
            >
              <Info size={15} aria-hidden="true" /> About
            </button>
          )}
          <div className="gm-identity">
            <span className="gm-venue-icon" aria-hidden="true">
              <Utensils size={26} strokeWidth={1.5} />
            </span>
            <div>
              <span className="gm-eyebrow">MENU</span>
              <h1>{restaurant.name}</h1>
              {restaurant.tagline && (
                <p className="gm-tagline">{restaurant.tagline}</p>
              )}
            </div>
          </div>
        </div>
      </header>
      <div className="gm-container">
        {placement === "top" && ad}
        {hasVenueDetails && (
          <section className="gm-venue-details" aria-label="Venue Information">
            {restaurant.description && (
              <p className="gm-description">{restaurant.description}</p>
            )}
            {(restaurant.address ||
              restaurant.hours ||
              restaurant.wifi ||
              restaurant.contactNumber ||
              restaurant.website ||
              socialLinks.length > 0) && (
              <div className="gm-venue-info">
                {restaurant.address && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(restaurant.address)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MapPin size={16} aria-hidden="true" />
                    <span>{restaurant.address}</span>
                  </a>
                )}
                {restaurant.hours && (
                  <span>
                    <Clock3 size={16} aria-hidden="true" />
                    <span>{restaurant.hours}</span>
                  </span>
                )}
                {restaurant.contactNumber && (
                  <a
                    href={`tel:${restaurant.contactNumber.replace(/[^+\d]/g, "")}`}
                  >
                    <Phone size={16} aria-hidden="true" />
                    <span>{restaurant.contactNumber}</span>
                  </a>
                )}
                {restaurant.website && (
                  <a href={restaurant.website} target="_blank" rel="noreferrer">
                    <Globe size={16} aria-hidden="true" />
                    <span>
                      {restaurant.website.replace(/^https:\/\/(www\.)?/, "")}
                    </span>
                  </a>
                )}
                {socialLinks.length > 0 && (
                  <div className="gm-social-links" aria-label="Social Media">
                    {socialLinks.map(({ platform, name, url }) => (
                      <a
                        key={platform}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={name}
                        title={name}
                      >
                        <SocialIcon platform={platform} size={19} />
                        <span>{name}</span>
                      </a>
                    ))}
                  </div>
                )}
                {restaurant.wifi && (
                  <GuestWifi
                    name={restaurant.wifi}
                    password={restaurant.wifiPassword}
                  />
                )}
              </div>
            )}
          </section>
        )}
        <div className="gm-layout">
          <aside className="gm-category-sidebar">
            <span>Categories</span>
            <nav aria-label="Menu Categories">{navigation}</nav>
          </aside>
          <div className="gm-main">
            {(available.length > 0 || orderActions) && (
              <div className="gm-tools">
                {orderActions}
                {available.length > 0 && (
                  <>
                    <div className="gm-search-row">
                      <label className="gm-search">
                        <Search size={19} aria-hidden="true" />
                        <input
                          type="search"
                          aria-label="Search Menu"
                          placeholder="Search Menu"
                          value={query}
                          onChange={(event) => {
                            setQuery(event.target.value);
                            setCategory("all");
                          }}
                        />
                        {query && (
                          <button
                            type="button"
                            aria-label="Clear Search"
                            onClick={() => setQuery("")}
                          >
                            <X size={18} />
                          </button>
                        )}
                      </label>
                      <span className="gm-currency">
                        Prices in {restaurant.currency}
                      </span>
                    </div>
                    <nav
                      className="gm-category-tabs"
                      aria-label="Menu Categories"
                    >
                      {navigation}
                    </nav>
                  </>
                )}
              </div>
            )}
            <div id={resultsId} className="gm-results" tabIndex={-1}>
              <p
                className="gm-result-announcement"
                role="status"
                aria-live="polite"
              >
                {query
                  ? `${plural(shown.length, "result")} for “${query}”`
                  : ""}
              </p>
              {sections.map((section) => {
                const items = section.items;
                return (
                  <section
                    className="gm-section"
                    key={section.id}
                    aria-labelledby={`${instanceId}-category-${section.id}`}
                  >
                    <header className="gm-section-heading">
                      <h2 id={`${instanceId}-category-${section.id}`}>
                        {section.name}
                      </h2>
                      <span>{plural(items.length, "item")}</span>
                    </header>
                    <div className="gm-items">
                      {items.map((item) => (
                        <Fragment key={item.id}>
                          <article
                            className={`gm-item${getItemOffer(item) ? " gm-item--offer" : ""}`}
                          >
                            <div className="gm-item-copy">
                              <div className="gm-item-heading">
                                <h3>{item.name}</h3>
                                <OfferBadge item={item} />
                                {item.youtubeVideoId && (
                                  <span className="gm-label">
                                    <Play size={12} aria-hidden="true" /> Video
                                  </span>
                                )}
                              </div>
                              <div className="gm-item-meta">
                                <ItemPrice
                                  item={item}
                                  currency={restaurant.currency}
                                />
                                {item.label && (
                                  <span
                                    className={`gm-label ${["Vegetarian", "Vegan"].includes(item.label) ? "gm-label--diet" : ""}`}
                                  >
                                    {["Vegetarian", "Vegan"].includes(
                                      item.label,
                                    ) && <Leaf size={12} aria-hidden="true" />}
                                    {item.label}
                                  </span>
                                )}
                              </div>
                              {onAdd && (
                                <button
                                  type="button"
                                  className="gm-order-add"
                                  disabled={quantities[item.id] === 99}
                                  aria-label={`Add ${item.name} to cart`}
                                  onClick={() => onAdd(item.id)}
                                >
                                  + Add
                                  {quantities[item.id]
                                    ? ` · ${quantities[item.id]}`
                                    : ""}
                                </button>
                              )}
                            </div>
                            <ItemPhoto item={item} />
                            <button
                              type="button"
                              className="gm-item-open"
                              aria-label={`View ${item.name}${item.youtubeVideoId ? " with video" : ""}`}
                              aria-haspopup="dialog"
                              onClick={(event) => {
                                event.currentTarget.focus({
                                  preventScroll: true,
                                });
                                setSelectedId(item.id);
                              }}
                            />
                          </article>
                          {middleItem?.id === item.id && ad}
                        </Fragment>
                      ))}
                    </div>
                  </section>
                );
              })}
              {!shown.length && (
                <div className="gm-empty">
                  <Utensils size={29} strokeWidth={1.5} aria-hidden="true" />
                  <h2>
                    {available.length
                      ? "No Items Found"
                      : "Menu Currently Unavailable"}
                  </h2>
                  <p>
                    {available.length
                      ? "Try another search or view all items."
                      : "Please ask a member of staff for the current menu."}
                  </p>
                  {available.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        setCategory("all");
                      }}
                    >
                      View All Items
                    </button>
                  )}
                </div>
              )}
            </div>
            {(placement === "bottom" ||
              (placement === "middle" && !middleItem)) &&
              ad}
            <footer className="gm-footer">
              <p>Questions about ingredients? Ask a member of staff.</p>
              <span>
                Menu by <strong>Foleoo.</strong>
              </span>
              {!preview && (
                <nav className="gm-legal-links" aria-label="Legal information">
                  <a href="/privacy">Privacy</a>
                  <span aria-hidden="true">·</span>
                  <a href="/terms">Terms</a>
                </nav>
              )}
              {preview && (
                <span className="gm-preview-note">
                  Draft Preview · Customers see your published menu.
                </span>
              )}
            </footer>
          </div>
        </div>
      </div>
      {!preview &&
        feedbackEnabled &&
        createPortal(
          <button
            type="button"
            className="gm-feedback-fab"
            aria-haspopup="dialog"
            style={
              {
                "--gm-accent": restaurant.accent,
                "--gm-on-accent": contrastText(restaurant.accent),
              } as CSSProperties
            }
            onClick={() => setShowFeedback(true)}
          >
            <MessageCircle size={19} aria-hidden="true" />
            <span>Give Feedback</span>
          </button>,
          document.body,
        )}
      {selectedItem && (
        <ItemDetails
          key={`${selectedItem.id}-${selectedItem.image}`}
          item={selectedItem}
          onAdd={
            onAdd && quantities[selectedItem.id] !== 99
              ? () => {
                  onAdd(selectedItem.id);
                  setSelectedId(null);
                }
              : undefined
          }
          currency={restaurant.currency}
          category={
            menu.categories.find(
              (section) => section.id === selectedItem.category,
            )?.name
          }
          onClose={() => setSelectedId(null)}
        />
      )}
      {showVenueAbout && (
        <Dialog
          title="About"
          description={restaurant.name}
          onClose={() => setShowVenueAbout(false)}
        >
          <div className="gm-about-dialog">
            {restaurant.description && (
              <p className="gm-about-dialog-description">
                {restaurant.description}
              </p>
            )}
            <div className="gm-about-dialog-info">
              {restaurant.address && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(restaurant.address)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MapPin size={17} aria-hidden="true" />
                  <span>{restaurant.address}</span>
                </a>
              )}
              {restaurant.hours && (
                <span>
                  <Clock3 size={17} aria-hidden="true" />
                  <span>{restaurant.hours}</span>
                </span>
              )}
              {restaurant.contactNumber && (
                <a
                  href={`tel:${restaurant.contactNumber.replace(/[^+\d]/g, "")}`}
                >
                  <Phone size={17} aria-hidden="true" />
                  <span>{restaurant.contactNumber}</span>
                </a>
              )}
              {restaurant.website && (
                <a href={restaurant.website} target="_blank" rel="noreferrer">
                  <Globe size={17} aria-hidden="true" />
                  <span>
                    {restaurant.website.replace(/^https:\/\/(www\.)?/, "")}
                  </span>
                </a>
              )}
              {socialLinks.length > 0 && (
                <div
                  className="gm-social-links gm-about-social-links"
                  aria-label="Social Media"
                >
                  {socialLinks.map(({ platform, name, url }) => (
                    <a
                      key={platform}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={name}
                      title={name}
                    >
                      <SocialIcon platform={platform} size={21} />
                      <span>{name}</span>
                    </a>
                  ))}
                </div>
              )}
              {restaurant.wifi && (
                <GuestWifi
                  name={restaurant.wifi}
                  password={restaurant.wifiPassword}
                />
              )}
            </div>
          </div>
        </Dialog>
      )}
      {showFeedback && (
        <GuestFeedback
          venueId={menu.id}
          onClose={() => setShowFeedback(false)}
        />
      )}
    </div>
  );
}
