import { useCallback, useEffect, useRef, useState } from "react";
import {
  Volume2,
  VolumeX,
  ChevronDown,
  ClipboardList,
  LoaderCircle,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  type OrderInbox,
  type OrderStatus,
  type Ticket,
} from "../../shared/orders.js";
import { request, errorMessage } from "../api.js";
import { formatPrice } from "../menu-utils.js";
import { VenueSwitch, VenueEmptyState } from "./VenueControls.js";
import StaffOrder from "./StaffOrder.js";
import type { Notify } from "./types.js";
import OrderStatusChip from "../ui/OrderStatusChip.js";
import "./venue-orders.css";
import { useOrderAlerts } from "./useOrderAlerts.js";

function waitingSince(createdAt: string, now: number) {
  const minutes = Math.max(
    0,
    Math.floor((now - Date.parse(createdAt)) / 60000),
  );
  if (minutes === 0) return "Waiting <1 min";
  if (minutes < 60) return `Waiting ${minutes} min`;
  return `Waiting ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function TicketItems({ ticket }: { ticket: Ticket }) {
  const count = ticket.lines.reduce((sum, line) => sum + line.quantity, 0);
  function item(line: Ticket["lines"][number]) {
    return (
      <li key={line.itemId}>
        <span>
          <b>{line.quantity} ×</b> {line.name}
        </span>
        <span>
          {formatPrice((line.quantity * line.unitMinor) / 100, ticket.currency)}
        </span>
      </li>
    );
  }
  return (
    <details className="order-ticket-details">
      <summary>
        <small>
          #{ticket.id.slice(0, 8).toUpperCase()} ·{" "}
          {new Date(ticket.createdAt).toLocaleString(undefined, {
            dateStyle: "short",
            timeStyle: "short",
          })}
        </small>
        <span className="order-details-action">
          <span className="when-closed">View Details</span>
          <span className="when-open">Hide Details</span>
          <ChevronDown size={15} aria-hidden="true" />
        </span>
      </summary>
      <div className="order-ticket-items">
        <strong>
          {count} {count === 1 ? "Item" : "Items"}
        </strong>
        <ul>{ticket.lines.map(item)}</ul>
      </div>
    </details>
  );
}

export default function VenueOrders({
  venueId,
  notify,
  onPlan,
  published,
}: {
  venueId: string;
  notify: Notify;
  onPlan: () => void;
  published: boolean;
}) {
  const { sound, toggleSound, soundError, observe, announcement } =
    useOrderAlerts();
  const [ordering, setOrdering] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [online, setOnline] = useState(navigator.onLine);
  const [history, setHistory] = useState(false);
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const listTop = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{
    receivedAt: number;
    inbox: OrderInbox;
    cursor?: string;
    history: boolean;
  } | null>(null);
  const data =
    loaded?.cursor === cursor && loaded?.history === history
      ? loaded.inbox
      : null;
  const [error, setError] = useState("");
  const syncWarning = !online
    ? "Offline"
    : error || (loaded && now - loaded.receivedAt > 30000)
      ? "Updates delayed"
      : "";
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
          (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
        "GET",
        undefined,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        const receivedAt = Date.now();
        setNow(receivedAt);
        setLoaded({ inbox: result, cursor, history, receivedAt });
        observe(result.arrivals);
        setError("");
        if (!result.orders.length && cursor)
          setCursors((current) => current.slice(0, -1));
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(errorMessage(err));
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [endpoint, history, cursor, observe]);
  const currentLoad = useRef<typeof load | null>(load);
  useEffect(() => {
    currentLoad.current = load;
    void load();
    const refresh = () => {
      setNow(Date.now());
      if (!active.current && navigator.onLine) void load();
    };
    const connection = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) refresh();
    };
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    const timer = setInterval(refresh, 10000);
    window.addEventListener("focus", refresh);
    return () => {
      currentLoad.current = null;
      active.current?.abort();
      clearInterval(timer);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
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
          <p>
            {loaded ? (
              <strong>{loaded.inbox.pendingCount} awaiting acceptance</strong>
            ) : (
              "Orders placed through your guest menu."
            )}
          </p>
        </div>
        {loaded?.inbox.pro && (
          <div className="order-heading-actions">
            <VenueSwitch
              label="Guest Ordering"
              description={
                loaded.inbox.enabled
                  ? published
                    ? "Guests can place an order"
                    : "Available after you publish"
                  : "Ordering is turned off"
              }
              enabled={loaded.inbox.enabled}
              saving={Boolean(pending["/enabled"])}
              onToggle={() =>
                update("/enabled", { enabled: !loaded.inbox.enabled }, "toggle")
              }
            />
            <button
              type="button"
              className="button primary"
              disabled={!published}
              title={
                published ? undefined : "Publish your menu to place orders."
              }
              onClick={() => setOrdering(true)}
            >
              <Plus size={18} aria-hidden="true" />
              New Order
            </button>
          </div>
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
      <div className="order-queue-tools" ref={listTop}>
        <div className="order-tabs" aria-label="Order list">
          {["Active Queue", "History"].map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={history === !!i}
              onClick={() => {
                setHistory(!!i);
                setCursors([]);
              }}
            >
              {label}
              {i === 0 && loaded ? ` (${loaded.inbox.activeCount})` : ""}
            </button>
          ))}
        </div>
        <div className="order-refresh-tools">
          <button
            type="button"
            className="button secondary order-sound"
            aria-pressed={sound}
            aria-label="New order sound"
            title="Play a chime while Orders is open"
            onClick={() => void toggleSound()}
          >
            {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <span>Sound {sound ? "On" : "Off"}</span>
          </button>
          <button
            className="icon-button"
            aria-label="Refresh Orders"
            onClick={() => void load()}
          >
            <RefreshCw size={18} />
          </button>
        </div>
      </div>
      <div className="order-sync">
        <span className={syncWarning ? "order-sync-warning" : undefined}>
          {syncWarning && syncWarning + " · "}
          {loaded
            ? "Last updated " + new Date(loaded.receivedAt).toLocaleTimeString()
            : "Waiting for first update"}
        </span>
        <span role="status" aria-atomic="true">
          {announcement && (
            <strong key={loaded?.inbox.arrivals} className="order-arrival">
              {announcement}
            </strong>
          )}
        </span>
      </div>
      {soundError && (
        <p className="form-error" role="status">
          {soundError}
        </p>
      )}
      {error && online && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {Object.entries(actionErrors).map(
        ([path, message]) =>
          message && (
            <p key={path} className="form-error" role="alert">
              {path === "/enabled"
                ? "Guest ordering"
                : "Order #" + path.slice(1, 9).toUpperCase()}{" "}
              · {message}
            </p>
          ),
      )}
      {!data ? (
        <p role="status">
          {error || !online
            ? "The order list is unavailable. Refresh to try again."
            : "Loading orders…"}
        </p>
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
                  <small>Order Location</small>
                  <h2>{ticket.table}</h2>
                </div>
                <OrderStatusChip status={ticket.status} />
              </header>
              {ticket.status === "new" && loaded && (
                <small className="order-wait">
                  {waitingSince(
                    ticket.createdAt,
                    Date.parse(loaded.inbox.serverTime) +
                      Math.max(0, now - loaded.receivedAt),
                  )}
                </small>
              )}
              <TicketItems ticket={ticket} />
              <footer>
                <strong>
                  <span className="sr-only">Order total </span>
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
      {data && (cursor || data.nextCursor) && (
        <nav
          className="order-queue-tools order-pagination"
          aria-label="Order pages"
        >
          <button
            type="button"
            className="button secondary"
            disabled={!cursor}
            onClick={() => {
              setCursors((current) => current.slice(0, -1));
              listTop.current?.scrollIntoView({ block: "start" });
            }}
          >
            Previous
          </button>
          <span aria-live="polite">
            Page {cursors.length + 1} · {data.orders.length}{" "}
            {data.orders.length === 1 ? "order" : "orders"}
          </span>
          <button
            type="button"
            className="button secondary"
            disabled={!data.nextCursor}
            onClick={() => {
              if (data.nextCursor) setCursors([...cursors, data.nextCursor]);
              listTop.current?.scrollIntoView({ block: "start" });
            }}
          >
            Next
          </button>
        </nav>
      )}
      {ordering && (
        <StaffOrder
          venueId={venueId}
          onClose={() => setOrdering(false)}
          onPlaced={(ticket) => {
            setOrdering(false);
            notify(`Order placed for ${ticket.table}.`);
            // Changing the view reloads the queue; otherwise refresh it here.
            if (history || cursor) {
              setHistory(false);
              setCursors([]);
            } else void load();
          }}
        />
      )}
    </section>
  );
}
