import { useEffect, useId, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import type { Currency, Restaurant } from "../../shared/menu.js";
import { Field } from "../ui/common.js";
import type { EditorProps } from "./types.js";

export default function VenueSettings({
  menu,
  save,
  notify,
  onDirtyChange,
}: EditorProps) {
  const formId = useId();
  const [form, setForm] = useState(menu.restaurant);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(form) !== JSON.stringify(menu.restaurant);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const set = <K extends keyof Restaurant>(key: K, value: Restaurant[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  return (
    <>
      <div className="ws-page-heading ws-settings-heading">
        <div>
          <h1>Venue Details</h1>
          <p>Information shown on your guest menu.</p>
        </div>
        <button
          type="submit"
          form={formId}
          className="button primary"
          disabled={!dirty || busy}
        >
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : (
            <Check size={17} />
          )}
          {busy ? "Saving…" : dirty ? "Save Details" : "Saved"}
        </button>
      </div>
      <form
        id={formId}
        className="ws-settings-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          setBusy(true);
          const normalized = { ...form, name: form.name.trim() };
          const result = await save({
            ...menu,
            restaurant: normalized,
          });
          if (result.ok) {
            setForm(normalized);
            notify("Venue details saved to draft.");
          } else setError(result.message);
          setBusy(false);
        }}
      >
        <fieldset className="ui-form-fields ws-settings-grid" disabled={busy}>
          <legend className="sr-only">Venue Details</legend>
          <section className="ws-panel ws-settings-section">
            <header>
              <h2>Business Details</h2>
              <p>Use the name customers recognise.</p>
            </header>
            <Field label="Venue Name">
              <input
                autoComplete="organization"
                required
                value={form.name}
                maxLength={80}
                onChange={(event) => set("name", event.target.value)}
              />
            </Field>
            <Field label="Tagline (Optional)">
              <input
                maxLength={160}
                value={form.tagline}
                onChange={(event) => set("tagline", event.target.value)}
                placeholder="A short description of your business"
              />
            </Field>
            <Field label="About Your Venue (Optional)">
              <textarea
                rows={3}
                maxLength={500}
                value={form.description}
                onChange={(event) => set("description", event.target.value)}
              />
            </Field>
            <div className="form-row">
              <Field label="Address (Optional)">
                <input
                  autoComplete="street-address"
                  maxLength={200}
                  value={form.address}
                  onChange={(event) => set("address", event.target.value)}
                />
              </Field>
              <Field label="Opening Hours (Optional)">
                <input
                  maxLength={160}
                  value={form.hours}
                  onChange={(event) => set("hours", event.target.value)}
                  placeholder="e.g. Mon–Sat, 8 AM–8 PM"
                />
              </Field>
            </div>
            <div className="form-row ws-contact-row">
              <Field label="Contact Number (Optional)">
                <input
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                  value={form.contactNumber}
                  onChange={(event) => set("contactNumber", event.target.value)}
                  placeholder="e.g. +977 1 555 0123"
                />
              </Field>
              <Field
                label="Website (Optional)"
                hint="Use a full https:// link."
              >
                <input
                  type="url"
                  autoComplete="url"
                  maxLength={2048}
                  value={form.website}
                  onChange={(event) => set("website", event.target.value)}
                  placeholder="https://yourcafe.com"
                />
              </Field>
            </div>
          </section>
          <section className="ws-panel ws-settings-section">
            <header>
              <h2>Menu Appearance</h2>
            </header>
            <div className="ws-appearance-fields">
              <Field
                label="Currency"
                hint="Prices are not converted when the currency changes."
              >
                <select
                  value={form.currency}
                  onChange={(event) =>
                    set("currency", event.target.value as Currency)
                  }
                >
                  <option value="NPR">Nepalese rupee (NPR)</option>
                  <option value="INR">Indian rupee (INR)</option>
                  <option value="USD">US dollar (USD)</option>
                  <option value="EUR">Euro (EUR)</option>
                  <option value="GBP">British pound (GBP)</option>
                </select>
              </Field>
              <Field
                label="Accent Colour"
                hint="Used for category buttons on the guest menu."
              >
                <span className="ws-accent-field">
                  <input
                    type="color"
                    value={form.accent}
                    onChange={(event) => set("accent", event.target.value)}
                    aria-label="Menu Accent Colour"
                  />
                  <span>{form.accent}</span>
                </span>
              </Field>
            </div>
          </section>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </form>
    </>
  );
}
