import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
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
import { uploadImage, errorMessage } from "../api.js";
import { formatPrice, normalizeSearch, plural } from "../menu-utils.js";
import { Dialog, Field } from "../ui/common.js";
import type { EditorProps, SaveResult } from "./types.js";

type ItemDraft = Omit<MenuItem, "price"> & { price: number | string };
function ItemDialog({
  item,
  menu,
  isNew,
  onSave,
  onDelete,
  onClose,
}: {
  item: MenuItem;
  menu: Menu;
  isNew: boolean;
  onSave: (item: MenuItem) => Promise<SaveResult>;
  onDelete: () => Promise<SaveResult>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<ItemDraft>({
    ...item,
    price: isNew ? "" : item.price,
  });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const original = JSON.stringify({ ...item, price: isNew ? "" : item.price });
  const close = () => {
    if (busy || uploading) return;
    if (
      JSON.stringify(form) === original ||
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
      file.size > 2000000
    ) {
      setError("Choose a JPG, PNG, or WebP photo under 2 MB.");
      return;
    }
    setUploading(true);
    setError("");
    try {
      set("image", await uploadImage(menu.id, file));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }
  return (
    <Dialog
      title={isNew ? "Add menu item" : "Edit menu item"}
      description="Changes are saved to your draft until you publish."
      onClose={close}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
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
          setBusy(true);
          const result = await onSave({
            ...form,
            name: form.name.trim(),
            price,
          });
          if (!result.ok) setError(result.message);
          setBusy(false);
        }}
      >
        <fieldset disabled={busy || uploading} className="ui-form-fields">
          <legend className="sr-only">Menu item details</legend>
          <div className="ws-photo-field">
            {form.image ? (
              <img
                src={form.image}
                alt="Menu item photo"
                width={84}
                height={76}
              />
            ) : (
              <span>
                <ImagePlus size={25} aria-hidden="true" />
              </span>
            )}
            <div>
              <strong>
                Item photo <span>(optional)</span>
              </strong>
              <button
                type="button"
                className="text-button"
                onClick={() => uploadRef.current?.click()}
              >
                {form.image ? "Change photo" : "Upload photo"}
              </button>
              <small>JPG, PNG, or WebP · under 2 MB</small>
            </div>
            {form.image && (
              <button
                className="icon-button"
                type="button"
                aria-label="Remove photo"
                onClick={() => set("image", "")}
              >
                <X size={18} />
              </button>
            )}
            <input
              ref={uploadRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Choose menu item photo"
              hidden
              onChange={(event) => void photo(event)}
            />
          </div>
          <Field label="Item name">
            <input
              autoFocus
              required
              maxLength={100}
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="e.g. Avocado toast"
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
              placeholder="e.g. Sourdough, avocado, and a poached egg"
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
            <Field label="Category">
              <select
                value={form.category}
                onChange={(event) => set("category", event.target.value)}
              >
                {menu.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Label (optional)">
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
            <strong>Delete this item?</strong>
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
                Delete item
              </button>
              <button
                className="button secondary"
                type="button"
                onClick={() => setDeleting(false)}
              >
                Keep item
              </button>
            </div>
          </div>
        )}
        <footer className="ui-form-actions">
          {!isNew && (
            <button
              type="button"
              className="icon-button ws-delete"
              aria-label="Delete item"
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
                  ? "Add item"
                  : "Save item"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
function CategoriesDialog({
  menu,
  onSave,
  onClose,
}: {
  menu: Menu;
  onSave: (categories: Category[]) => Promise<SaveResult>;
  onClose: () => void;
}) {
  const [categories, setCategories] = useState(
    menu.categories.map((category) => ({ ...category })),
  );
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty =
    JSON.stringify(categories) !== JSON.stringify(menu.categories) ||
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
      title="Manage categories"
      description="The order here is the order customers see."
      onClose={close}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          if (name.trim())
            return setError("Add the new category before saving.");
          const names = categories.map((category) =>
            normalizeSearch(category.name),
          );
          if (
            names.some((name) => !name) ||
            new Set(names).size !== names.length
          )
            return setError("Give each category a different name.");
          setBusy(true);
          const result = await onSave(
            categories.map((category) => ({
              ...category,
              name: category.name.trim(),
            })),
          );
          if (!result.ok) setError(result.message);
          setBusy(false);
        }}
      >
        <fieldset disabled={busy} className="ui-form-fields">
          <legend className="sr-only">Menu categories</legend>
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
                        : "Remove category"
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
              aria-label="New category name"
              maxLength={60}
              placeholder="New category name"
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
            {busy ? "Saving…" : "Save categories"}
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
        normalizeSearch(`${item.name} ${item.description}`).includes(search)),
  );
  const selected = menu.categories.find((item) => item.id === category);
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
          Add item
        </button>
      </div>
      <div className="ws-menu-toolbar">
        <label className="ws-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search menu items"
            placeholder="Search items"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCategory("all");
            }}
          />
          {query && (
            <button
              className="icon-button"
              aria-label="Clear search"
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
            aria-label="Grid view"
            aria-pressed={layout === "grid"}
            onClick={() => setLayout("grid")}
          >
            <LayoutGrid size={18} />
          </button>
          <button
            type="button"
            className={layout === "list" ? "is-active" : ""}
            aria-label="List view"
            aria-pressed={layout === "list"}
            onClick={() => setLayout("list")}
          >
            <List size={19} />
          </button>
        </div>
      </div>
      <nav className="ws-category-tabs" aria-label="Menu categories">
        <button
          type="button"
          className={category === "all" ? "is-active" : ""}
          aria-pressed={category === "all"}
          onClick={() => setCategory("all")}
        >
          All items<span>{menu.items.length}</span>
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
        <h2>{query ? "Search results" : selected?.name || "All items"}</h2>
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
              className={`ws-item-card${!item.available ? " ws-item-card--unavailable" : ""}`}
              key={item.id}
            >
              <ItemPhoto item={item} />
              <div className="ws-item-content">
                <div className="ws-item-title">
                  <h3>{item.name}</h3>
                  <strong>
                    {formatPrice(item.price, menu.restaurant.currency)}
                  </strong>
                </div>
                {item.label && (
                  <span className="ws-item-label">{item.label}</span>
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
                    <span>{item.available ? "Available" : "Sold out"}</span>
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
              ? "No matching items"
              : "Add your first menu item"}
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
            {menu.items.length ? "Show all items" : "Add item"}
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
            const result = await save({ ...menu, categories });
            if (result.ok) {
              setManaging(false);
              if (!categories.some((item) => item.id === category))
                setCategory("all");
              notify("Categories saved.");
            }
            return result;
          }}
        />
      )}
    </>
  );
}
