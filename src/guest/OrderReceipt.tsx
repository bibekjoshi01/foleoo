import { useCallback, useEffect, useRef, useState } from "react";
import type { Ticket } from "../../shared/orders.js";
import { errorMessage, request } from "../api.js";
import { formatPrice } from "../menu-utils.js";
import OrderStatusChip from "../ui/OrderStatusChip.js";

export default function OrderReceipt({
  endpoint,
  requestId,
  cache,
  canAdd,
  onAdd,
}: {
  endpoint: string;
  requestId: string;
  cache: Map<string, Ticket>;
  canAdd: boolean;
  onAdd: (table: string) => void;
}) {
  const [ticket, setTicket] = useState(() => cache.get(requestId));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    try {
      const value = await request<Ticket>(
        endpoint + "/receipt",
        "POST",
        { requestId },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        cache.set(requestId, value);
        setTicket(value);
        setError("");
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(errorMessage(err));
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [endpoint, requestId, cache]);
  const terminal =
    !!ticket && ticket.status !== "new" && ticket.status !== "accepted";
  useEffect(() => {
    if (terminal) return;
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(refresh, 10000);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      active.current?.abort();
      active.current = null;
    };
  }, [load, terminal]);
  async function cancel() {
    if (busy) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const value = await request<Ticket>(
        endpoint + "/cancel",
        "POST",
        { requestId },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        cache.set(requestId, value);
        setTicket(value);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        active.current = null;
        await load();
        setError(errorMessage(err));
      }
    } finally {
      if (active.current === controller) active.current = null;
      setBusy(false);
      setConfirming(false);
    }
  }
  return (
    <div className="order-form">
      {ticket ? (
        <>
          <div className="cart-total">
            <strong>Order #{ticket.id.slice(0, 8).toUpperCase()}</strong>
            <span role="status">
              <OrderStatusChip status={ticket.status} />
            </span>
          </div>
          <div className="cart-line">
            <span>Order Location</span>
            <strong>{ticket.table}</strong>
          </div>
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
          {canAdd && (
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => onAdd(ticket.table)}
            >
              Add More Items
            </button>
          )}
          {ticket.status === "new" &&
            (confirming ? (
              <div className="order-cancel-confirm">
                <p>Cancel the order for {ticket.table}?</p>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  Keep Order
                </button>
                <button
                  type="button"
                  className="button secondary order-cancel"
                  disabled={busy}
                  onClick={() => void cancel()}
                >
                  {busy ? "Cancelling…" : "Confirm Cancellation"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="button secondary order-cancel"
                onClick={() => setConfirming(true)}
              >
                Cancel Order
              </button>
            ))}
        </>
      ) : (
        !error && <p>Loading receipt…</p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}
