import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  ImagePlus,
  LayoutGrid,
  List,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import type { Category, Menu, MenuItem } from "../../shared/menu.js";
import { itemPriceSchema, menuItemSchema } from "../../shared/menu.js";
import { ApiError, uploadImage, errorMessage } from "../api.js";
import { compressMenuPhoto } from "../image-compression.js";
import { getItemOffer, normalizeSearch, plural } from "../menu-utils.js";
import { Dialog, Field } from "../ui/common.js";
import { useOwner } from "../auth.js";
import { youtubeIdFromLink } from "../../shared/youtube.js";
import { YouTubeVideo } from "../ui/YouTubeVideo.js";
import { ItemPrice, OfferBadge } from "../ui/ItemPricing.js";
import type { EditorProps, SaveResult } from "./types.js";

type ItemDraft = Omit<MenuItem, "price" | "offerPrice"> & {
  price: number | string;
  offer: boolean;
  offerPrice: number | string;
};
function ItemDialog({
  item,
  menu,
  isNew,
  onSave,
  onSaveCategories,
  onDelete,
  onClose,
  onGoPlan,
}: {
  item: MenuItem;
  menu: Menu;
  isNew: boolean;
  onSave: (item: MenuItem) => Promise<SaveResult>;
  onSaveCategories: (categories: Category[]) => Promise<SaveResult>;
  onDelete: () => Promise<SaveResult>;
  onClose: () => void;
  onGoPlan: () => void;
}) {
  const { session } = useOwner();
  const pro = session.user.plan === "pro";
  const savedVideoLink = item.youtubeVideoId
    ? `https://www.youtube.com/watch?v=${item.youtubeVideoId}`
    : "";
  const [videoLink, setVideoLink] = useState(savedVideoLink);
  const videoId = youtubeIdFromLink(videoLink);
  const [form, setForm] = useState<ItemDraft>({
    ...item,
    price: isNew ? "" : item.price,
    offer: item.offer ?? false,
    offerPrice: item.offerPrice ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [imageLimitHit, setImageLimitHit] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState(false);
  const [managingCategories, setManagingCategories] = useState(false);
  const categoryId = useId();
  const uploadRef = useRef<HTMLInputElement>(null);
  const uploadId = useId();
  const offerId = useId();
  const original = JSON.stringify({
    ...item,
    price: isNew ? "" : item.price,
    offer: item.offer ?? false,
    offerPrice: item.offerPrice ?? "",
  });
  const close = () => {
    if (busy || uploading) return;
    if (
      (JSON.stringify(form) === original && videoLink === savedVideoLink) ||
      window.confirm("Discard unsaved item changes?")
    )
      onClose();
  };
  const set = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  async function photo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 20000000
    ) {
      setError("Choose a JPG, PNG, or WebP photo under 20 MB.");
      return;
    }
    setUploading(true);
    setError("");
    setImageLimitHit(false);
    try {
      const image = await compressMenuPhoto(file);
      const result = await uploadImage(menu.id, image);
      set("image", result.url);
      setImageLimitHit(result.limitReached);
    } catch (error) {
      if (error instanceof ApiError && error.code === "IMAGE_LIMIT") {
        setImageLimitHit(true);
      } else {
        setError(errorMessage(error));
      }
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }
  return (
    <Dialog
      title={isNew ? "Add Menu Item" : "Edit Menu Item"}
      description="Changes are saved to your draft until you publish."
      onClose={close}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          if (pro && videoLink.trim() && !videoId) {
            setError(
              "Enter a YouTube video link, such as a watch, Shorts, or youtu.be link.",
            );
            return;
          }
          const price = Number(form.price);
          if (
            !form.name.trim() ||
            form.price === "" ||
            !Number.isFinite(price) ||
            price < 0 ||
            price > 10000000 ||
            Math.abs(price * 100 - Math.round(price * 100)) > 0.000001
          ) {
            setError(
              "Enter an item name and a valid price with up to two decimal places.",
            );
            return;
          }
          const candidateOffer =
            form.offerPrice === "" ? undefined : Number(form.offerPrice);
          const parsed = menuItemSchema.safeParse({
            ...form,
            youtubeVideoId: pro ? videoId : item.youtubeVideoId,
            name: form.name.trim(),
            price,
            offerPrice:
              !form.offer && !itemPriceSchema.safeParse(candidateOffer).success
                ? undefined
                : candidateOffer,
          });
          if (!parsed.success) {
            setError(
              parsed.error.issues[0]?.message ?? "Check the item details.",
            );
            return;
          }
          setBusy(true);
          const result = await onSave(parsed.data);
          if (!result.ok) setError(result.message);
          setBusy(false);
        }}
      >
        <fieldset disabled={busy || uploading} className="ui-form-fields">
          <legend className="sr-only">Menu Item Details</legend>
          <div className="ws-photo-field">
            <button
              type="button"
              className="ws-photo-upload-area"
              aria-label={
                form.image ? "Change Item Photo" : "Upload Item Photo"
              }
              onClick={() => uploadRef.current?.click()}
            >
              {form.image ? (
                <img src={form.image} alt="" width={84} height={76} />
              ) : (
                <span className="ws-photo-placeholder">
                  <ImagePlus size={25} aria-hidden="true" />
                </span>
              )}
              <span className="ws-photo-copy">
                <strong>
                  Item Photo <span>(Optional)</span>
                </strong>
                <span className="ws-photo-action">
                  {form.image
                    ? "Click image to preview · click card to change"
                    : "Click anywhere to upload"}
                </span>
                <small>JPG, PNG, or WebP · under 20 MB</small>
              </span>
            </button>
            {form.image && (
              <button
                type="button"
                className="ws-photo-preview-button"
                aria-label="View Item Photo"
                aria-haspopup="dialog"
                title="View photo"
                onClick={() => setPhotoPreviewOpen(true)}
              >
                <span className="ws-photo-preview-icon">
                  <Eye size={17} aria-hidden="true" />
                </span>
              </button>
            )}
            {form.image && (
              <button
                className="icon-button"
                type="button"
                aria-label="Remove Photo"
                onClick={() => set("image", "")}
              >
                <X size={18} />
              </button>
            )}
            <input
              ref={uploadRef}
              id={uploadId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Choose Menu Item Photo"
              hidden
              onChange={(event) => void photo(event)}
            />
          </div>
          {imageLimitHit && (
            <div className="ws-image-limit-notice" role="status">
              <div>
                <strong>Photo Limit Reached</strong>
                <p>
                  Your account has reached its menu photo limit. View your plan
                  for usage and limits.
                </p>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={onGoPlan}
              >
                View Your Plan
              </button>
            </div>
          )}
          {pro && (
            <>
              <Field
                label="YouTube Video (Optional)"
                hint="Choose a video that allows embedding."
              >
                <input
                  type="url"
                  inputMode="url"
                  maxLength={2048}
                  placeholder="https://www.youtube.com/watch?v=…"
                  value={videoLink}
                  onChange={(event) => setVideoLink(event.target.value)}
                />
              </Field>
              {videoId && (
                <YouTubeVideo
                  key={videoId}
                  id={videoId}
                  title={form.name || "this menu item"}
                />
              )}
            </>
          )}
          <Field label="Item Name">
            <input
              autoFocus
              required
              maxLength={100}
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="Enter Item Name"
            />
          </Field>
          <Field
            label="Description"
            hint="Ingredients or details customers should know."
          >
            <textarea
              rows={3}
              maxLength={500}
              value={form.description}
              onChange={(event) => set("description", event.target.value)}
              placeholder="Ingredients or additional details"
            />
          </Field>
          <div className="form-row">
            <Field label={`Price (${menu.restaurant.currency})`}>
              <input
                type="number"
                required
                min={0}
                max={10000000}
                step="0.01"
                inputMode="decimal"
                value={form.price}
                onChange={(event) => set("price", event.target.value)}
                placeholder="0.00"
              />
            </Field>
            <div className="field">
              <label htmlFor={categoryId}>Category</label>
              <div className="ws-item-category-picker">
                <select
                  id={categoryId}
                  value={form.category}
                  onChange={(event) => set("category", event.target.value)}
                >
                  {menu.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Add or Manage Categories"
                  title="Add or Manage Categories"
                  aria-haspopup="dialog"
                  onClick={() => setManagingCategories(true)}
                >
                  <Plus size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          <section
            className={`ws-item-offer${form.offer ? " is-enabled" : ""}`}
          >
            <div className="ws-offer-heading">
              <span>
                <strong>Offer</strong>
                <small>Show a discounted price for this item.</small>
              </span>
              <button
                type="button"
                role="switch"
                aria-label="Offer"
                aria-checked={form.offer}
                aria-controls={form.offer ? offerId : undefined}
                onClick={() => set("offer", !form.offer)}
              >
                <span
                  className={`ui-switch${form.offer ? " is-on" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </div>
            {form.offer && (
              <Field
                label={`Offer Price (${menu.restaurant.currency})`}
                hint="Lower than the regular price. Publish to show the offer to customers."
              >
                <input
                  id={offerId}
                  type="number"
                  min={0}
                  max={
                    Number(form.price) > 0
                      ? Number((Number(form.price) - 0.01).toFixed(2))
                      : undefined
                  }
                  step="0.01"
                  inputMode="decimal"
                  required
                  value={form.offerPrice}
                  onChange={(event) => set("offerPrice", event.target.value)}
                  placeholder="0.00"
                />
              </Field>
            )}
          </section>
          <Field label="Label (Optional)">
            <select
              value={form.label}
              onChange={(event) =>
                set("label", event.target.value as MenuItem["label"])
              }
            >
              <option value="">None</option>
              {["Popular", "Vegetarian", "Vegan", "New"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
          <label className="ws-check-field">
            <input
              type="checkbox"
              checked={form.available}
              onChange={(event) => set("available", event.target.checked)}
            />
            <span>
              <strong>Available</strong>
              <small>
                Sold-out items are hidden from customers after publishing.
              </small>
            </span>
          </label>
        </fieldset>
        {uploading && (
          <p className="ws-inline-progress" role="status">
            <LoaderCircle size={16} className="spin" />
            Uploading photo…
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {deleting && (
          <div className="ws-delete-confirm">
            <strong>Delete This Item?</strong>
            <p>It will be removed from the guest menu after you publish.</p>
            <div>
              <button
                className="button danger-button"
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const result = await onDelete();
                  if (!result.ok) setError(result.message);
                  setBusy(false);
                }}
              >
                Delete Item
              </button>
              <button
                className="button secondary"
                type="button"
                onClick={() => setDeleting(false)}
              >
                Keep Item
              </button>
            </div>
          </div>
        )}
        <footer className="ui-form-actions">
          {!isNew && (
            <button
              type="button"
              className="icon-button ws-delete"
              aria-label="Delete Item"
              disabled={busy || uploading}
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={19} />
            </button>
          )}
          <span className="spacer" />
          <button
            type="button"
            className="button secondary"
            disabled={busy || uploading}
            onClick={close}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy || uploading}>
            {busy || uploading ? (
              <LoaderCircle size={17} className="spin" />
            ) : null}
            {busy
              ? "Saving…"
              : uploading
                ? "Uploading…"
                : isNew
                  ? "Add Item"
                  : "Save Item"}
          </button>
        </footer>
      </form>
      {managingCategories && (
        <CategoriesDialog
          menu={menu}
          onClose={() => setManagingCategories(false)}
          onSave={async (categories, addedId) => {
            const result = await onSaveCategories(categories);
            if (result.ok) {
              if (addedId) set("category", addedId);
              else if (!categories.some(({ id }) => id === form.category))
                set("category", categories[0]!.id);
              setManagingCategories(false);
            }
            return result;
          }}
        />
      )}
      {photoPreviewOpen && form.image && (
        <Dialog
          title="Item Photo"
          description={form.name || "Preview this menu item photo."}
          onClose={() => setPhotoPreviewOpen(false)}
        >
          <div className="ws-item-photo-preview">
            <img src={form.image} alt={`${form.name || "Menu item"} photo`} />
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
function CategoriesDialog({
  menu,
  onSave,
  onClose,
}: {
  menu: Menu;
  onSave: (categories: Category[], addedId?: string) => Promise<SaveResult>;
  onClose: () => void;
}) {
  const [initialCategories] = useState(menu.categories);
  const [categories, setCategories] = useState(initialCategories);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty =
    JSON.stringify(categories) !== JSON.stringify(initialCategories) ||
    Boolean(name.trim());
  const close = () => {
    if (
      !busy &&
      (!dirty || window.confirm("Discard unsaved category changes?"))
    )
      onClose();
  };
  function add() {
    const value = name.trim();
    if (!value) return;
    if (categories.length >= 30)
      return setError("A menu supports up to 30 categories.");
    if (
      categories.some(
        (category) => normalizeSearch(category.name) === normalizeSearch(value),
      )
    )
      return setError("A category with this name already exists.");
    setCategories((current) => [
      ...current,
      { id: crypto.randomUUID(), name: value },
    ]);
    setName("");
    setError("");
  }
  function move(index: number, direction: number) {
    setCategories((current) => {
      const next = [...current];
      [next[index], next[index + direction]] = [
        next[index + direction]!,
        next[index]!,
      ];
      return next;
    });
  }
  return (
    <Dialog
      title="Manage Categories"
      description="The order here is the order customers see."
      onClose={close}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          if (name.trim() && categories.length >= 30)
            return setError("A menu supports up to 30 categories.");
          const next = name.trim()
            ? [...categories, { id: crypto.randomUUID(), name: name.trim() }]
            : categories;
          const names = next.map((category) => normalizeSearch(category.name));
          if (
            names.some((name) => !name) ||
            new Set(names).size !== names.length
          )
            return setError("Give each category a different name.");
          setBusy(true);
          setCategories(next);
          setName("");
          const result = await onSave(
            next.map((category) => ({
              ...category,
              name: category.name.trim(),
            })),
            next
              .filter(
                ({ id }) =>
                  !initialCategories.some((original) => original.id === id),
              )
              .at(-1)?.id,
          );
          if (!result.ok) setError(result.message);
          setBusy(false);
        }}
      >
        <fieldset disabled={busy} className="ui-form-fields">
          <legend className="sr-only">Menu Categories</legend>
          <div className="ws-category-list">
            {categories.map((category, index) => {
              const count = menu.items.filter(
                (item) => item.category === category.id,
              ).length;
              return (
                <div className="ws-category-row" key={category.id}>
                  <div>
                    <input
                      aria-label={`Category ${index + 1} name`}
                      maxLength={60}
                      required
                      value={category.name}
                      onChange={(event) =>
                        setCategories((current) =>
                          current.map((item) =>
                            item.id === category.id
                              ? { ...item, name: event.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                    <small>{plural(count, "item")}</small>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    disabled={index === 0}
                    aria-label={`Move ${category.name} up`}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    disabled={index === categories.length - 1}
                    aria-label={`Move ${category.name} down`}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-button ws-delete"
                    disabled={count > 0 || categories.length === 1}
                    title={
                      count
                        ? "Move or delete items before removing this category."
                        : "Remove Category"
                    }
                    aria-label={`Remove ${category.name}`}
                    onClick={() =>
                      setCategories((current) =>
                        current.filter((item) => item.id !== category.id),
                      )
                    }
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="ws-add-category">
            <input
              aria-label="New Category Name"
              maxLength={60}
              placeholder="New Category Name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add();
                }
              }}
            />
            <button
              type="button"
              className="button secondary"
              disabled={!name.trim() || categories.length >= 30}
              onClick={add}
            >
              <Plus size={17} />
              Add
            </button>
          </div>
          <p className="ws-field-hint">
            A category can be removed once it has no items.
          </p>
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <footer className="ui-form-actions">
          <button
            className="button secondary"
            type="button"
            onClick={close}
            disabled={busy}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy || !dirty}>
            {busy ? "Saving…" : "Save Categories"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
function ItemPhoto({ item }: { item: MenuItem }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.image]);
  return item.image && !failed ? (
    <div className="ws-item-image">
      <img
        src={item.image}
        alt={item.name}
        width={400}
        height={210}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  ) : null;
}
export default function MenuEditor({
  menu,
  save,
  notify,
  onDirtyChange,
  onGoPlan = () => {},
}: EditorProps) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [editing, setEditing] = useState<{
    item: MenuItem;
    isNew: boolean;
  } | null>(null);
  const [managing, setManaging] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  useEffect(() => {
    onDirtyChange(Boolean(editing || managing));
    return () => onDirtyChange(false);
  }, [editing, managing, onDirtyChange]);
  const search = normalizeSearch(query);
  const items = menu.items.filter(
    (item) =>
      (category === "all" || item.category === category) &&
      (!search ||
        normalizeSearch(
          `${item.name} ${item.description} ${item.label} ${getItemOffer(item) ? "offer" : ""}`,
        ).includes(search)),
  );
  const selected = menu.categories.find((item) => item.id === category);
  async function saveCategories(categories: Category[]) {
    const result = await save({ ...menu, categories });
    if (result.ok) {
      if (!categories.some((item) => item.id === category)) setCategory("all");
      notify("Categories saved.");
    }
    return result;
  }
  function addItem() {
    setEditing({
      isNew: true,
      item: {
        id: crypto.randomUUID(),
        category: selected?.id || menu.categories[0]!.id,
        name: "",
        description: "",
        price: 0,
        image: "",
        label: "",
        available: true,
      },
    });
  }
  return (
    <>
      <div className="ws-page-heading">
        <div>
          <h1>Menu</h1>
          <p>Manage the items customers see.</p>
        </div>
        <button className="button primary" onClick={addItem}>
          <Plus size={18} />
          Add Item
        </button>
      </div>
      <div className="ws-menu-toolbar">
        <label className="ws-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search Menu Items"
            placeholder="Search Items"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCategory("all");
            }}
          />
          {query && (
            <button
              className="icon-button"
              aria-label="Clear Search"
              onClick={() => setQuery("")}
            >
              <X size={16} />
            </button>
          )}
        </label>
        <button className="button secondary" onClick={() => setManaging(true)}>
          <Settings2 size={17} />
          <span>Categories</span>
        </button>
        <div className="ws-view-toggle">
          <button
            type="button"
            className={layout === "grid" ? "is-active" : ""}
            aria-label="Grid View"
            aria-pressed={layout === "grid"}
            onClick={() => setLayout("grid")}
          >
            <LayoutGrid size={18} />
          </button>
          <button
            type="button"
            className={layout === "list" ? "is-active" : ""}
            aria-label="List View"
            aria-pressed={layout === "list"}
            onClick={() => setLayout("list")}
          >
            <List size={19} />
          </button>
        </div>
      </div>
      <nav className="ws-category-tabs" aria-label="Menu Categories">
        <button
          type="button"
          className={category === "all" ? "is-active" : ""}
          aria-pressed={category === "all"}
          onClick={() => setCategory("all")}
        >
          All Items<span>{menu.items.length}</span>
        </button>
        {menu.categories.map((item) => (
          <button
            type="button"
            key={item.id}
            className={category === item.id ? "is-active" : ""}
            aria-pressed={category === item.id}
            onClick={() => setCategory(item.id)}
          >
            {item.name}
            <span>
              {menu.items.filter((dish) => dish.category === item.id).length}
            </span>
          </button>
        ))}
      </nav>
      <div className="ws-section-heading">
        <h2>{query ? "Search Results" : selected?.name || "All Items"}</h2>
        <span>
          {plural(items.length, "item")}
          <i /> {menu.items.filter((item) => item.available).length} available
          in draft
        </span>
      </div>
      {items.length ? (
        <div
          className={`ws-items-grid${layout === "list" ? " ws-items-list" : ""}`}
        >
          {items.map((item) => (
            <article
              className={`ws-item-card${!item.available ? " ws-item-card--unavailable" : ""}${getItemOffer(item) ? " ws-item-card--offer" : ""}`}
              key={item.id}
            >
              <ItemPhoto item={item} />
              <div className="ws-item-content">
                <div className="ws-item-title">
                  <h3>{item.name}</h3>
                  <ItemPrice item={item} currency={menu.restaurant.currency} />
                </div>
                {(item.label || getItemOffer(item)) && (
                  <div className="ws-item-badges">
                    <OfferBadge item={item} />
                    {item.label && (
                      <span className="ws-item-label">{item.label}</span>
                    )}
                  </div>
                )}
                <p>{item.description || "No description"}</p>
                <span className="ws-item-category">
                  {
                    menu.categories.find(
                      (category) => category.id === item.category,
                    )?.name
                  }
                </span>
                <div className="ws-item-actions">
                  <button
                    type="button"
                    className="ws-availability"
                    role="switch"
                    aria-checked={item.available}
                    aria-label={`${item.name} available`}
                    disabled={Boolean(toggling)}
                    onClick={async () => {
                      setToggling(item.id);
                      const result = await save({
                        ...menu,
                        items: menu.items.map((dish) =>
                          dish.id === item.id
                            ? { ...dish, available: !dish.available }
                            : dish,
                        ),
                      });
                      if (result.ok)
                        notify(
                          item.available
                            ? "Item marked sold out in draft."
                            : "Item marked available in draft.",
                        );
                      else notify(result.message, "error");
                      setToggling(null);
                    }}
                  >
                    <span
                      className={`ui-switch${item.available ? " is-on" : ""}`}
                    />
                    <span>{item.available ? "Available" : "Sold Out"}</span>
                  </button>
                  <button
                    type="button"
                    className="ws-edit-item"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => setEditing({ item, isNew: false })}
                  >
                    <Pencil size={15} />
                    Edit
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="ws-empty">
          <span>
            <Utensils size={29} strokeWidth={1.5} />
          </span>
          <h2>
            {menu.items.length
              ? "No Matching Items"
              : "Add Your First Menu Item"}
          </h2>
          <p>
            {menu.items.length
              ? "Try another search or choose a different category."
              : "Add a name, price, and category. Photos are optional."}
          </p>
          <button
            className="button primary"
            onClick={
              menu.items.length
                ? () => {
                    setQuery("");
                    setCategory("all");
                  }
                : addItem
            }
          >
            {menu.items.length ? "Show All Items" : "Add Item"}
          </button>
        </div>
      )}
      <p className="ws-editor-note">
        Availability and item changes reach customers after publishing.
      </p>
      {editing && (
        <ItemDialog
          item={editing.item}
          menu={menu}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onGoPlan={onGoPlan}
          onSaveCategories={saveCategories}
          onSave={async (item) => {
            const result = await save({
              ...menu,
              items: editing.isNew
                ? [...menu.items, item]
                : menu.items.map((existing) =>
                    existing.id === item.id ? item : existing,
                  ),
            });
            if (result.ok) {
              setEditing(null);
              notify(
                editing.isNew ? "Item added to draft." : "Item saved to draft.",
              );
            }
            return result;
          }}
          onDelete={async () => {
            const result = await save({
              ...menu,
              items: menu.items.filter((item) => item.id !== editing.item.id),
            });
            if (result.ok) {
              setEditing(null);
              notify("Item removed from draft.");
            }
            return result;
          }}
        />
      )}
      {managing && (
        <CategoriesDialog
          menu={menu}
          onClose={() => setManaging(false)}
          onSave={async (categories) => {
            const result = await saveCategories(categories);
            if (result.ok) setManaging(false);
            return result;
          }}
        />
      )}
    </>
  );
}
