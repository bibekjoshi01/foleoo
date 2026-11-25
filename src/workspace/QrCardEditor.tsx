import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Download,
  ExternalLink,
  LoaderCircle,
  Pipette,
  Printer,
  ScanLine,
} from "lucide-react";
import type { QrDesign } from "../../shared/menu.js";
import { qrTemplates } from "../../shared/qr-templates.js";
import { downloadQrCard, qrPrintInk } from "../qr.js";
import { Field } from "../ui/common.js";
import type { Notify, SaveResult } from "./types.js";

const printColours = [
  { value: "#243e37", name: "Forest" },
  { value: "#243c55", name: "Navy" },
  { value: "#994e3d", name: "Terracotta" },
  { value: "#3f3458", name: "Plum" },
  { value: "#252525", name: "Charcoal" },
];

export default function QrCardEditor({
  active,
  saveTarget,
  guestMenuUrl,
  design,
  onChange,
  generate,
  onSave,
  dirty,
  canGenerate = true,
  canExport = true,
  emptyText,
  venueName,
  filename,
  label,
  notify,
  children,
}: {
  active: boolean;
  saveTarget: HTMLDivElement | null;
  guestMenuUrl?: string;
  design: QrDesign;
  onChange: (design: QrDesign) => void;
  generate: (design: QrDesign) => Promise<string>;
  onSave: () => Promise<SaveResult>;
  dirty: boolean;
  canGenerate?: boolean;
  canExport?: boolean;
  emptyText: string;
  venueName: string;
  filename: string;
  label: string;
  notify: Notify;
  children?: ReactNode;
}) {
  const formId = useId();
  const [previews, setPreviews] = useState<
    Partial<Record<QrDesign["template"], string>>
  >({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saveError, setSaveError] = useState("");
  useEffect(() => {
    if (!active) return;
    let live = true;
    setPreviews({});
    setError("");
    if (canGenerate) {
      void Promise.all(
        qrTemplates.map(
          async ({ id }) =>
            [id, await generate({ ...design, template: id })] as const,
        ),
      )
        .then((values) => {
          if (live) setPreviews(Object.fromEntries(values));
        })
        .catch(() => {
          if (live)
            setError(
              "Unable to generate this QR. Check the details and try again.",
            );
        });
    }
    return () => {
      live = false;
    };
  }, [active, design, generate, canGenerate]);
  const svg = previews[design.template];
  const ready = canGenerate && canExport && Boolean(svg) && !error;
  const selected = qrTemplates.find(({ id }) => id === design.template)!;
  const set = <K extends keyof QrDesign>(key: K, value: QrDesign[K]) =>
    onChange({ ...design, [key]: value });
  async function exportCard(format: "png" | "svg") {
    if (!ready) return;
    setExporting(true);
    try {
      await downloadQrCard(await generate(design), filename, format);
      notify(`${label} QR ${format.toUpperCase()} downloaded.`);
    } catch {
      notify("Unable to download this QR. Please try again.", "error");
    } finally {
      setExporting(false);
    }
  }
  async function print() {
    if (!ready) return;
    const popup = window.open("", "_blank", "width=650,height=850");
    if (!popup)
      return notify("Allow pop-ups to open the print preview.", "error");
    let objectUrl = "";
    try {
      objectUrl = URL.createObjectURL(
        new Blob([await generate(design)], { type: "image/svg+xml" }),
      );
      popup.document.title = `${venueName} — ${label} QR`;
      const style = popup.document.createElement("style");
      style.textContent =
        "@page{size:A5;margin:12mm}body{margin:0;display:flex;justify-content:center}img{width:100mm;height:140mm;object-fit:contain}";
      popup.document.head.append(style);
      const image = popup.document.createElement("img");
      image.alt = `Printable ${label} QR`;
      image.onload = () => {
        popup.focus();
        popup.print();
      };
      image.onerror = () => {
        popup.close();
        notify("Unable to load the print artwork.", "error");
      };
      image.src = objectUrl;
      popup.document.body.append(image);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      popup.close();
      notify("Unable to open print preview. Please try again.", "error");
    }
  }
  return (
    <div className="ws-qr-layout">
      {active &&
        saveTarget &&
        createPortal(
          <button
            type="submit"
            form={formId}
            className="button primary"
            disabled={!dirty || saving || exporting}
          >
            {saving ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Check size={17} />
            )}
            {saving ? "Saving…" : dirty ? "Save Changes" : "Saved"}
          </button>,
          saveTarget,
        )}
      <form
        id={formId}
        className="ws-panel ws-qr-controls"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setSaveError("");
          try {
            const result = await onSave();
            if (result.ok) notify(`${label} QR saved.`);
            else setSaveError(result.message);
          } catch {
            setSaveError("Unable to save. Please try again.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <fieldset className="ui-form-fields" disabled={saving || exporting}>
          <legend className="sr-only">{label} QR Design</legend>
          {children}
          <section className="ws-form-section">
            <h2>Choose a Style</h2>
            <div className="ws-qr-templates">
              {qrTemplates.map((template) => (
                <button
                  type="button"
                  key={template.id}
                  className={`ws-qr-template${design.template === template.id ? " is-selected" : ""}`}
                  aria-label={`${template.name} Style`}
                  aria-pressed={design.template === template.id}
                  onClick={() => set("template", template.id)}
                >
                  <span className="ws-qr-mini" aria-hidden="true">
                    {previews[template.id] ? (
                      <img
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(previews[template.id]!)}`}
                        alt=""
                        width={400}
                        height={560}
                      />
                    ) : (
                      <ScanLine size={28} />
                    )}
                  </span>
                  <strong>{template.name}</strong>
                  <small>{template.description}</small>
                  {design.template === template.id && (
                    <Check className="ws-template-check" size={15} />
                  )}
                </button>
              ))}
            </div>
          </section>
          <section className="ws-form-section">
            <h2>Card Text</h2>
            <Field label="Heading">
              <input
                value={design.heading}
                maxLength={60}
                onChange={(e) => set("heading", e.target.value)}
              />
            </Field>
            <Field label="Supporting Text">
              <input
                value={design.subtitle}
                maxLength={100}
                onChange={(e) => set("subtitle", e.target.value)}
              />
            </Field>
          </section>
          <section className="ws-form-section">
            <h2>Print Colour</h2>
            <div className="ws-color-options">
              {printColours.map(({ value, name }) => (
                <button
                  type="button"
                  key={value}
                  style={{ backgroundColor: value }}
                  aria-label={name}
                  aria-pressed={design.color === value}
                  className={design.color === value ? "is-selected" : ""}
                  onClick={() => set("color", value)}
                >
                  {design.color === value && <Check size={18} />}
                </button>
              ))}
              <label
                className={`ws-custom-colour${printColours.some(({ value }) => value === design.color.toLowerCase()) ? "" : " is-selected"}`}
              >
                <span
                  className="ws-custom-colour-swatch"
                  style={{ backgroundColor: design.color }}
                />
                <Pipette size={15} aria-hidden="true" />
                Custom
                <input
                  type="color"
                  aria-label="Custom Print Colour"
                  value={design.color}
                  onChange={(event) => set("color", event.target.value)}
                  aria-describedby={
                    qrPrintInk(design.color) !== design.color.toLowerCase()
                      ? `${formId}-colour-hint`
                      : undefined
                  }
                />
              </label>
            </div>
            {qrPrintInk(design.color) !== design.color.toLowerCase() && (
              <p className="ws-field-hint" id={`${formId}-colour-hint`}>
                Light colours use a darker QR for reliable scanning.
              </p>
            )}
          </section>
          {saveError && (
            <p className="form-error" role="alert">
              {saveError}
            </p>
          )}
        </fieldset>
      </form>
      <section className="ws-qr-preview" aria-label={`${label} Print Preview`}>
        <header>
          <span>
            <ScanLine size={16} aria-hidden="true" />
            Print Preview
          </span>
          <span className="ws-qr-size">100 × 140 mm</span>
        </header>
        <div className="ws-qr-stage">
          {svg ? (
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
              alt={`${selected.name} ${label} QR card for ${venueName}`}
              width={400}
              height={560}
            />
          ) : canGenerate && !error ? (
            <LoaderCircle
              className="spin"
              size={28}
              aria-label="Generating QR preview"
            />
          ) : (
            <div className="ws-qr-empty">
              <ScanLine size={36} aria-hidden="true" />
              <p>{error || emptyText}</p>
            </div>
          )}
        </div>
        <div className="ws-qr-design-caption">
          <strong>{selected.name}</strong>
          <span>{label} · Portrait</span>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="ws-qr-downloads">
          <button
            type="button"
            className="button primary"
            disabled={!ready || exporting}
            onClick={() => void exportCard("png")}
          >
            {exporting ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Download size={17} />
            )}
            Download PNG
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={!ready || exporting}
            onClick={() => void exportCard("svg")}
          >
            SVG
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={!ready || exporting}
            onClick={() => void print()}
          >
            <Printer size={17} />
            Print
          </button>
          {guestMenuUrl && (
            <a
              href={guestMenuUrl}
              className="button secondary"
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={16} />
              Open Guest Menu
            </a>
          )}
        </div>
        <p className="ws-field-hint">
          PNG: high-resolution image. SVG: scalable vector artwork.
        </p>
      </section>
    </div>
  );
}
