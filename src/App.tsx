import React, { useState, useEffect, useRef } from "react";
import {
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Coffee,
  Download,
  ExternalLink,
  Eye,
  ImagePlus,
  Info,
  LayoutGrid,
  Leaf,
  Link,
  List,
  LoaderCircle,
  MapPin,
  Menu as MenuIcon,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  Utensils,
  UtensilsCrossed,
  Wifi,
  X,
  Clock,
  CircleHelp,
  CheckCircle2,
} from "lucide-react";
import { menuUrl, makePrintSvg, download } from "./qr.js";

import type { ReactNode, ChangeEvent, CSSProperties } from "react";
import type {
  Category,
  Currency,
  Menu,
  MenuItem,
  MenuState,
  PublicMenu,
  PublicMenuResponse,
  QrDesign,
  Restaurant,
} from "../shared/menu.js";
import { request, uploadImage, errorMessage, ApiError } from "./api.js";
import { OwnerGate, useOwner, AccountControls, VenuePicker } from "./auth.js";
type SaveMenu = (menu: Menu) => Promise<boolean>;
type EditorProps = {
  menu: Menu;
  save: SaveMenu;
  notify: (message: string) => void;
};
type EditingItem = Omit<MenuItem, "price"> & {
  price: number | string;
  isNew?: boolean;
};

const money = (value: number, currency: Currency) =>
  new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value);
const cx = (...classes: (string | false | undefined)[]) =>
  classes.filter(Boolean).join(" ");
const uid = () => crypto.randomUUID();

function Brand({ small = false }) {
  return (
    <span className={cx("brand", small && "brand-small")}>
      <span className="brand-mark">
        <span />
        <span />
        <span />
      </span>
      folio<span className="brand-dot">.</span>
    </span>
  );
}

function EmptyImage({ name }: { name: string }) {
  return (
    <div className="empty-image">
      <UtensilsCrossed size={30} />
      <span>{name}</span>
    </div>
  );
}

function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={cx("modal", wide && "modal-wide")}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-inner">
        <div className="modal-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function HeroArt() {
  return (
    <svg
      className="hero-art"
      viewBox="0 0 310 175"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M30 150c45-38 62 11 98-15s40-9 70-1 46-3 82-29"
        stroke="#b7ceca"
        strokeWidth="1.2"
        strokeDasharray="4 6"
      />
      <g transform="rotate(-13 150 90)">
        <rect
          x="105"
          y="14"
          width="116"
          height="149"
          rx="9"
          fill="#fff"
          stroke="#9dbab1"
        />
        <rect x="115" y="24" width="96" height="128" rx="4" fill="#f4f9f5" />
        <path
          d="M147 42h33M141 50h45"
          stroke="#789d8b"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <g stroke="#2b5147" strokeWidth="4">
          <path d="M137 65h18v18h-18zM172 65h18v18h-18zM137 100h18v18h-18z" />
          <path d="M163 65v16m-1 11h12v9h16v17h-17m-11-11v11m17-27h11M142 89h12m1 1v5m8-7v8m-29 1h7" />
        </g>
        <path
          d="M149 136h30"
          stroke="#789d8b"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
      <g transform="rotate(12 250 112)">
        <ellipse
          cx="254"
          cy="107"
          rx="34"
          ry="34"
          fill="#d8e9dc"
          stroke="#92b09e"
        />
        <ellipse
          cx="254"
          cy="107"
          rx="24"
          ry="24"
          fill="#fafaf1"
          stroke="#92b09e"
        />
        <path d="M242 110c8-18 17-17 24-8-2 13-10 20-24 8Z" fill="#b6cda4" />
        <path d="m245 113 18-12" stroke="#6e8d61" strokeWidth="1.5" />
      </g>
      <path
        d="M65 56v24c0 8 8 8 8 0V56m-4 0v36m14-36v36"
        stroke="#6f9180"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="m249 27 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#7d9e87" />
      <path d="m85 119 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#7d9e87" />
    </svg>
  );
}

function GuestMenu({
  menu,
  compact = false,
  preview = false,
}: {
  menu: Menu | PublicMenu;
  compact?: boolean;
  preview?: boolean;
}) {
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [wifiOpen, setWifiOpen] = useState(false);
  const items = menu.items.filter(
    (item) =>
      item.available &&
      (category === "all" || item.category === category) &&
      `${item.name} ${item.description}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const categories = menu.categories.filter((cat) =>
    menu.items.some((item) => item.available && item.category === cat.id),
  );
  const r = menu.restaurant;
  return (
    <div
      className={cx("guest-menu", compact && "guest-compact")}
      style={{ "--guest-accent": r.accent } as CSSProperties}
    >
      {compact && (
        <div className="phone-status">
          <span>9:41</span>
          <span>●●● ▰</span>
        </div>
      )}
      <div className="guest-cover">
        <div className="cover-lines" />
        <span className="guest-venue-icon">
          <Coffee size={compact ? 27 : 36} />
        </span>
        <span className="guest-overline">YOUR NEIGHBOURHOOD FAVOURITE</span>
        <h1>{r.name}</h1>
        <p>{r.tagline}</p>
      </div>
      <div className="guest-information">
        <span>
          <MapPin size={13} />
          {r.address || "Welcome to our table"}
        </span>
        {r.wifi && (
          <button
            onClick={() => setWifiOpen(!wifiOpen)}
            aria-expanded={wifiOpen}
          >
            <Wifi size={14} /> Wi-Fi
          </button>
        )}
      </div>
      {wifiOpen && (
        <div className="guest-wifi">
          <strong>{r.wifi}</strong>
          <span>
            {r.wifiPassword
              ? `Password: ${r.wifiPassword}`
              : "Ask our team for the password."}
          </span>
        </div>
      )}
      {!compact && (
        <div className="guest-welcome">
          <p>{r.description}</p>
          {r.hours && (
            <span>
              <Clock size={14} />
              {r.hours}
            </span>
          )}
        </div>
      )}
      <div className="guest-body">
        <label className="guest-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Find something delicious…"
            aria-label="Search the guest menu"
          />
        </label>
        <div className="guest-categories">
          <button
            className={category === "all" ? "selected" : ""}
            onClick={() => setCategory("all")}
          >
            All items
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              className={category === cat.id ? "selected" : ""}
              onClick={() => setCategory(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>
        {categories
          .filter((cat) => category === "all" || category === cat.id)
          .map((cat) => {
            const group = items.filter((item) => item.category === cat.id);
            if (!group.length) return null;
            return (
              <section className="guest-section" key={cat.id}>
                <div className="guest-section-title">
                  <h2>{cat.name}</h2>
                  <span>{group.length} items</span>
                </div>
                {group.map((item) => (
                  <article className="guest-item" key={item.id}>
                    <div className="guest-item-copy">
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <strong>{money(item.price, r.currency)}</strong>
                      {item.label === "Vegetarian" || item.label === "Vegan" ? (
                        <span className="guest-diet">
                          <Leaf size={11} />
                          {item.label}
                        </span>
                      ) : item.label ? (
                        <span className="guest-popular">{item.label}</span>
                      ) : null}
                    </div>
                    {item.image && (
                      <img
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    )}
                  </article>
                ))}
              </section>
            );
          })}
        {!items.length && (
          <div className="empty-state">
            <Coffee size={30} />
            <h3>
              {search
                ? "Nothing on the menu just yet"
                : "Something good is coming"}
            </h3>
            <p>
              {search
                ? "Try a different search or category."
                : "Please check back soon or ask our team."}
            </p>
          </div>
        )}
        <div className="guest-footer">
          <span>Made with care. Served with love.</span>
          <span>
            Menu by <Brand small />
          </span>
          {preview && !compact && (
            <small>This is a preview of your draft menu.</small>
          )}
        </div>
      </div>
      {compact && <div className="phone-home" />}
    </div>
  );
}

function PublicPage() {
  const [state, setState] = useState<{
    loading?: boolean;
    menu?: PublicMenu;
    error?: string;
  }>({ loading: true });
  const slug = window.location.pathname.split("/")[2];
  useEffect(() => {
    request<PublicMenuResponse>(`/api/public/${encodeURIComponent(slug)}`)
      .then((data) => {
        setState(data);
        document.title = `${data.menu.restaurant.name} — Menu`;
      })
      .catch((error) => setState({ error: error.message }));
  }, [slug]);
  if (!state.menu)
    return (
      <div className="loading-page">
        {state.loading ? (
          <LoaderCircle className="spin" />
        ) : (
          <UtensilsCrossed />
        )}
        <h2>
          {state.loading ? "A little something delicious…" : "Menu unavailable"}
        </h2>
        {state.error && <p>{state.error}</p>}
      </div>
    );
  return (
    <main className="public-page">
      <GuestMenu menu={state.menu} />
    </main>
  );
}

function ItemForm({
  item,
  categories,
  currency,
  onSubmit,
  onDelete,
  onClose,
}: {
  item: EditingItem;
  categories: Category[];
  currency: Currency;
  onSubmit: (item: MenuItem) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<EditingItem>(item);
  const { venue } = useOwner();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof EditingItem>(key: K, value: EditingItem[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 2000000
    ) {
      setError("Choose a JPG, PNG, or WebP image under 2 MB.");
      return;
    }
    setUploading(true);
    try {
      set("image", await uploadImage(venue.id, file));
      setError("");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  }
  return (
    <Modal
      title={item.isNew ? "Something new on the menu?" : "Make it just right."}
      subtitle="Good details make a delicious first impression."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (
            !form.name.trim() ||
            form.price === "" ||
            !Number.isFinite(Number(form.price)) ||
            Number(form.price) < 0
          )
            return setError("Add a name and a valid price.");
          const { isNew, ...clean } = form;
          onSubmit({
            ...clean,
            name: clean.name.trim(),
            price: Number(clean.price),
          });
        }}
      >
        <div className="image-upload">
          {form.image ? (
            <img src={form.image} alt="Item preview" />
          ) : (
            <ImagePlus size={26} />
          )}
          <div>
            <strong>A picture worth a thousand cravings.</strong>
            <label className="text-button">
              {form.image ? "Change photo" : "Upload a photo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={upload}
                hidden
              />
            </label>
            <small>JPG, PNG, WebP · up to 2 MB</small>
          </div>
          {form.image && (
            <button
              type="button"
              className="icon-button"
              onClick={() => set("image", "")}
              aria-label="Remove photo"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <label className="field">
          Item name
          <input
            required
            maxLength={100}
            value={form.name}
            onChange={(event) => set("name", event.target.value)}
            placeholder="e.g. Avocado on toast"
            autoFocus
          />
        </label>
        <label className="field">
          Description
          <textarea
            maxLength={500}
            rows={3}
            value={form.description}
            onChange={(event) => set("description", event.target.value)}
            placeholder="Tell your guests what makes it good."
          />
        </label>
        <div className="form-row">
          <label className="field">
            Price ({currency})
            <input
              required
              type="number"
              min="0"
              max="10000000"
              step="0.01"
              value={form.price}
              onChange={(event) => set("price", event.target.value)}
              placeholder="0.00"
            />
          </label>
          <label className="field">
            Category
            <span className="select-wrap">
              <select
                value={form.category}
                onChange={(event) => set("category", event.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </span>
          </label>
        </div>
        <div className="form-row">
          <label className="field">
            A little label
            <span className="select-wrap">
              <select
                value={form.label}
                onChange={(event) =>
                  set("label", event.target.value as MenuItem["label"])
                }
              >
                <option value="">No label</option>
                <option>Popular</option>
                <option>Vegetarian</option>
                <option>Vegan</option>
                <option>New</option>
              </select>
              <ChevronDown size={15} />
            </span>
          </label>
          <div className="field">
            Availability
            <button
              type="button"
              className="availability-field"
              onClick={() => set("available", !form.available)}
            >
              <span
                className={cx("switch", form.available && "on")}
                role="switch"
                aria-checked={form.available}
                aria-label="Item available"
              />
              <span>
                {form.available ? "Available to order" : "Currently sold out"}
              </span>
            </button>
          </div>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {confirmDelete && (
          <div className="delete-confirm">
            <p>Remove “{item.name}” from your draft menu?</p>
            <button type="button" className="danger-button" onClick={onDelete}>
              Yes, remove item
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setConfirmDelete(false)}
            >
              Keep it
            </button>
          </div>
        )}
        <div className="modal-actions">
          {!item.isNew && (
            <button
              type="button"
              className="icon-button danger"
              aria-label="Delete menu item"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={18} />
            </button>
          )}
          <div className="spacer" />
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" type="submit" disabled={uploading}>
            <Check size={16} />
            {uploading
              ? "Uploading…"
              : item.isNew
                ? "Add to menu"
                : "Save item"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function MenuEditor({ menu, save, notify }: EditorProps) {
  const [category, setCategory] = useState(menu.categories[0]?.id);
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState("grid");
  const [editing, setEditing] = useState<EditingItem | null>(null);
  const [categoryModal, setCategoryModal] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const selected =
    menu.categories.find((cat) => cat.id === category) || menu.categories[0];
  const items = menu.items.filter(
    (item) =>
      (search || item.category === selected.id) &&
      `${item.name} ${item.description}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const available = menu.items.filter((item) => item.available).length;
  return (
    <>
      <div className="page-title-row">
        <div>
          <div className="eyebrow">A GOOD DAY STARTS WITH A GOOD MENU</div>
          <h1>
            Your menu<span className="mint-dot">.</span>
          </h1>
          <p>A little edit here. A delicious first impression there.</p>
        </div>
        <button
          className="button primary"
          onClick={() =>
            setEditing({
              id: uid(),
              name: "",
              description: "",
              price: "",
              image: "",
              label: "",
              available: true,
              category: selected.id,
              isNew: true,
            })
          }
        >
          <Plus size={17} />
          Add menu item
        </button>
      </div>
      <div className="fresh-banner">
        <div>
          <span className="banner-kicker">
            <span className="mini-star">✳</span> FRESH MENUS. FOREVER QRs.
          </span>
          <h2>
            Change the menu.
            <br />
            Keep the QR.
          </h2>
          <p>
            New specials, new prices, same little square.
            <br />
            Publish an update whenever inspiration strikes.
          </p>
        </div>
        <HeroArt />
      </div>
      <div className="menu-summary">
        <span>
          <Utensils size={15} />
          <strong>{menu.items.length}</strong> menu items
        </span>
        <span>
          <LayoutGrid size={15} />
          <strong>{menu.categories.length}</strong> categories
        </span>
        <span>
          <span className="status-dot" />
          <strong>{available}</strong> available
        </span>
      </div>
      <div className="menu-content">
        <div className="section-heading">
          <h2>A taste of your place</h2>
          <button
            className="text-button"
            onClick={() => {
              setCategoryName("");
              setRenaming(null);
              setCategoryModal(true);
            }}
          >
            <Plus size={15} />
            Add category
          </button>
        </div>
        <div className="category-tabs">
          {menu.categories.map((cat, index) => (
            <button
              key={cat.id}
              className={cx("category-tab", selected.id === cat.id && "active")}
              onClick={() => {
                setCategory(cat.id);
                setSearch("");
              }}
            >
              {index === 0 ? (
                <Utensils size={15} />
              ) : index === 1 ? (
                <Coffee size={15} />
              ) : null}
              {cat.name}
              <span>
                {menu.items.filter((item) => item.category === cat.id).length}
              </span>
            </button>
          ))}
        </div>
        <div className="items-toolbar">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label="Search menu items"
              placeholder="Search your menu…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                className="icon-button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </label>
          <div className="view-switch">
            <button
              className={layout === "grid" ? "active" : ""}
              aria-label="Grid view"
              aria-pressed={layout === "grid"}
              onClick={() => setLayout("grid")}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              className={layout === "list" ? "active" : ""}
              aria-label="List view"
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
            >
              <List size={18} />
            </button>
          </div>
        </div>
        <div className="item-section-header">
          <h3>
            {search ? `Search results` : selected.name}
            <span>{items.length} items</span>
          </h3>
          {!search && (
            <button
              className="icon-button"
              aria-label={`Edit ${selected.name} category`}
              onClick={() => {
                setCategoryName(selected.name);
                setRenaming(selected.id);
                setCategoryModal(true);
              }}
            >
              <Pencil size={14} />
            </button>
          )}
        </div>
        <div className={cx("item-grid", layout === "list" && "item-list")}>
          {items.map((item) => (
            <article
              className={cx("menu-card", !item.available && "sold-out")}
              key={item.id}
            >
              <div className="menu-card-image">
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.name}
                    onError={(event) => {
                      event.currentTarget.style.visibility = "hidden";
                    }}
                  />
                ) : (
                  <EmptyImage name={item.name} />
                )}
                <div className="image-tags">
                  {item.label && (
                    <span
                      className={cx(
                        "item-tag",
                        ["Vegetarian", "Vegan"].includes(item.label) &&
                          "vegetarian",
                      )}
                    >
                      {["Vegetarian", "Vegan"].includes(item.label) && (
                        <Leaf size={11} />
                      )}{" "}
                      {item.label}
                    </span>
                  )}
                </div>
                <button
                  className="card-edit"
                  aria-label={`Edit ${item.name}`}
                  onClick={() => setEditing(item)}
                >
                  <Pencil size={14} />
                </button>
              </div>
              <div className="menu-card-copy">
                <div className="card-title">
                  <h3>{item.name}</h3>
                </div>
                <p>{item.description}</p>
                <div className="card-footer">
                  <strong>{money(item.price, menu.restaurant.currency)}</strong>
                  <button
                    className="availability-toggle"
                    role="switch"
                    aria-checked={item.available}
                    aria-label={`${item.name} available`}
                    onClick={() =>
                      save({
                        ...menu,
                        items: menu.items.map((existing) =>
                          existing.id === item.id
                            ? { ...existing, available: !existing.available }
                            : existing,
                        ),
                      })
                    }
                  >
                    <span>{item.available ? "Available" : "Sold out"}</span>
                    <span className={cx("switch", item.available && "on")} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
        {!items.length && (
          <div className="empty-state">
            <UtensilsCrossed size={28} />
            <h3>
              {search
                ? "No matches on this menu"
                : "A fresh start for this category"}
            </h3>
            <p>
              {search
                ? "Try another dish or ingredient."
                : "Add your first dish with the button above."}
            </p>
          </div>
        )}
        <div className="editor-footnote">
          <Info size={14} />
          <span>
            Edits are saved as a draft. Publish when you’re ready to share.
          </span>
        </div>
      </div>
      {editing && (
        <ItemForm
          key={editing.id}
          item={editing}
          categories={menu.categories}
          currency={menu.restaurant.currency}
          onClose={() => setEditing(null)}
          onSubmit={(item) => {
            save({
              ...menu,
              items: editing.isNew
                ? [...menu.items, item]
                : menu.items.map((existing) =>
                    existing.id === item.id ? item : existing,
                  ),
            });
            setEditing(null);
            notify(
              editing.isNew
                ? "A delicious new addition. Saved to your draft."
                : "Item updated in your draft.",
            );
          }}
          onDelete={() => {
            save({
              ...menu,
              items: menu.items.filter((item) => item.id !== editing.id),
            });
            setEditing(null);
            notify("Item removed from your draft.");
          }}
        />
      )}
      {categoryModal && (
        <Modal
          title={
            renaming
              ? "A new name, same good taste."
              : "Make room for more good things."
          }
          subtitle={
            renaming
              ? "Update this category in your draft menu."
              : "Group your dishes so guests can find their favourites."
          }
          onClose={() => setCategoryModal(false)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const name = categoryName.trim();
              if (!name) return;
              const id = renaming || uid();
              save({
                ...menu,
                categories: renaming
                  ? menu.categories.map((cat) =>
                      cat.id === id ? { ...cat, name } : cat,
                    )
                  : [...menu.categories, { id, name }],
              });
              setCategory(id);
              setCategoryModal(false);
            }}
          >
            <label className="field">
              Category name
              <input
                required
                maxLength={60}
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                autoFocus
                placeholder="e.g. Fresh from the oven"
              />
            </label>
            <div className="modal-actions">
              {renaming &&
                !menu.items.some((item) => item.category === renaming) &&
                menu.categories.length > 1 && (
                  <button
                    type="button"
                    className="text-button danger"
                    onClick={() => {
                      save({
                        ...menu,
                        categories: menu.categories.filter(
                          (cat) => cat.id !== renaming,
                        ),
                      });
                      setCategory(
                        menu.categories.find((cat) => cat.id !== renaming)!.id,
                      );
                      setCategoryModal(false);
                    }}
                  >
                    Remove category
                  </button>
                )}
              <div className="spacer" />
              <button
                className="button secondary"
                type="button"
                onClick={() => setCategoryModal(false)}
              >
                Cancel
              </button>
              <button className="button primary" type="submit">
                {renaming ? "Save category" : "Add category"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function QrStudio({ menu, save, notify }: EditorProps) {
  const [design, setDesign] = useState(menu.qr);
  const [svg, setSvg] = useState("");
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    let active = true;
    makePrintSvg(menu, design)
      .then((value) => {
        if (active) setSvg(value);
      })
      .catch(() => notify("Could not generate this QR. Check the menu link."));
    return () => {
      active = false;
    };
  }, [menu, design]);
  const set = <K extends keyof QrDesign>(key: K, value: QrDesign[K]) =>
    setDesign((previous) => ({ ...previous, [key]: value }));
  const encodedUrl = menuUrl({ ...menu, qr: design });
  async function exportQr(format: "svg" | "png") {
    setExporting(true);
    try {
      const content = await makePrintSvg(menu, design);
      if (format === "svg")
        download(content, `folio-${menu.id}-print.svg`, "image/svg+xml");
      else {
        const blobUrl = URL.createObjectURL(
          new Blob([content], { type: "image/svg+xml" }),
        );
        try {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = reject;
            img.src = blobUrl;
          });
          const canvas = document.createElement("canvas");
          canvas.width = 1600;
          canvas.height = 2240;
          canvas.getContext("2d")!.drawImage(img, 0, 0, 1600, 2240);
          const data = canvas.toDataURL("image/png");
          const a = document.createElement("a");
          a.href = data;
          a.download = `folio-${menu.id}-print.png`;
          a.click();
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
      }
      notify("Your print-ready design is downloaded.");
    } catch {
      notify("Could not export the QR. Please try again.");
    } finally {
      setExporting(false);
    }
  }
  async function printQr() {
    const popup = window.open("", "_blank", "width=600,height=800");
    if (!popup) return notify("Allow pop-ups to open the print preview.");
    try {
      const svg = await makePrintSvg(menu, design);
      const url = URL.createObjectURL(
        new Blob([svg], { type: "image/svg+xml" }),
      );
      popup.document.title = `${menu.restaurant.name} — QR card`;
      const style = popup.document.createElement("style");
      style.textContent =
        "@page {size: A5; margin: 12mm} body{margin:0;display:flex;justify-content:center} img{width:100mm;height:140mm;object-fit:contain}";
      popup.document.head.append(style);
      const img = popup.document.createElement("img");
      img.alt = "Printable menu QR";
      img.onload = () => {
        popup.focus();
        popup.print();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      };
      img.src = url;
      popup.document.body.append(img);
    } catch {
      popup.close();
      notify("Could not open print preview. Please try again.");
    }
  }
  const isLocal = /localhost|127\.0\.0\.1/.test(encodedUrl);
  return (
    <>
      <div className="page-title-row">
        <div>
          <div className="eyebrow">SMALL SQUARE. BIG FIRST IMPRESSION.</div>
          <h1>
            Your QR studio<span className="mint-dot">.</span>
          </h1>
          <p>Give your menu a beautiful place at the table.</p>
        </div>
        <span className="free-pill">
          <Sparkles size={14} />
          All designs are free
        </span>
      </div>
      <div className="qr-workspace">
        <div className="qr-controls">
          <section className="settings-section">
            <div className="step-title">
              <span>01</span>
              <div>
                <h2>Make it your style</h2>
                <p>A little personality goes a long way.</p>
              </div>
            </div>
            <div className="template-options">
              {[
                { id: "classic", name: "The classic" },
                { id: "arch", name: "The arch" },
                { id: "editorial", name: "The editorial" },
              ].map((template) => (
                <button
                  key={template.id}
                  className={cx(
                    "template-option",
                    design.template === template.id && "selected",
                  )}
                  onClick={() =>
                    set("template", template.id as QrDesign["template"])
                  }
                >
                  <span
                    className={cx("template-mini", `template-${template.id}`)}
                  >
                    <span>MENU</span>
                    <QrCode size={28} />
                    <i />
                  </span>
                  <strong>{template.name}</strong>
                  {design.template === template.id && (
                    <span className="template-check">
                      <Check size={10} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>
          <section className="settings-section">
            <div className="step-title">
              <span>02</span>
              <div>
                <h2>Add your flavour</h2>
                <p>Words and colours that feel like you.</p>
              </div>
            </div>
            <label className="field">
              Headline
              <input
                maxLength={60}
                value={design.heading}
                onChange={(event) => set("heading", event.target.value)}
              />
            </label>
            <label className="field">
              A little invitation
              <input
                maxLength={100}
                value={design.subtitle}
                onChange={(event) => set("subtitle", event.target.value)}
              />
            </label>
            <div className="field">
              Print colour
              <div className="color-options">
                {["#243e37", "#243c55", "#994e3d", "#3f3458", "#252525"].map(
                  (color) => (
                    <button
                      key={color}
                      aria-label={`Use ${color} print color`}
                      aria-pressed={design.color === color}
                      className={cx(
                        "color-swatch",
                        design.color === color && "selected",
                      )}
                      style={{ background: color }}
                      onClick={() => set("color", color)}
                    >
                      {design.color === color && <Check size={15} />}
                    </button>
                  ),
                )}
              </div>
            </div>
          </section>
          <section className="qr-link-box">
            <Link size={16} />
            <div>
              <strong>A forever link for your menu</strong>
              <span>{encodedUrl}</span>
              <p>Menu updates change what guests see, never the QR.</p>
            </div>
          </section>
          <button
            className="button secondary full-width"
            disabled={JSON.stringify(menu.qr) === JSON.stringify(design)}
            onClick={async () => {
              if (await save({ ...menu, qr: design }))
                notify("QR design saved.");
            }}
          >
            <Check size={16} />
            Save this design
          </button>
        </div>
        <div className="qr-preview-panel">
          <div className="preview-topline">
            <span>YOUR TABLE’S NEW PLUS-ONE</span>
            <span>100 × 140 mm</span>
          </div>
          <div className="print-card-stage">
            {svg ? (
              <img
                className="print-card"
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                alt="Your printable menu QR card"
              />
            ) : (
              <LoaderCircle className="spin" />
            )}
          </div>
          <div className="qr-export">
            <button
              className="button primary"
              disabled={exporting}
              onClick={() => exportQr("png")}
            >
              {exporting ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Download size={16} />
              )}
              Download PNG
            </button>
            <button
              className="button secondary"
              disabled={exporting}
              onClick={() => exportQr("svg")}
            >
              SVG
            </button>
            <button
              className="button secondary icon-only"
              aria-label="Print QR card"
              onClick={printQr}
            >
              <Printer size={17} />
            </button>
          </div>
          <p className="print-note">
            <ShieldCheck size={14} />
            High-resolution. Print-ready. Yours to keep.
          </p>
        </div>
      </div>
      {isLocal && (
        <div className="local-note">
          <Info size={17} />
          <div>
            <strong>Before printing for your tables</strong>
            <p>
              This QR points to a local development address. Deploy with a
              stable HTTPS PUBLIC_URL before printing for guests.
            </p>
          </div>
        </div>
      )}
    </>
  );
}

function VenueSettings({ menu, save, notify }: EditorProps) {
  const [form, setForm] = useState(menu.restaurant);
  const baseUrl = menu.qr.baseUrl;
  const [error, setError] = useState("");
  const set = <K extends keyof Restaurant>(key: K, value: Restaurant[K]) =>
    setForm((previous) => ({ ...previous, [key]: value }));
  return (
    <>
      <div className="page-title-row">
        <div>
          <div className="eyebrow">THE PLACE BEHIND THE PLATE</div>
          <h1>
            Make yourself at home<span className="mint-dot">.</span>
          </h1>
          <p>A few details to help guests get to know your place.</p>
        </div>
      </div>
      <form
        className="venue-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          if (baseUrl) {
            try {
              const parsed = new URL(baseUrl);
              if (
                !["http:", "https:"].includes(parsed.protocol) ||
                parsed.pathname !== "/" ||
                parsed.username ||
                parsed.password ||
                parsed.search ||
                parsed.hash
              )
                throw new Error();
            } catch {
              setError(
                "Enter a complete base address like https://your-domain.com, without a path.",
              );
              return;
            }
          }
          const ok = await save({
            ...menu,
            restaurant: form,
            qr: { ...menu.qr, baseUrl: baseUrl.replace(/\/$/, "") },
          });
          if (ok) notify("Venue details saved to your draft.");
        }}
      >
        <section className="settings-section">
          <div className="step-title">
            <span>
              <Store size={18} />
            </span>
            <div>
              <h2>Your place, at a glance</h2>
              <p>These details appear at the top of your guest menu.</p>
            </div>
          </div>
          <label className="field">
            Restaurant or café name
            <input
              required
              value={form.name}
              maxLength={80}
              onChange={(event) => set("name", event.target.value)}
            />
          </label>
          <label className="field">
            Your tagline
            <input
              maxLength={160}
              value={form.tagline}
              onChange={(event) => set("tagline", event.target.value)}
            />
          </label>
          <label className="field">
            A little about your place
            <textarea
              rows={3}
              maxLength={500}
              value={form.description}
              onChange={(event) => set("description", event.target.value)}
            />
          </label>
          <div className="form-row">
            <label className="field">
              Address
              <input
                maxLength={200}
                value={form.address}
                onChange={(event) => set("address", event.target.value)}
              />
            </label>
            <label className="field">
              Opening hours
              <input
                maxLength={160}
                value={form.hours}
                onChange={(event) => set("hours", event.target.value)}
              />
            </label>
          </div>
          <div className="form-row">
            <label className="field">
              Menu currency
              <span className="select-wrap">
                <select
                  value={form.currency}
                  onChange={(event) =>
                    set("currency", event.target.value as Currency)
                  }
                >
                  <option value="NPR">Nepalese rupee (NPR)</option>
                  <option value="INR">Indian rupee (INR)</option>
                  <option value="USD">US dollar (USD)</option>
                  <option value="EUR">Euro (EUR)</option>
                  <option value="GBP">British pound (GBP)</option>
                </select>
                <ChevronDown size={15} />
              </span>
            </label>
            <label className="field">
              Menu accent colour
              <div className="color-input">
                <input
                  type="color"
                  value={form.accent}
                  onChange={(event) => set("accent", event.target.value)}
                />
                <span>{form.accent}</span>
              </div>
            </label>
          </div>
        </section>
        <section className="settings-section">
          <div className="step-title">
            <span>
              <Wifi size={18} />
            </span>
            <div>
              <h2>A warm welcome, connected</h2>
              <p>Optionally share guest Wi-Fi on your menu.</p>
            </div>
          </div>
          <div className="form-row">
            <label className="field">
              Network name
              <input
                maxLength={100}
                value={form.wifi}
                onChange={(event) => set("wifi", event.target.value)}
              />
            </label>
            <label className="field">
              Guest Wi-Fi password
              <input
                maxLength={100}
                value={form.wifiPassword}
                onChange={(event) => set("wifiPassword", event.target.value)}
                placeholder="Optional"
              />
            </label>
          </div>
        </section>
        <section className="settings-section">
          <div className="step-title">
            <span>
              <Link size={18} />
            </span>
            <div>
              <h2>Your permanent menu link</h2>
              <p>Your permanent address is managed by the application.</p>
            </div>
          </div>
          <label className="field">
            Public base address
            <input
              value={baseUrl}
              maxLength={250}
              readOnly
              placeholder={window.location.origin}
            />
            <small>
              This address is fixed so your printed QR keeps working.
            </small>
          </label>
          <div className="readonly-link">
            <Link size={14} />
            {`${baseUrl || window.location.origin}/m/${menu.id}`}
          </div>
        </section>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="settings-actions">
          <span>Save, then publish to update your guest menu.</span>
          <button className="button primary" type="submit">
            <Check size={16} />
            Save venue details
          </button>
        </div>
      </form>
    </>
  );
}

function OwnerApp() {
  const { venue, refresh, markDirty } = useOwner();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [published, setPublished] = useState("");
  const [page, setPage] = useState("menu");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [toast, setToast] = useState("");
  const [preview, setPreview] = useState(false);
  const [help, setHelp] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const saveVersion = useRef(0);
  const serverRevision = useRef(0);
  const conflictRef = useRef(false);
  const persisted = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    request<MenuState>(
      `/api/venues/${venue.id}/menu`,
      "GET",
      undefined,
      controller.signal,
    )
      .then((data) => {
        setMenu(data.draft);
        setPublished(JSON.stringify(data.published));
        serverRevision.current = data.revision;
        persisted.current = JSON.stringify(data.draft);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [venue.id]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    markDirty(Boolean(menu && JSON.stringify(menu) !== persisted.current));
  }, [menu, saving, saveError, markDirty]);
  useEffect(() => {
    const preventLoss = (event: BeforeUnloadEvent) => {
      if (menu && JSON.stringify(menu) !== persisted.current) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [menu]);
  async function save(next: Menu) {
    if (conflictRef.current) return false;
    const version = ++saveVersion.current;
    setMenu(next);
    setSaving(true);
    setSaveError(false);
    const operation = queue.current
      .catch(() => {})
      .then(async () => {
        if (conflictRef.current)
          throw new Error("Reload the latest version before saving.");
        const data = await request<MenuState>(
          `/api/venues/${venue.id}/menu`,
          "PUT",
          { menu: next, revision: serverRevision.current },
        );
        serverRevision.current = data.revision;
        persisted.current = JSON.stringify(data.draft);
        return data;
      });
    queue.current = operation;
    try {
      await operation;
      void refresh();
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        conflictRef.current = true;
        setConflict(true);
      }
      setSaveError(true);
      setToast(`Could not save: ${errorMessage(error)}`);
      return false;
    } finally {
      if (version === saveVersion.current) setSaving(false);
    }
  }
  async function publish() {
    if (!menu || conflictRef.current) return;
    setPublishing(true);
    try {
      await queue.current;
      if (persisted.current !== JSON.stringify(menu))
        throw new Error("Save your draft before publishing.");
      const data = await request<MenuState>(
        `/api/venues/${venue.id}/publish`,
        "POST",
        { revision: serverRevision.current },
      );
      serverRevision.current = data.revision;
      setPublished(JSON.stringify(data.published));
      setToast(
        "Freshly published. Your existing QR now shows the updated menu.",
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        conflictRef.current = true;
        setConflict(true);
      }
      setToast(`Could not publish: ${errorMessage(error)}`);
    } finally {
      setPublishing(false);
    }
  }
  if (!menu)
    return (
      <div className="loading-page">
        <Brand />
        {error ? (
          <>
            <h2>We couldn’t load your menu.</h2>
            <p>{error}</p>
            <button
              className="button primary"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" />
            <p>Setting the table…</p>
          </>
        )}
      </div>
    );
  const changed = JSON.stringify(menu) !== published;
  const navigate = (id: string) => {
    setPage(id);
    setMobileNav(false);
    window.scrollTo(0, 0);
  };
  return (
    <div className="app-shell">
      <aside className={cx("sidebar", mobileNav && "mobile-open")}>
        <div className="sidebar-logo">
          <Brand />
          <button
            className="icon-button mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileNav(false)}
          >
            <X size={20} />
          </button>
        </div>
        <VenuePicker />
        <div className="nav-label">YOUR WORKSPACE</div>
        <nav>
          {[
            { id: "menu", name: "Menu manager", icon: Utensils },
            { id: "qr", name: "QR studio", icon: QrCode },
            { id: "settings", name: "Venue settings", icon: Settings2 },
          ].map((item) => (
            <button
              key={item.id}
              className={cx("nav-item", page === item.id && "active")}
              onClick={() => navigate(item.id)}
            >
              <item.icon size={19} />
              {item.name}
              {page === item.id && <span className="nav-indicator" />}
              {item.id === "qr" && (
                <span className="new-badge">MAKE IT YOURS</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="forever-card">
            <span className="forever-icon">
              <Sparkles size={19} />
            </span>
            <strong>
              Good things.
              <br />
              No price tag.
            </strong>
            <p>
              Your menu and QR designs.
              <br />
              Free, just like they should be.
            </p>
            <span className="forever-label">
              <CheckCircle2 size={13} />
              Your free workspace
            </span>
          </div>
          <button className="help-link" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />A little help?
            <ArrowUpRight size={15} />
          </button>
          <AccountControls />
        </div>
      </aside>
      {mobileNav && (
        <button
          className="nav-backdrop"
          onClick={() => setMobileNav(false)}
          aria-label="Close navigation"
        />
      )}
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-nav-toggle"
              aria-label="Open navigation"
              onClick={() => setMobileNav(true)}
            >
              <MenuIcon size={21} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>
              {page === "menu"
                ? "Menu manager"
                : page === "qr"
                  ? "QR studio"
                  : "Venue settings"}
            </strong>
          </div>
          <div className="topbar-actions">
            <span className={cx("save-status", saveError && "error")}>
              {saving ? (
                <LoaderCircle size={14} className="spin" />
              ) : saveError ? (
                <Info size={14} />
              ) : (
                <CheckCheck size={15} />
              )}
              <span>
                {saving
                  ? "Saving draft…"
                  : saveError
                    ? "Draft not saved"
                    : "Draft saved"}
              </span>
            </span>
            <button
              className="button secondary"
              onClick={() => setPreview(true)}
            >
              <Eye size={16} />
              <span>Preview menu</span>
            </button>
            <button
              className="button primary"
              disabled={
                saving || publishing || saveError || conflict || !changed
              }
              onClick={publish}
            >
              {publishing ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <span className="publish-dot" />
              )}
              {publishing
                ? "Publishing…"
                : changed
                  ? "Publish changes"
                  : "Menu published"}
            </button>
          </div>
        </header>
        <div className="workspace-body">
          <main className={cx("main-content", page !== "menu" && "main-full")}>
            {(saveError || conflict) && (
              <div className="save-error-banner" role="alert">
                <Info size={18} />
                <div>
                  <strong>
                    {conflict
                      ? "A newer version exists in another tab."
                      : "Your latest changes have not been saved."}
                  </strong>
                  <p>
                    {conflict
                      ? "Download your draft to keep a copy, then reload the latest menu."
                      : "Check your connection and retry before leaving this page."}
                  </p>
                </div>
                <button
                  className="button secondary"
                  onClick={() =>
                    download(
                      JSON.stringify(menu, null, 2),
                      "folio-unsaved-draft.json",
                      "application/json",
                    )
                  }
                >
                  Keep a copy
                </button>
                {conflict ? (
                  <button
                    className="button primary"
                    onClick={() => window.location.reload()}
                  >
                    Reload latest
                  </button>
                ) : (
                  <button
                    className="button primary"
                    onClick={() => void save(menu)}
                  >
                    Retry save
                  </button>
                )}
              </div>
            )}
            <div className="workspace-caption">
              <span>
                <span className={cx("status-dot", changed && "draft-dot")} />
                {changed ? "UNPUBLISHED CHANGES" : "YOUR MENU IS LIVE"}
              </span>
              <a href={`/m/${menu.id}`} target="_blank" rel="noreferrer">
                Open guest menu
                <ExternalLink size={12} />
              </a>
            </div>
            {page === "menu" ? (
              <MenuEditor menu={menu} save={save} notify={setToast} />
            ) : page === "qr" ? (
              <QrStudio menu={menu} save={save} notify={setToast} />
            ) : (
              <VenueSettings menu={menu} save={save} notify={setToast} />
            )}
            <footer className="workspace-footer">
              <Brand small />
              <span>A fresh menu. A forever QR.</span>
              <span>Made for your kind of place.</span>
            </footer>
          </main>
          {page === "menu" && (
            <aside className="live-preview">
              <div className="live-preview-heading">
                <span>
                  <Smartphone size={16} />
                  The guest experience
                </span>
                <button
                  className="icon-button"
                  onClick={() => setPreview(true)}
                  aria-label="Expand menu preview"
                >
                  <ArrowUpRight size={17} />
                </button>
              </div>
              <p>A little peek at what’s on the table.</p>
              <div className="phone-frame">
                <div className="phone-menu-scroll">
                  <GuestMenu menu={menu} compact preview />
                </div>
              </div>
              <div className="preview-caption">
                <span className="status-dot" />
                Live draft preview<span>Updates as you edit</span>
              </div>
              <div className="preview-tip">
                <span className="tip-icon">
                  <Leaf size={17} />
                </span>
                <div>
                  <strong>Less paper. More possibility.</strong>
                  <p>
                    One QR. Endless seasonal specials.
                    <br />
                    That’s a little better for everyone.
                  </p>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          <span>{toast}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {preview && (
        <Modal
          title="A seat at your table."
          subtitle="Your draft menu, exactly how guests will see it."
          onClose={() => setPreview(false)}
          wide
        >
          <div className="expanded-preview">
            <GuestMenu menu={menu} preview />
          </div>
          <div className="preview-modal-footer">
            <Info size={14} />
            This shows your draft. Publish to update the live menu.
          </div>
        </Modal>
      )}
      {help && (
        <Modal
          title="A fresh menu in three little steps."
          onClose={() => setHelp(false)}
        >
          <div className="help-steps">
            <div>
              <Utensils />
              <section>
                <h3>Make it delicious</h3>
                <p>
                  Add your dishes, prices, photos, and categories in Menu
                  manager. Availability switches hide sold-out dishes from
                  guests when published.
                </p>
              </section>
            </div>
            <div>
              <Eye />
              <section>
                <h3>Take a peek, then publish</h3>
                <p>
                  Preview your draft, then select Publish changes. Guests always
                  see your last published menu at the same link.
                </p>
              </section>
            </div>
            <div>
              <QrCode />
              <section>
                <h3>Put it on the table</h3>
                <p>
                  Choose a design in QR studio and download a PNG or vector SVG
                  for printing. Your menu link stays the same when you publish
                  new dishes and prices.
                </p>
              </section>
            </div>
          </div>
          <div className="prototype-note">
            <Info size={17} />
            <p>
              Your workspace is private to your Google account. Guests can only
              see your published menu. Updates keep the same QR link.
            </p>
          </div>
          <button
            className="button primary full-width"
            onClick={() => setHelp(false)}
          >
            Let’s make something good
          </button>
        </Modal>
      )}
    </div>
  );
}

function OwnerWorkspace() {
  const { venue } = useOwner();
  return <OwnerApp key={venue.id} />;
}

export default function App() {
  return window.location.pathname.startsWith("/m/") ? (
    <PublicPage />
  ) : (
    <OwnerGate>
      <OwnerWorkspace />
    </OwnerGate>
  );
}
