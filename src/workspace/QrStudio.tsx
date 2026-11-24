import { useEffect, useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  Info,
  LoaderCircle,
  Printer,
  ScanLine,
} from "lucide-react";
import type { QrDesign } from "../../shared/menu.js";
import { qrTemplates } from "../../shared/qr-templates.js";
import { makePrintSvg, menuUrl, download } from "../qr.js";
import { CopyLink, Field } from "../ui/common.js";
import type { EditorProps } from "./types.js";

export default function QrStudio({
  menu,
  save,
  notify,
  onDirtyChange,
  published,
  onGoMenu,
}: EditorProps & { published: boolean; onGoMenu: () => void }) {
  const [design, setDesign] = useState(menu.qr);
  const [previews, setPreviews] = useState<
    Partial<Record<QrDesign["template"], string>>
  >({});
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(design) !== JSON.stringify(menu.qr);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    let active = true;
    void Promise.all(
      qrTemplates.map(
        async ({ id }) =>
          [id, await makePrintSvg(menu, { ...design, template: id })] as const,
      ),
    )
      .then((values) => {
        if (active) {
          setPreviews(Object.fromEntries(values));
          setError("");
        }
      })
      .catch(() => {
        if (active)
          setError("Unable to generate this QR code. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [menu, design]);
  const svg = previews[design.template] || "";
  const selectedTemplate = qrTemplates.find(
    ({ id }) => id === design.template,
  )!;
  const set = <K extends keyof QrDesign>(key: K, value: QrDesign[K]) =>
    setDesign((current) => ({ ...current, [key]: value }));
  const url = menuUrl(menu);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(url).hostname,
  );
  async function exportDesign(format: "svg" | "png") {
    setExporting(true);
    try {
      const content = await makePrintSvg(menu, design);
      if (format === "svg")
        download(content, `foleoo-${menu.id}.svg`, "image/svg+xml");
      else {
        const objectUrl = URL.createObjectURL(
          new Blob([content], { type: "image/svg+xml" }),
        );
        try {
          const image = new Image();
          await new Promise<void>((resolve, reject) => {
            image.onload = () => resolve();
            image.onerror = reject;
            image.src = objectUrl;
          });
          const canvas = document.createElement("canvas");
          canvas.width = 1600;
          canvas.height = 2240;
          const context = canvas.getContext("2d");
          if (!context) throw new Error();
          context.drawImage(image, 0, 0, 1600, 2240);
          const link = document.createElement("a");
          link.href = canvas.toDataURL("image/png");
          link.download = `foleoo-${menu.id}.png`;
          link.click();
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
      notify(`${format.toUpperCase()} downloaded.`);
    } catch {
      notify("Unable to download the QR design. Please try again.", "error");
    } finally {
      setExporting(false);
    }
  }
  async function print() {
    const popup = window.open("", "_blank", "width=650,height=850");
    if (!popup)
      return notify("Allow pop-ups to open the print preview.", "error");
    try {
      const content = await makePrintSvg(menu, design);
      const objectUrl = URL.createObjectURL(
        new Blob([content], { type: "image/svg+xml" }),
      );
      popup.document.title = `${menu.restaurant.name} — Menu QR`;
      const style = popup.document.createElement("style");
      style.textContent =
        "@page{size:A5;margin:12mm}body{margin:0;display:flex;justify-content:center}img{width:100mm;height:140mm;object-fit:contain}";
      popup.document.head.append(style);
      const image = popup.document.createElement("img");
      image.alt = "Printable menu QR";
      image.onload = () => {
        popup.focus();
        popup.print();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
      };
      image.src = objectUrl;
      popup.document.body.append(image);
    } catch {
      popup.close();
      notify("Unable to open print preview. Please try again.", "error");
    }
  }
  return (
    <>
      <div className="ws-page-heading">
        <div>
          <h1>QR Code</h1>
          <p>Design the card customers scan to open your menu.</p>
        </div>
        {published && (
          <a
            href={`/m/${menu.id}`}
            className="button secondary"
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={16} />
            Open Guest Menu
          </a>
        )}
      </div>
      {!published && (
        <div className="ws-notice">
          <Info size={19} />
          <div>
            <strong>Publish Your Menu First</strong>
            <p>
              The QR will open your published menu. Add your items and publish
              before downloading.
            </p>
          </div>
          <button className="button secondary" onClick={onGoMenu}>
            Go to Menu
          </button>
        </div>
      )}
      <div className="ws-qr-layout">
        <form
          className="ws-panel ws-qr-controls"
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            const result = await save({ ...menu, qr: design });
            if (result.ok) notify("QR design saved.");
            else notify(result.message, "error");
            setSaving(false);
          }}
        >
          <fieldset className="ui-form-fields" disabled={saving || exporting}>
            <legend className="sr-only">QR Design</legend>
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
              <h2>Text</h2>
              <Field label="Heading">
                <input
                  value={design.heading}
                  maxLength={60}
                  onChange={(event) => set("heading", event.target.value)}
                />
              </Field>
              <Field label="Supporting Text">
                <input
                  value={design.subtitle}
                  maxLength={100}
                  onChange={(event) => set("subtitle", event.target.value)}
                />
              </Field>
            </section>
            <section className="ws-form-section">
              <h2>Print Colour</h2>
              <div className="ws-color-options">
                {[
                  { value: "#243e37", name: "Forest" },
                  { value: "#243c55", name: "Navy" },
                  { value: "#994e3d", name: "Terracotta" },
                  { value: "#3f3458", name: "Plum" },
                  { value: "#252525", name: "Charcoal" },
                ].map((color) => (
                  <button
                    type="button"
                    key={color.value}
                    style={{ backgroundColor: color.value }}
                    aria-label={color.name}
                    aria-pressed={design.color === color.value}
                    className={
                      design.color === color.value ? "is-selected" : ""
                    }
                    onClick={() => set("color", color.value)}
                  >
                    {design.color === color.value && <Check size={18} />}
                  </button>
                ))}
              </div>
            </section>
            <button
              className="button primary ws-save-design"
              disabled={!dirty || saving}
            >
              {saving ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Check size={17} />
              )}
              Save Design
            </button>
          </fieldset>
        </form>
        <section className="ws-qr-preview" aria-label="Printable QR Preview">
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
                alt={`${selectedTemplate.name} menu QR card for ${menu.restaurant.name}`}
                width={400}
                height={560}
              />
            ) : (
              <LoaderCircle className="spin" size={28} />
            )}
          </div>
          <div className="ws-qr-design-caption">
            <strong>{selectedTemplate.name}</strong>
            <span>Table Card · Portrait</span>
          </div>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="ws-qr-downloads">
            <button
              className="button primary"
              disabled={!published || exporting || !svg}
              onClick={() => void exportDesign("png")}
            >
              {exporting ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Download size={17} />
              )}
              Download PNG
            </button>
            <button
              className="button secondary"
              disabled={!published || exporting || !svg}
              onClick={() => void exportDesign("svg")}
            >
              SVG
            </button>
            <button
              className="button secondary"
              disabled={!published || exporting || !svg}
              onClick={() => void print()}
            >
              <Printer size={17} />
              Print
            </button>
          </div>
          <p className="ws-field-hint">
            PNG: high-resolution image. SVG: scalable vector artwork.
          </p>
        </section>
      </div>
      <section className="ws-panel ws-permanent-link">
        <h2>Guest Menu Link</h2>
        <p>Menu updates keep this link and your printed QR unchanged.</p>
        <CopyLink value={url} />
      </section>
      {local && (
        <div className="ws-notice ws-notice--local">
          <Info size={19} />
          <div>
            <strong>Local Preview</strong>
            <p>
              This address works on this laptop. Use a public menu address
              before printing QR cards for customers.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
