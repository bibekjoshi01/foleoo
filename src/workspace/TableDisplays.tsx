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
  RotateCcw,
  ShoppingBag,
} from "lucide-react";
import type { Menu } from "../../shared/menu.js";
import { makePrintSvg } from "../qr.js";
import { Dialog, Field } from "../ui/common.js";
import "./table-displays.css";

const displays = [
  {
    id: "single",
    label: "One-Sided",
    title: "A Clear First Impression.",
    description:
      "One printed face. A simple display for tables or counters where customers approach from one direction.",
    detail: "1 printed face",
    shape: "Single-Face Display",
    faces: 1,
  },
  {
    id: "double",
    label: "Two-Sided",
    title: "Both Sides of the Table.",
    description:
      "Two printed faces in a tent-style display. Keep your QR visible to customers sitting opposite each other.",
    detail: "2 printed faces",
    shape: "Two-Sided Table Tent",
    faces: 2,
  },
  {
    id: "triple",
    label: "Three-Sided",
    title: "More Ways to Connect.",
    description:
      "Three printed faces in a triangular display. Give customers around the table a side to scan.",
    detail: "3 printed faces",
    shape: "Three-Sided Table Display",
    faces: 3,
  },
] as const;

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
  const [artwork, setArtwork] = useState("");
  const [artworkError, setArtworkError] = useState(false);
  const [rotation, setRotation] = useState(-24);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const summary = useRef<HTMLTextAreaElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const display = displays[selected]!;
  const validQuantity =
    /^\d+$/.test(quantity) && Number(quantity) >= 1 && Number(quantity) <= 500;
  const orderSummary = `Foleoo Table Display Enquiry\nVenue: ${menu.restaurant.name}\nDisplay: ${display.shape}\nQuantity: ${quantity}\n\nPlease share pricing, print specifications and delivery options.\nThis is an enquiry, not a confirmed order.`;

  useEffect(() => {
    let live = true;
    void makePrintSvg(menu, menu.qr)
      .then((svg) => {
        if (live)
          setArtwork(
            `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
          );
      })
      .catch(() => {
        if (live) setArtworkError(true);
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
                  aria-label={`${display.shape} 3D preview. Drag horizontally or use Left and Right arrow keys to rotate.`}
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
                    {Array.from({ length: display.faces }, (_, index) => (
                      <div
                        key={`${display.id}-${index}`}
                        className={`td-face td-face--${index}`}
                      >
                        <div className="td-face-back" />
                        <div className="td-face-print">
                          <img
                            src={artwork}
                            alt=""
                            draggable={false}
                            width={400}
                            height={560}
                          />
                        </div>
                      </div>
                    ))}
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
                  {artworkError ? (
                    <p>
                      Preview unavailable. Your display selection is still
                      available.
                    </p>
                  ) : (
                    <LoaderCircle
                      className="spin"
                      size={25}
                      aria-label="Loading Display Preview"
                    />
                  )}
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
          <p className="td-artwork-note">
            Preview uses your saved menu design. Final artwork and
            specifications are confirmed before printing.
          </p>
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
                  Menu, Wi-Fi or social QR options.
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
                  className="button primary td-order-button"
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
              <div className="td-free-note">
                <span className="td-free-icon">
                  <Check size={16} aria-hidden="true" />
                </span>
                <div>
                  <strong>The Software Stays Free</strong>
                  <p>
                    Printed displays are optional. You can always download and
                    print your QR cards yourself.
                  </p>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}
