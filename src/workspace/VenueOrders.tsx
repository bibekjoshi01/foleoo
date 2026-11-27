import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardList, LoaderCircle, RefreshCw } from "lucide-react";
import { type OrderInbox, type OrderStatus } from "../../shared/orders.js";
import { request, errorMessage } from "../api.js";
import { formatPrice } from "../menu-utils.js";
import { VenueSwitch, VenueEmptyState } from "./VenueControls.js";
import OrderStatusChip from "../ui/OrderStatusChip.js";
import "./venue-orders.css";

export default function VenueOrders({
  venueId,
  onPlan,
  published,
}: {
  venueId: string;
  onPlan: () => void;
  published: boolean;
}) {
  const [history, setHistory] = useState(false);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<OrderInbox | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Record<string, string>>({});
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const active = useRef<AbortController | null>(null);
  const endpoint = "/api/venues/" + encodeURIComponent(venueId) + "/orders";
  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    try {
      const result = await request<OrderInbox>(
        endpoint +
          "?view=" +
          (history ? "history" : "active") +
          "&offset=" +
          offset,
        "GET",
        undefined,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setData(result);
        setError("");
        if (!result.orders.length && offset) setOffset(0);
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(errorMessage(err));
    }
  }, [endpoint, history, offset]);
  const currentLoad = useRef<typeof load | null>(load);
  useEffect(() => {
    currentLoad.current = load;
    setData(null);
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(refresh, 10000);
    window.addEventListener("focus", refresh);
    return () => {
      currentLoad.current = null;
      active.current?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);
  async function update(path: string, body: unknown, action: string) {
    if (pending[path]) return;
    setPending((current) => ({ ...current, [path]: action }));
    setActionErrors((current) => {
      if (!(path in current)) return current;
      const remaining = { ...current };
      delete remaining[path];
      return remaining;
    });
    try {
      await request(endpoint + path, "PUT", body);
    } catch (err) {
      setActionErrors((current) => ({ ...current, [path]: errorMessage(err) }));
    } finally {
      await currentLoad.current?.();
      setPending((current) => {
        const remaining = { ...current };
        delete remaining[path];
        return remaining;
      });
    }
  }
  function action(
    id: string,
    status: OrderStatus,
    label: string,
    primary = false,
  ) {
    const path = "/" + id + "/status";
    return (
      <button
        className={"button " + (primary ? "primary" : "secondary")}
        disabled={Boolean(pending[path])}
        onClick={() => void update(path, { status }, status)}
      >
        {pending[path] === status && (
          <LoaderCircle size={16} className="spin" aria-hidden="true" />
        )}
        {label}
      </button>
    );
  }
  return (
    <section className="venue-orders">
      <header className="venue-control-heading">
        <div>
          <h1>Orders</h1>
          <p>Dine-in orders from your guest menu.</p>
        </div>
        {data?.pro && (
          <VenueSwitch
            label="Table Ordering"
            description={
              data.enabled
                ? published
                  ? "Guests can place an order"
                  : "Available after you publish"
                : "Ordering is turned off"
            }
            enabled={data.enabled}
            saving={Boolean(pending["/enabled"])}
            onToggle={() =>
              update("/enabled", { enabled: !data.enabled }, "toggle")
            }
          />
        )}
      </header>
      {data && !data.pro && (
        <div className="ws-panel order-plan">
          <span>Guest ordering is included with Pro.</span>
          <button className="button secondary" onClick={onPlan}>
            View Your Plan
          </button>
        </div>
      )}
      <div className="order-queue-tools">
        <div className="order-tabs" aria-label="Order list">
          {["Active Queue", "History"].map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={history === !!i}
              onClick={() => {
                setHistory(!!i);
                setOffset(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          className="icon-button"
          aria-label="Refresh Orders"
          onClick={() => void load()}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {Object.entries(actionErrors).map(
        ([path, message]) =>
          message && (
            <p key={path} className="form-error" role="alert">
              {path === "/enabled"
                ? "Table ordering"
                : "Order #" + path.slice(1, 9).toUpperCase()}{" "}
              · {message}
            </p>
          ),
      )}
      {!data ? (
        <p role="status">Loading orders…</p>
      ) : !data.orders.length ? (
        <VenueEmptyState
          icon={ClipboardList}
          title={history ? "No Past Orders" : "Queue Is Empty"}
          description={
            history
              ? "Completed, declined and cancelled orders appear here."
              : data.enabled
                ? "New orders appear here automatically."
                : "Ordering is paused for this venue."
          }
        />
      ) : (
        <div className="order-list">
          {data.orders.map((ticket) => (
            <article className="ws-panel order-ticket" key={ticket.id}>
              <header>
                <div>
                  <small>
                    #{ticket.id.slice(0, 8).toUpperCase()} ·{" "}
                    {new Date(ticket.createdAt).toLocaleString(undefined, {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </small>
                  <h2>Table {ticket.table}</h2>
                </div>
                <OrderStatusChip status={ticket.status} />
              </header>
              <ul>
                {ticket.lines.map((line) => (
                  <li key={line.itemId}>
                    <span>
                      {line.quantity} × {line.name}
                    </span>
                    <span>
                      {formatPrice(
                        (line.quantity * line.unitMinor) / 100,
                        ticket.currency,
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <footer>
                <strong>
                  Total ·{" "}
                  {formatPrice(ticket.totalMinor / 100, ticket.currency)}
                </strong>
                <div>
                  {ticket.status === "new" && (
                    <>
                      {action(ticket.id, "declined", "Decline")}
                      {action(ticket.id, "accepted", "Accept Order", true)}
                    </>
                  )}
                  {ticket.status === "accepted" &&
                    action(ticket.id, "completed", "Mark Completed", true)}
                </div>
              </footer>
            </article>
          ))}
        </div>
      )}
      {data && (offset > 0 || data.hasMore) && (
        <div className="order-queue-tools">
          <button
            className="button secondary"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            Previous
          </button>
          <button
            className="button secondary"
            disabled={!data.hasMore}
            onClick={() => setOffset(offset + 50)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
