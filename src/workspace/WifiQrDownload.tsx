import { useEffect, useState } from "react";
import { Download, Eye, LoaderCircle, Wifi } from "lucide-react";
import type { QrDesign, Restaurant } from "../../shared/menu.js";
import { qrTemplates } from "../../shared/qr-templates.js";
import { downloadQrCard, makeWifiPrintSvg } from "../qr.js";
import { Dialog } from "../ui/common.js";
import type { Notify } from "./types.js";

export default function WifiQrDownload({
  restaurant,
  design,
  venueId,
  notify,
}: {
  restaurant: Restaurant;
  design: QrDesign;
  venueId: string;
  notify: Notify;
}) {
  const [preview, setPreview] = useState(false);
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const style = qrTemplates.find(({ id }) => id === design.template)!;

  useEffect(() => {
    if (!preview) return;
    let active = true;
    setSvg("");
    setError("");
    void makeWifiPrintSvg(restaurant, design)
      .then((content) => {
        if (active) setSvg(content);
      })
      .catch(() => {
        if (active)
          setError("Unable to generate your Wi-Fi QR. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [preview, restaurant, design]);

  async function download(format: "png" | "svg") {
    setExporting(true);
    try {
      const content = await makeWifiPrintSvg(restaurant, design);
      await downloadQrCard(content, `foleoo-wifi-${venueId}`, format);
      notify(`Wi-Fi QR ${format.toUpperCase()} downloaded.`);
    } catch {
      notify("Unable to download your Wi-Fi QR. Please try again.", "error");
    } finally {
      setExporting(false);
    }
  }

  const downloadButton = (label: string) => (
    <button
      type="button"
      className="button primary"
      disabled={exporting}
      onClick={() => void download("png")}
    >
      {exporting ? (
        <LoaderCircle size={17} className="spin" aria-hidden="true" />
      ) : (
        <Download size={17} aria-hidden="true" />
      )}
      {label}
    </button>
  );

  return (
    <>
      <div className="ws-wifi-qr">
        <div className="ws-wifi-qr-copy">
          <Wifi size={20} aria-hidden="true" />
          <div>
            <h3>Connect with a Scan</h3>
            <p>Uses the details above and your saved menu QR style.</p>
          </div>
        </div>
        <div className="ws-wifi-qr-actions">
          <button
            type="button"
            className="button secondary"
            onClick={() => setPreview(true)}
          >
            <Eye size={17} aria-hidden="true" />
            Preview
          </button>
          {downloadButton("Download Wi-Fi QR")}
        </div>
      </div>
      {preview && (
        <Dialog title="Wi-Fi QR" onClose={() => setPreview(false)}>
          <div className="ws-qr-preview ws-wifi-qr-preview">
            <header>
              <span>
                <Wifi size={16} aria-hidden="true" />
                Print Preview
              </span>
              <span className="ws-qr-size">100 × 140 mm</span>
            </header>
            <div className="ws-qr-stage">
              {svg ? (
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                  alt={`${style.name} Wi-Fi QR card for ${restaurant.name}`}
                  width={400}
                  height={560}
                />
              ) : (
                !error && (
                  <LoaderCircle
                    className="spin"
                    size={28}
                    aria-label="Generating Wi-Fi QR"
                  />
                )
              )}
            </div>
            <div className="ws-qr-design-caption">
              <strong>{style.name}</strong>
              <span>Guest Wi-Fi · Portrait</span>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="ws-qr-downloads">
              {downloadButton("Download PNG")}
              <button
                type="button"
                className="button secondary"
                disabled={exporting || !svg}
                onClick={() => void download("svg")}
              >
                SVG
              </button>
            </div>
            <p className="ws-field-hint">
              Download a new card if your Wi-Fi details change.
            </p>
          </div>
        </Dialog>
      )}
    </>
  );
}
