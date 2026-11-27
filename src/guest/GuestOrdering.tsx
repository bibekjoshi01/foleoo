import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ShoppingBag, ReceiptText } from "lucide-react";
import { z } from "zod";
import { orderRequestSchema, type Ticket } from "../../shared/orders.js";
import type { PublicMenuResponse } from "../../shared/menu.js";
import { ApiError, errorMessage, request } from "../api.js";
import { contrastText, getItemOffer, formatPrice } from "../menu-utils.js";
import { Dialog, Field } from "../ui/common.js";
import OrderReceipt from "./OrderReceipt.js";
import GuestMenu from "./GuestMenu.js";
import "./orders.css";

const cartState = z.object({
  cart: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .max(50),
  table: z.string().max(40),
  pending: orderRequestSchema.nullable(),
  receipt: z.string().uuid().nullable(),
  receipts: z.array(z.string().uuid()).default([]),
  panel: z.enum(["cart", "receipt"]).nullable().default(null),
});
type CartState = z.infer<typeof cartState>;
function restore(key: string): CartState {
  try {
    const result = cartState.safeParse(
      JSON.parse(sessionStorage.getItem(key) ?? "null"),
    );
    if (result.success) {
      const value = result.data;
      if (value.receipt && !value.receipts.includes(value.receipt))
        value.receipts.unshift(value.receipt);
      if (value.pending) value.panel = "cart";
      return value;
    }
  } catch {}
  return {
    cart: [],
    table: "",
    pending: null,
    receipt: null,
    receipts: [],
    panel: null,
  };
}
export default function GuestOrdering({
  data,
  refresh,
}: {
  data: PublicMenuResponse;
  refresh: () => Promise<void>;
}) {
  const { menu, orderingEnabled } = data;
  const key = "foleoo-order-" + menu.id;
  const [state, setState] = useState(() => restore(key));
  const panel = state.panel;
  const locationName =
    state.pending?.table ?? data.orderLocation?.name ?? state.table;
  const receiptCache = useRef(new Map<string, Ticket>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);
  const stateRef = useRef(state);
  function store(next: CartState) {
    stateRef.current = next;
    setState(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }
  function setPanel(panel: CartState["panel"]) {
    store({ ...stateRef.current, panel });
  }
  function finish(requestId: string, ticket: Ticket) {
    receiptCache.current.set(requestId, ticket);
    const current = stateRef.current;
    store({
      ...current,
      cart: [],
      pending: null,
      receipt: requestId,
      receipts: [
        requestId,
        ...current.receipts.filter((key) => key !== requestId),
      ],
      panel: "receipt",
    });
  }
  const endpoint = "/api/public/" + encodeURIComponent(menu.id) + "/orders";
  // Recover an acknowledged order when the connection was lost during checkout.
  useEffect(() => {
    const pending = stateRef.current.pending;
    if (!pending) return;
    const controller = new AbortController();
    void request<Ticket>(
      endpoint + "/receipt",
      "POST",
      { requestId: pending.requestId },
      controller.signal,
    )
      .then((ticket) => {
        if (
          !controller.signal.aborted &&
          !sending.current &&
          stateRef.current.pending?.requestId === pending.requestId
        )
          finish(pending.requestId, ticket);
      })
      .catch(() => {
        /* The existing cart can retry with the same request ID. */
      });
    return () => controller.abort();
  }, [endpoint]);
  const lines = state.cart.map((line) => {
    const item = menu.items.find(
      (item) => item.id === line.id && item.available,
    );
    return {
      ...line,
      name: item?.name ?? line.name,
      available: !!item,
      unitMinor: item
        ? Math.round((getItemOffer(item)?.price ?? item.price) * 100)
        : 0,
    };
  });
  const total = lines.reduce(
    (sum, line) => sum + line.unitMinor * line.quantity,
    0,
  );
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const price = (minor: number) =>
    formatPrice(minor / 100, menu.restaurant.currency);
  function change(id: string, amount: number) {
    const current = stateRef.current;
    if (current.pending || sending.current) return;
    const cart = [...current.cart];
    const index = cart.findIndex((line) => line.id === id);
    if (index < 0) {
      const item = menu.items.find((i) => i.id === id);
      if (!item || amount <= 0) return;
      if (cart.length === 50) {
        setPanel("cart");
        setError("Each order can contain up to 50 different items.");
        return;
      }
      cart.push({ id, name: item.name, quantity: 1 });
    } else {
      const quantity = Math.min(99, cart[index]!.quantity + amount);
      if (quantity <= 0) cart.splice(index, 1);
      else cart[index] = { ...cart[index]!, quantity };
    }
    setError("");
    store({ ...current, cart });
  }
  async function send() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    const current = stateRef.current;
    const payload = current.pending ?? {
      requestId: crypto.randomUUID(),
      table: locationName.trim(),
      ...(data.orderLocation ? { locationId: data.orderLocation.id } : {}),
      currency: menu.restaurant.currency,
      lines: lines.map(({ id, unitMinor, quantity }) => ({
        itemId: id,
        unitMinor,
        quantity,
      })),
    };
    store({ ...current, pending: payload });
    try {
      const result = await request<Ticket>(endpoint, "POST", payload);
      finish(payload.requestId, result);
    } catch (err) {
      if (err instanceof ApiError && [400, 404, 409].includes(err.status)) {
        store({ ...current, pending: null });
        if (
          err.code === "MENU_CHANGED" ||
          err.code === "ORDERING_PAUSED" ||
          err.code === "LOCATION_CHANGED"
        )
          await refresh();
        setError(errorMessage(err));
      } else
        setError(
          err instanceof ApiError && err.status === 429
            ? err.message
            : "We couldn’t confirm delivery. Retry to check this same order.",
        );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const hasBar = !!(count || state.pending || state.receipt);
  return (
    <div
      style={
        {
          "--gm-accent": menu.restaurant.accent,
          "--gm-on-accent": contrastText(menu.restaurant.accent),
        } as CSSProperties
      }
    >
      {hasBar && (
        <nav className="gm-order-rail" aria-label="Your order">
          {(count > 0 || state.pending) && (
            <button
              type="button"
              className="gm-cart-shortcut"
              title="View Cart"
              aria-label={`View Cart (${count})`}
              aria-haspopup="dialog"
              onClick={() => {
                setError("");
                setPanel("cart");
              }}
            >
              <ShoppingBag size={21} aria-hidden="true" />
            </button>
          )}
          {state.receipt && (
            <button
              type="button"
              className="gm-orders-shortcut"
              title="My Orders"
              aria-label={`My Orders (${state.receipts.length})`}
              aria-haspopup="dialog"
              onClick={() => {
                setError("");
                setPanel("receipt");
              }}
            >
              <ReceiptText size={21} aria-hidden="true" />
            </button>
          )}
        </nav>
      )}
      <GuestMenu
        menu={menu}
        feedbackEnabled={data.feedbackEnabled}
        socialLinks={data.socialLinks}
        onAdd={
          orderingEnabled && !state.pending ? (id) => change(id, 1) : undefined
        }
        quantities={Object.fromEntries(
          state.cart.map((line) => [line.id, line.quantity]),
        )}
      />
      {panel === "cart" && (
        <Dialog
          title="Your Cart"
          onClose={() => {
            if (!busy) setPanel(null);
          }}
        >
          <form
            className="order-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {lines.map((line) => (
              <div className="cart-line" key={line.id}>
                <div>
                  <strong>{line.name}</strong>
                  <small>
                    {line.available
                      ? price(line.unitMinor)
                      : "Currently unavailable"}
                  </small>
                </div>
                <div className="order-stepper">
                  <button
                    type="button"
                    disabled={!!state.pending}
                    aria-label={"Remove one " + line.name}
                    onClick={() => change(line.id, -1)}
                  >
                    −
                  </button>
                  <span>{line.quantity}</span>
                  <button
                    type="button"
                    disabled={
                      !!state.pending || !line.available || line.quantity === 99
                    }
                    aria-label={"Add one " + line.name}
                    onClick={() => change(line.id, 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
            {!count && <p>Your cart is empty.</p>}
            <Field
              label="Order Location"
              hint={
                data.orderLocation
                  ? "From this QR. Confirm the location before placing your order."
                  : data.orderLocation === null
                    ? "Enter your current location for this order."
                    : undefined
              }
            >
              <input
                required
                maxLength={40}
                placeholder="e.g. Cabin 2, Table 8 or Patio"
                readOnly={Boolean(data.orderLocation)}
                value={locationName}
                disabled={!!state.pending}
                onChange={(e) => store({ ...state, table: e.target.value })}
              />
            </Field>
            <div className="cart-total">
              <strong>Total</strong>
              <strong>{price(total)}</strong>
            </div>
            <small>
              {state.receipts.length
                ? "Additional items will be sent as a new order for this location."
                : "Pay at the venue. Staff will confirm your order."}
            </small>
            {!orderingEnabled && (
              <p role="status">This venue has paused ordering.</p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              className="button primary"
              disabled={
                busy ||
                (!state.pending &&
                  (!orderingEnabled ||
                    !count ||
                    !locationName.trim() ||
                    lines.some((l) => !l.available)))
              }
            >
              {busy
                ? "Sending…"
                : state.pending
                  ? "Retry Order"
                  : "Place Order"}
            </button>
          </form>
        </Dialog>
      )}
      {panel === "receipt" && state.receipt && (
        <Dialog title="My Orders" onClose={() => setPanel(null)}>
          {state.receipts.length > 1 && (
            <Field label="Order Receipt">
              <select
                value={state.receipt}
                onChange={(e) =>
                  store({ ...stateRef.current, receipt: e.target.value })
                }
              >
                {state.receipts.map((id, index) => (
                  <option key={id} value={id}>
                    Order {state.receipts.length - index}
                    {index === 0 ? " · Latest" : ""}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <OrderReceipt
            key={state.receipt}
            endpoint={endpoint}
            requestId={state.receipt}
            cache={receiptCache.current}
            canAdd={orderingEnabled && !state.pending}
            onAdd={(table) => {
              const current = stateRef.current;
              store({
                ...current,
                table: current.cart.length ? current.table : table,
                panel: null,
              });
              document
                .querySelector(".gm-section")
                ?.scrollIntoView({ block: "start" });
            }}
          />
        </Dialog>
      )}
    </div>
  );
}
