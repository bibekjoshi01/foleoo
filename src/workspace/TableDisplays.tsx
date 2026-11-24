import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers3,
  LoaderCircle,
  MoveHorizontal,
  QrCode,
  RotateCcw,
  Share2,
  ShoppingBag,
  Wifi,
} from "lucide-react";
import type { Menu } from "../../shared/menu.js";
import {
  makeTableDisplayArtwork,
  type DisplayFaceKind,
} from "./table-display-artwork.js";
import { Dialog, Field } from "../ui/common.js";
import "./table-displays.css";

const displays = [
  {
    id: "single",
    label: "One-Sided",
    title: "A Clear First Impression.",
    description:
      "Your menu QR on one printed face. A simple display for tables and counters.",
    detail: "Menu",
    shape: "Single-Face Display",
    faces: ["menu"],
  },
  {
    id: "double",
    label: "Two-Sided",
    title: "Both Sides of the Table.",
    description:
      "Your menu on one side, guest Wi-Fi on the other. Two useful QRs in one table display.",
    detail: "Menu + Wi-Fi",
    shape: "Two-Sided Table Tent",
    faces: ["menu", "wifi"],
  },
  {
    id: "triple",
    label: "Three-Sided",
    title: "More Ways to Connect.",
    description:
      "Your menu, guest Wi-Fi and social page, each on its own side. Everything customers need in one display.",
    detail: "Menu + Wi-Fi + Social Media",
    shape: "Three-Sided Table Display",
    faces: ["menu", "wifi", "social"],
  },
] as const;

const faceIcons = { menu: QrCode, wifi: Wifi, social: Share2 };

export default function TableDisplays({
  menu,
  onClose,
}: {
  menu: Menu;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(1);
  const [quantity, setQuantity] = useState("10");
  const [review, setReview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [artwork, setArtwork] = useState<Awaited<
    ReturnType<typeof makeTableDisplayArtwork>
  > | null>(null);
  const [rotation, setRotation] = useState(-24);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const summary = useRef<HTMLTextAreaElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const display = displays[selected]!;
  const validQuantity =
    /^\d+$/.test(quantity) && Number(quantity) >= 1 && Number(quantity) <= 500;
  const orderSummary = `Foleoo Table Display Enquiry\nVenue: ${menu.restaurant.name}\nDisplay: ${display.shape}\nQR Faces: ${display.detail}\nQuantity: ${quantity}\n\nPlease share pricing, print specifications and delivery options.\nThis is an enquiry, not a confirmed order.`;

  useEffect(() => {
    let live = true;
    setArtwork(null);
    void makeTableDisplayArtwork(menu).then((faces) => {
      if (live) setArtwork(faces);
    });
    return () => {
      live = false;
    };
  }, [menu]);
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  useEffect(() => {
    if (copyError) summary.current?.focus();
  }, [copyError]);
  function choose(index: number) {
    setSelected(index);
    setRotation(index === 2 ? -60 : -24);
    setReview(false);
    setCopied(false);
    setCopyError(false);
  }
  return (
    <Dialog
      title="Table Displays"
      description="Free menu software. Printed displays, when you need them."
      onClose={onClose}
      wide
    >
      <div className="td-layout">
        <section className="td-preview" aria-label="Choose Your Display">
          <div className="td-tabs" role="tablist" aria-label="Printed Sides">
            {displays.map((option, index) => (
              <button
                type="button"
                role="tab"
                key={option.id}
                id={`${id}-${option.id}-tab`}
                aria-controls={`${id}-model`}
                aria-selected={selected === index}
                tabIndex={selected === index ? 0 : -1}
                ref={(button) => {
                  tabs.current[index] = button;
                }}
                onClick={() => choose(index)}
                onKeyDown={(event) => {
                  const next =
                    event.key === "ArrowRight"
                      ? (index + 1) % displays.length
                      : event.key === "ArrowLeft"
                        ? (index + displays.length - 1) % displays.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? displays.length - 1
                            : null;
                  if (next === null) return;
                  event.preventDefault();
                  choose(next);
                  tabs.current[next]?.focus();
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`${id}-model`}
            aria-labelledby={`${id}-${display.id}-tab`}
          >
            <div className="td-stage">
              <span className="td-preview-label">
                <Layers3 size={14} aria-hidden="true" />
                3D Preview
              </span>
              <div className="td-ground" aria-hidden="true" />
              {artwork ? (
                <div
                  className="td-interaction"
                  role="group"
                  tabIndex={0}
                  aria-label={`${display.shape}: ${display.detail}. Drag horizontally or use Left and Right arrow keys to rotate.`}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                      return;
                    event.preventDefault();
                    setRotation(
                      (value) => value + (event.key === "ArrowLeft" ? -20 : 20),
                    );
                  }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    drag.current = { x: event.clientX, angle: rotation };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    if (drag.current)
                      setRotation(
                        drag.current.angle +
                          (event.clientX - drag.current.x) * 0.65,
                      );
                  }}
                  onPointerUp={() => {
                    drag.current = null;
                  }}
                  onPointerCancel={() => {
                    drag.current = null;
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                  }}
                >
                  <div
                    className={`td-model td-model--${display.id}`}
                    style={
                      { "--td-rotation": `${rotation}deg` } as CSSProperties
                    }
                    aria-hidden="true"
                  >
                    {display.faces.map((kind: DisplayFaceKind, index) => {
                      const face = artwork[kind];
                      const FaceIcon = faceIcons[kind];
                      return (
                        <div
                          key={`${display.id}-${index}`}
                          className={`td-face td-face--${index}`}
                        >
                          <div className="td-face-back" />
                          <div className="td-face-print">
                            {face.svg ? (
                              <img
                                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(face.svg)}`}
                                alt=""
                                draggable={false}
                                width={400}
                                height={560}
                              />
                            ) : (
                              <div className="td-face-placeholder">
                                <strong>{menu.restaurant.name}</strong>
                                <FaceIcon size={36} />
                                <b>{face.label}</b>
                                <span>{face.unavailable}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {display.id === "single" && (
                      <>
                        <div className="td-support" />
                        <div className="td-base" />
                      </>
                    )}
                    {display.id === "triple" && <div className="td-top" />}
                  </div>
                </div>
              ) : (
                <div className="td-loading" role="status">
                  <LoaderCircle
                    className="spin"
                    size={25}
                    aria-label="Loading Display Preview"
                  />
                </div>
              )}
              <div className="td-rotate-controls">
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Rotate Display Left"
                  onClick={() => setRotation((value) => value - 30)}
                >
                  <ChevronLeft size={18} />
                </button>
                <span>
                  <MoveHorizontal size={14} aria-hidden="true" /> Drag to Rotate
                </span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Rotate Display Right"
                  onClick={() => setRotation((value) => value + 30)}
                >
                  <ChevronRight size={18} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Reset Display View"
                  onClick={() => setRotation(selected === 2 ? -60 : -24)}
                >
                  <RotateCcw size={15} />
                </button>
              </div>
            </div>
            <div className="td-model-caption">
              <strong>{display.shape}</strong>
              <span>{display.detail} · Illustrative Model</span>
            </div>
          </div>
        </section>
        <section
          className="td-details"
          aria-label={review ? "Order Selection" : "Display Details"}
        >
          {review ? (
            <>
              <button
                type="button"
                className="td-back"
                onClick={() => {
                  setReview(false);
                  setCopied(false);
                  setCopyError(false);
                }}
              >
                <ArrowLeft size={15} />
                Back to Display Details
              </button>
              <span className="td-eyebrow">ORDER PREVIEW</span>
              <h3 ref={reviewHeading} tabIndex={-1}>
                Your Table Displays
              </h3>
              <dl className="td-order-summary">
                <div>
                  <dt>Display</dt>
                  <dd>{display.label}</dd>
                </div>
                <div>
                  <dt>QR Faces</dt>
                  <dd>{display.detail}</dd>
                </div>
                <div>
                  <dt>Quantity</dt>
                  <dd>
                    {quantity} {Number(quantity) === 1 ? "display" : "displays"}
                  </dd>
                </div>
                <div>
                  <dt>Venue</dt>
                  <dd>{menu.restaurant.name}</dd>
                </div>
              </dl>
              <div className="td-order-notice">
                <strong>Ordering is coming soon.</strong>
                <p>
                  No order has been placed. You can copy your selection for a
                  future enquiry.
                </p>
              </div>
              <button
                type="button"
                className="button primary td-order-button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(orderSummary);
                    setCopied(true);
                    setCopyError(false);
                  } catch {
                    setCopyError(true);
                  }
                }}
              >
                {copied ? <Check size={17} /> : <Copy size={17} />}
                {copied ? "Selection Copied" : "Copy Order Selection"}
              </button>
              <span className="sr-only" role="status">
                {copied
                  ? "Order selection copied. No order has been submitted."
                  : ""}
              </span>
              {copyError && (
                <Field
                  label="Copy Your Selection"
                  hint="Select this text and copy it."
                >
                  <textarea
                    ref={summary}
                    readOnly
                    value={orderSummary}
                    rows={7}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </Field>
              )}
            </>
          ) : (
            <>
              <span className="td-eyebrow">MADE FOR YOUR TABLES</span>
              <h3>{display.title}</h3>
              <p className="td-description">{display.description}</p>
              <ul className="td-benefits">
                <li>
                  <Check size={17} aria-hidden="true" />
                  Your venue. Your QR design.
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  {display.detail}
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  Menu edits keep your printed menu QR unchanged.
                </li>
              </ul>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (validQuantity) setReview(true);
                }}
              >
                <Field label="Number of Displays">
                  <input
                    className="td-quantity"
                    type="number"
                    min={1}
                    max={500}
                    step={1}
                    required
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                  />
                </Field>
                <button
                  type="submit"
                  className="button primary td-order-button td-order-button--spread"
                  disabled={!validQuantity}
                >
                  <ShoppingBag size={18} />
                  Order Now
                  <ArrowRight size={17} />
                </button>
                <p className="td-order-hint">
                  Preview your selection. Ordering and pricing are coming soon.
                </p>
              </form>
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}
