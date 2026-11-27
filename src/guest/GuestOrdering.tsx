import { useEffect, useRef, useState } from "react";
import { ShoppingBag, ReceiptText } from "lucide-react";
import { z } from "zod";
import {
  orderRequestSchema,
  statusLabels,
  type Ticket,
} from "../../shared/orders.js";
import type { PublicMenuResponse } from "../../shared/menu.js";
import { ApiError, errorMessage, request } from "../api.js";
import { getItemOffer, formatPrice } from "../menu-utils.js";
import { Dialog, Field } from "../ui/common.js";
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
});
type CartState = z.infer<typeof cartState>;
function restore(key: string): CartState {
  try {
    const result = cartState.safeParse(
      JSON.parse(sessionStorage.getItem(key) ?? "null"),
    );
    if (result.success) return result.data;
  } catch {}
  return { cart: [], table: "", pending: null, receipt: null };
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
  const [panel, setPanel] = useState<"cart" | "receipt" | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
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
  const endpoint = "/api/public/" + encodeURIComponent(menu.id) + "/orders";
  useEffect(() => {
    if (panel !== "receipt" || !state.receipt) return;
    const controller = new AbortController();
    let done = false;
    let loading = false;
    const update = async () => {
      if (done || loading) return;
      loading = true;
      try {
        const value = await request<Ticket>(
          endpoint + "/receipt",
          "POST",
          { requestId: state.receipt },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          done = value.status === "completed" || value.status === "declined";
          setTicket(value);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(errorMessage(err));
      } finally {
        loading = false;
      }
    };
    void update();
    const timer = setInterval(() => {
      if (!document.hidden) void update();
    }, 10000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [panel, state.receipt, endpoint]);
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
      table: current.table.trim(),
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
      store({
        ...current,
        cart: [],
        pending: null,
        receipt: payload.requestId,
      });
      setTicket(result);
      setPanel("receipt");
    } catch (err) {
      if (err instanceof ApiError && [400, 404, 409].includes(err.status)) {
        store({ ...current, pending: null });
        if (err.code === "MENU_CHANGED" || err.code === "ORDERING_PAUSED")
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
    <div className={hasBar ? "guest-has-cart" : undefined}>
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
      {hasBar && (
        <nav className="order-dock" aria-label="Your order">
          {(count > 0 || state.pending) && (
            <button
              className="button primary"
              onClick={() => {
                setError("");
                setPanel("cart");
              }}
            >
              <ShoppingBag size={18} />
              View Cart ({count}) · {price(total)}
            </button>
          )}
          {state.receipt && (
            <button
              className="button secondary"
              onClick={() => {
                setError("");
                setPanel("receipt");
              }}
            >
              <ReceiptText size={17} />
              Last Order
            </button>
          )}
        </nav>
      )}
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
            <Field label="Table Number">
              <input
                required
                maxLength={40}
                placeholder="e.g. 8"
                value={state.table}
                disabled={!!state.pending}
                onChange={(e) => store({ ...state, table: e.target.value })}
              />
            </Field>
            <div className="cart-total">
              <strong>Total</strong>
              <strong>{price(total)}</strong>
            </div>
            <small>Pay at the venue. Staff will confirm your order.</small>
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
                    !state.table.trim() ||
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
      {panel === "receipt" && (
        <Dialog title="Order Receipt" onClose={() => setPanel(null)}>
          {ticket ? (
            <div className="order-form">
              <strong>
                Order #{ticket.id.slice(0, 8).toUpperCase()} · Table{" "}
                {ticket.table}
              </strong>
              <p role="status">
                {ticket.status === "new"
                  ? "Sent · Waiting for staff"
                  : statusLabels[ticket.status]}
              </p>
              {ticket.lines.map((line) => (
                <div className="cart-line" key={line.itemId}>
                  <span>
                    {line.quantity} × {line.name}
                  </span>
                  <span>
                    {formatPrice(
                      (line.quantity * line.unitMinor) / 100,
                      ticket.currency,
                    )}
                  </span>
                </div>
              ))}
              <div className="cart-total">
                <strong>Total</strong>
                <strong>
                  {formatPrice(ticket.totalMinor / 100, ticket.currency)}
                </strong>
              </div>
            </div>
          ) : (
            <p>Loading receipt…</p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}
