import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, Minus, Plus, Search } from "lucide-react";
import type { PublicMenu, PublicMenuResponse } from "../../shared/menu.js";
import type { OrderLocation } from "../../shared/order-locations.js";
import type { OrderRequest, Ticket } from "../../shared/orders.js";
import { ApiError, errorMessage, request } from "../api.js";
import { formatPrice, getItemOffer, visibleMenuItems } from "../menu-utils.js";
import { Dialog, Field } from "../ui/common.js";

const otherLocation = "other";
const maxLines = 50;

export default function StaffOrder({
  venueId,
  onClose,
  onPlaced,
}: {
  venueId: string;
  onClose: () => void;
  onPlaced: (ticket: Ticket) => void;
}) {
  const id = encodeURIComponent(venueId);
  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [locations, setLocations] = useState<OrderLocation[]>([]);
  const [loadError, setLoadError] = useState("");
  const [locationId, setLocationId] = useState("");
  const [customLocation, setCustomLocation] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  // Kept after an unconfirmed send, so a retry can never create a second order.
  const [pending, setPending] = useState<OrderRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const [published, saved] = await Promise.all([
        request<PublicMenuResponse>(
          `/api/public/${id}`,
          "GET",
          undefined,
          signal,
        ),
        request<OrderLocation[]>(
          `/api/venues/${id}/order-locations`,
          "GET",
          undefined,
          signal,
        ),
      ]);
      if (signal?.aborted) return null;
      setMenu(published.menu);
      setLocations(saved);
      return { menu: published.menu, locations: saved };
    },
    [id],
  );
  const start = useCallback(
    (signal?: AbortSignal) => {
      setLoadError("");
      load(signal).catch((caught: unknown) => {
        if (!signal?.aborted) setLoadError(errorMessage(caught));
      });
    },
    [load],
  );
  useEffect(() => {
    const controller = new AbortController();
    start(controller.signal);
    return () => controller.abort();
  }, [start]);

  const lines = (menu?.items ?? [])
    .filter((item) => cart[item.id])
    .map((item) => ({
      itemId: item.id,
      quantity: cart[item.id]!,
      unitMinor: Math.round((getItemOffer(item)?.price ?? item.price) * 100),
    }));
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce(
    (sum, line) => sum + line.quantity * line.unitMinor,
    0,
  );
  const saved = locations.find((location) => location.id === locationId);
  const typing = !locations.length || locationId === otherLocation;
  const table = typing ? customLocation.trim() : (saved?.name ?? "");
  const locked = busy || Boolean(pending);
  const items = menu
    ? visibleMenuItems(menu, query).filter(
        (item) =>
          category === "all" ||
          (category === "selected"
            ? cart[item.id]
            : item.category === category),
      )
    : [];

  function change(itemId: string, amount: number) {
    if (locked) return;
    const quantity = Math.min(99, (cart[itemId] ?? 0) + amount);
    if (!cart[itemId] && lines.length >= maxLines)
      return setError(
        `An order can contain up to ${maxLines} different items.`,
      );
    setError("");
    const next = { ...cart };
    if (quantity > 0) next[itemId] = quantity;
    else delete next[itemId];
    setCart(next);
    if (category === "selected" && !Object.keys(next).length)
      setCategory("all");
  }

  function close() {
    if (busy) return;
    const warning = pending
      ? "This order may already have been sent. Check the queue before placing it again. Close anyway?"
      : count
        ? "Discard this order?"
        : "";
    if (!warning || window.confirm(warning)) onClose();
  }

  async function refreshAfterChange(message: string) {
    try {
      const fresh = await load();
      if (!fresh) return;
      const removed = Object.keys(cart).filter(
        (itemId) => !fresh.menu.items.some((item) => item.id === itemId),
      );
      setCart(
        Object.fromEntries(
          Object.entries(cart).filter(([itemId]) => !removed.includes(itemId)),
        ),
      );
      setCategory("all");
      if (!fresh.locations.some((location) => location.id === locationId))
        setLocationId(locationId === otherLocation ? otherLocation : "");
      const names = removed.map(
        (itemId) =>
          menu?.items.find((item) => item.id === itemId)?.name ?? "An item",
      );
      setError(
        names.length
          ? `${message} Removed because unavailable: ${names.join(", ")}.`
          : message,
      );
    } catch {
      setError(message);
    }
  }

  async function send() {
    if (sending.current || !menu) return;
    sending.current = true;
    setBusy(true);
    setError("");
    const payload: OrderRequest = pending ?? {
      requestId: crypto.randomUUID(),
      table,
      ...(!typing && saved ? { locationId: saved.id } : {}),
      currency: menu.restaurant.currency,
      lines,
    };
    setPending(payload);
    try {
      onPlaced(
        await request<Ticket>(`/api/venues/${id}/orders`, "POST", payload),
      );
    } catch (caught) {
      if (
        caught instanceof ApiError &&
        [400, 403, 404, 409].includes(caught.status)
      ) {
        setPending(null);
        if (["MENU_CHANGED", "LOCATION_CHANGED"].includes(caught.code))
          await refreshAfterChange(caught.message);
        else setError(caught.message);
      } else
        setError(
          caught instanceof ApiError && caught.status === 429
            ? caught.message
            : "We couldn’t confirm this order. Retry to check the same order.",
        );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      title="New Order"
      description="Place an order for a guest. It goes straight to the queue as accepted."
      onClose={close}
    >
      {!menu ? (
        loadError ? (
          <div className="staff-order-status">
            <p className="form-error" role="alert">
              {loadError}
            </p>
            <button
              type="button"
              className="button secondary"
              onClick={() => start()}
            >
              Try Again
            </button>
          </div>
        ) : (
          <p className="staff-order-status" role="status">
            <LoaderCircle size={18} className="spin" aria-hidden="true" />
            Loading menu…
          </p>
        )
      ) : (
        <form
          className="staff-order"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <fieldset className="ui-form-fields" disabled={locked}>
            <legend className="sr-only">Order Details</legend>
            {locations.length > 0 && (
              <Field label="Order Location">
                <select
                  required
                  value={locationId}
                  onChange={(event) => setLocationId(event.target.value)}
                >
                  <option value="" disabled>
                    Choose a location
                  </option>
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                  <option value={otherLocation}>Other location…</option>
                </select>
              </Field>
            )}
            {typing && (
              <Field
                label={locations.length ? "Location Name" : "Order Location"}
              >
                <input
                  required
                  maxLength={40}
                  placeholder="e.g. Cabin 2, Table 8 or Patio"
                  value={customLocation}
                  onChange={(event) => setCustomLocation(event.target.value)}
                />
              </Field>
            )}
            <label className="ws-search">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search Menu Items"
                placeholder="Search Items"
                value={query}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.preventDefault();
                }}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setCategory("all");
                }}
              />
            </label>
            <div
              className="ws-category-tabs staff-order-tabs"
              role="group"
              aria-label="Filter Items"
            >
              {[
                { id: "all", name: "All Items" },
                ...(count
                  ? [{ id: "selected", name: `Selected (${count})` }]
                  : []),
                ...menu.categories.filter((entry) =>
                  menu.items.some((item) => item.category === entry.id),
                ),
              ].map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={category === entry.id ? "is-active" : ""}
                  aria-pressed={category === entry.id}
                  onClick={() => setCategory(entry.id)}
                >
                  {entry.name}
                </button>
              ))}
            </div>
            <ul className="staff-order-items">
              {items.map((item) => {
                const quantity = cart[item.id] ?? 0;
                return (
                  <li key={item.id}>
                    <div>
                      <strong>{item.name}</strong>
                      <small>
                        {formatPrice(
                          getItemOffer(item)?.price ?? item.price,
                          menu.restaurant.currency,
                        )}
                      </small>
                    </div>
                    <div className="staff-order-stepper">
                      {quantity > 0 && (
                        <>
                          <button
                            type="button"
                            aria-label={`Remove one ${item.name}`}
                            onClick={() => change(item.id, -1)}
                          >
                            <Minus size={16} />
                          </button>
                          <span aria-live="polite">{quantity}</span>
                        </>
                      )}
                      <button
                        type="button"
                        aria-label={`Add one ${item.name}`}
                        disabled={quantity >= 99}
                        onClick={() => change(item.id, 1)}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {!items.length && (
              <p className="staff-order-status">No items found.</p>
            )}
          </fieldset>
          <div className="staff-order-footer">
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div>
              <span>
                <small>
                  {count} {count === 1 ? "item" : "items"}
                </small>
                <strong>
                  {formatPrice(total / 100, menu.restaurant.currency)}
                </strong>
              </span>
              <button
                className="button primary"
                disabled={busy || (!pending && (!count || !table))}
              >
                {busy && (
                  <LoaderCircle size={16} className="spin" aria-hidden="true" />
                )}
                {busy ? "Placing…" : pending ? "Retry Order" : "Place Order"}
              </button>
            </div>
          </div>
        </form>
      )}
    </Dialog>
  );
}
