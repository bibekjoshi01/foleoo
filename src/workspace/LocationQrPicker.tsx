import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { OrderLocation } from "../../shared/order-locations.js";
import { request, errorMessage } from "../api.js";
import { Dialog, Field } from "../ui/common.js";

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
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState<"add" | "edit" | "retire" | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    void request<OrderLocation[]>(endpoint, "GET", undefined, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setLocations(items);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(err));
      });
    return () => controller.abort();
  }, [endpoint, retry]);
  function open(edit: boolean) {
    setName(edit ? (selected?.name ?? "") : "");
    setError("");
    setMode(edit ? "edit" : "add");
  }
  async function save() {
    if (saving || !mode) return;
    setSaving(true);
    setError("");
    const target = mode === "add" ? endpoint : endpoint + "/" + selected!.id;
    try {
      if (mode === "retire") {
        await request(target, "DELETE");
        setLocations((items) =>
          items?.filter((item) => item.id !== selected!.id),
        );
        onChange(undefined);
      } else {
        const location = await request<OrderLocation>(
          target,
          mode === "add" ? "POST" : "PUT",
          { name: name.trim() },
        );
        setLocations((items) =>
          [
            ...(items ?? []).filter((item) => item.id !== location.id),
            location,
          ].sort((a, b) => a.name.localeCompare(b.name)),
        );
        onChange(location);
      }
      setMode(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="ws-form-section ws-qr-setup">
      <h2>Order Location</h2>
      <Field
        label="Print for"
        hint={
          selected
            ? "Guests who scan this card see this location at checkout."
            : "Guests enter their location at checkout."
        }
      >
        <select
          disabled={!locations}
          value={selected?.id ?? ""}
          onChange={(e) =>
            onChange(locations?.find((item) => item.id === e.target.value))
          }
        >
          <option value="">General Menu</option>
          {locations?.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      {loadError && (
        <p className="form-error" role="alert">
          {loadError}{" "}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      <div className="qr-location-actions">
        <button
          type="button"
          className="button secondary"
          disabled={!locations}
          onClick={() => open(false)}
        >
          Add Location
        </button>
        {selected && (
          <button
            type="button"
            className="button secondary"
            onClick={() => open(true)}
          >
            Edit Location
          </button>
        )}
      </div>
      {mode &&
        createPortal(
          <Dialog
            title={
              mode === "add"
                ? "Add Location"
                : mode === "edit"
                  ? "Edit Location"
                  : "Retire Location?"
            }
            onClose={() => {
              if (!saving) setMode(null);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void save();
              }}
            >
              {mode === "retire" ? (
                <p>
                  Printed cards for {selected?.name} will open the general menu.
                  Guests can enter their location at checkout.
                </p>
              ) : (
                <Field label="Location Name">
                  <input
                    autoFocus
                    required
                    maxLength={40}
                    placeholder="e.g. Cabin 2"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
              )}
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
              <div className="qr-location-actions">
                {mode === "edit" && (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={saving}
                    onClick={() => {
                      setError("");
                      setMode("retire");
                    }}
                  >
                    Retire Location
                  </button>
                )}
                <button
                  className="button primary"
                  disabled={saving || (mode !== "retire" && !name.trim())}
                >
                  {saving
                    ? "Saving…"
                    : mode === "retire"
                      ? "Confirm Retirement"
                      : "Save Location"}
                </button>
              </div>
            </form>
          </Dialog>,
          document.body,
        )}
    </section>
  );
}
