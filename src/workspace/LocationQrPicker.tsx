import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2 } from "lucide-react";
import type { OrderLocation } from "../../shared/order-locations.js";
import { request, errorMessage, ApiError } from "../api.js";
import { Dialog } from "../ui/common.js";
import ManagedSelect from "./ManagedSelect.js";

function LocationsDialog({
  initial,
  endpoint,
  onClose,
  onSaved,
}: {
  initial: OrderLocation[];
  endpoint: string;
  onClose: () => void;
  onSaved: (items: OrderLocation[], addedId?: string) => void;
}) {
  const [rows, setRows] = useState(initial);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const dirty =
    Boolean(name.trim()) ||
    rows.length !== initial.length ||
    rows.some(
      (item, index) =>
        item.id !== initial[index]?.id || item.name !== initial[index]?.name,
    );
  function close() {
    if (
      !busy &&
      (!dirty || window.confirm("Discard unsaved location changes?"))
    )
      onClose();
  }
  function withNewLocation() {
    const trimmed = name.trim();
    if (!trimmed) return rows;
    return [...rows, { id: crypto.randomUUID(), name: trimmed }];
  }
  function validate(items: OrderLocation[]) {
    const names = items.map((item) => item.name.trim().toLowerCase());
    if (names.includes("") || new Set(names).size !== names.length) {
      setError("Give each location a different, non-empty name.");
      return false;
    }
    setError("");
    return true;
  }
  function add() {
    const next = withNewLocation();
    if (validate(next)) {
      setRows(next);
      setName("");
    }
  }
  async function save() {
    if (busy || !dirty || stale) return;
    const next = withNewLocation().map((item) => ({
      ...item,
      name: item.name.trim(),
    }));
    if (!validate(next)) return;
    setRows(next);
    setName("");
    setBusy(true);
    try {
      const items = await request<OrderLocation[]>(endpoint, "PUT", {
        previous: initial,
        locations: next,
      });
      const addedId = next
        .filter((item) => !initial.some((original) => original.id === item.id))
        .at(-1)?.id;
      onSaved(items, addedId);
    } catch (err) {
      setError(errorMessage(err));
      setStale(err instanceof ApiError && err.code === "LOCATIONS_CHANGED");
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    if (
      busy ||
      !window.confirm("Discard these edits and load the latest locations?")
    )
      return;
    setBusy(true);
    try {
      onSaved(await request<OrderLocation[]>(endpoint));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Manage Locations" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void save();
        }}
      >
        <fieldset className="ui-form-fields" disabled={busy}>
          <legend className="sr-only">Order Locations</legend>
          {rows.length > 0 && (
            <div className="ws-category-list">
              {rows.map((item, index) => (
                <div className="ws-category-row" key={item.id}>
                  <div>
                    <input
                      aria-label={`Location ${index + 1} name`}
                      required
                      maxLength={40}
                      value={item.name}
                      onChange={(e) =>
                        setRows(
                          rows.map((row) =>
                            row.id === item.id
                              ? { ...row, name: e.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="icon-button ws-delete"
                    title="Remove Location"
                    aria-label={`Remove ${item.name || "location " + (index + 1)}`}
                    onClick={() =>
                      setRows(rows.filter((row) => row.id !== item.id))
                    }
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="ws-add-category">
            <input
              aria-label="New Location Name"
              placeholder="New Location Name"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  add();
                }
              }}
            />
            <button
              className="button secondary"
              type="button"
              onClick={add}
              disabled={!name.trim()}
            >
              <Plus size={17} aria-hidden="true" />
              Add
            </button>
          </div>
          {initial.some((item) => !rows.some((row) => row.id === item.id)) && (
            <p className="ws-field-hint">
              Printed cards for removed locations will open the general menu.
            </p>
          )}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <footer className="ui-form-actions">
          <button
            type="button"
            className="button secondary"
            onClick={close}
            disabled={busy}
          >
            Cancel
          </button>
          {stale ? (
            <button
              type="button"
              className="button primary"
              disabled={busy}
              onClick={() => void reload()}
            >
              Reload Locations
            </button>
          ) : (
            <button className="button primary" disabled={!dirty || busy}>
              {busy ? "Saving…" : "Save Locations"}
            </button>
          )}
        </footer>
      </form>
    </Dialog>
  );
}

export default function LocationQrPicker({
  venueId,
  selected,
  onChange,
}: {
  venueId: string;
  selected?: OrderLocation;
  onChange: (location?: OrderLocation) => void;
}) {
  const endpoint =
    "/api/venues/" + encodeURIComponent(venueId) + "/order-locations";
  const [locations, setLocations] = useState<OrderLocation[]>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [managing, setManaging] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void request<OrderLocation[]>(endpoint, "GET", undefined, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setLocations(items);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      });
    return () => controller.abort();
  }, [endpoint, retry]);
  return (
    <section className="ws-form-section ws-qr-setup">
      <h2>Order Location</h2>
      <ManagedSelect
        label="Print for"
        manageLabel="Add or Manage Locations"
        value={selected?.id ?? ""}
        disabled={!locations}
        onChange={(id) => onChange(locations?.find((item) => item.id === id))}
        onManage={() => setManaging(true)}
        hint={
          selected
            ? "Guests who scan this card see this location at checkout."
            : "Guests enter their location at checkout."
        }
      >
        <option value="">General Menu</option>
        {locations?.map((item) => (
          <option value={item.id} key={item.id}>
            {item.name}
          </option>
        ))}
      </ManagedSelect>
      {error && (
        <p className="form-error" role="alert">
          {error}{" "}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      {managing &&
        locations &&
        createPortal(
          <LocationsDialog
            initial={locations}
            endpoint={endpoint}
            onClose={() => setManaging(false)}
            onSaved={(items, addedId) => {
              setLocations(items);
              onChange(
                items.find((item) => item.id === (addedId ?? selected?.id)),
              );
              setManaging(false);
            }}
          />,
          document.body,
        )}
    </section>
  );
}
