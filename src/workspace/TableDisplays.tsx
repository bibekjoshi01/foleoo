import type { OrderLocation } from "../../shared/order-locations.js";
import { menuUrl } from "../qr.js";
import { useEffect, useId, useRef, useState, lazy, Suspense } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers3,
  LoaderCircle,
  Mail,
  MessageCircle,
  MoveHorizontal,
  RotateCcw,
} from "lucide-react";
import type { Menu } from "../../shared/menu.js";
import { contactEmail } from "../contact.js";
import { makeTableDisplayArtwork } from "./table-display-artwork.js";
import { Dialog, Field } from "../ui/common.js";
import "./table-displays.css";

const displays = [
  {
    id: "single",
    label: "One-Sided",
    title: "A Clear First Impression.",
    description:
      "Your menu in a clear, slanted acrylic holder. A low-profile stand with a folded acrylic foot.",
    detail: "Menu",
    shape: "Slanted Acrylic Display",
    material: "Clear Acrylic",
    specification: "5 × 7 in Insert",
    faces: ["menu"],
  },
  {
    id: "double",
    label: "Two-Sided",
    title: "Both Sides of the Table.",
    description:
      "Clear acrylic in a slotted beech wood base. Your menu on the front and guest Wi-Fi on the back.",
    detail: "Menu + Wi-Fi",
    shape: "Acrylic Display with Wood Base",
    material: "Acrylic + Beech Wood",
    specification: "5 × 7 in Inserts",
    faces: ["menu", "wifi"],
  },
  {
    id: "triple",
    label: "Three-Sided",
    title: "More Ways to Connect.",
    description:
      "Three clear acrylic pockets on a hand-turn swivel base. Menu, Wi-Fi and social QRs, each on its own side.",
    detail: "Menu + Wi-Fi + Social Media",
    shape: "Three-Sided Swivel Display",
    material: "Clear Acrylic · Black Base",
    specification: "Hand-Turn 360° Swivel",
    faces: ["menu", "wifi", "social"],
  },
] as const;

const ProductModel = lazy(() => import("./TableDisplayModel.js"));

export default function TableDisplays({
  menu,
  location,
  onClose,
}: {
  menu: Menu;
  location?: OrderLocation;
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
  const enquirySummary = `Foleoo Table Display Pricing Enquiry\nVenue: ${menu.restaurant.name}${location ? `\nOrder location: ${location.name}\nMenu QR: ${menuUrl(menu, location.id)}` : ""}\nDisplay: ${display.shape}\nQR Faces: ${display.detail}\nQuantity: ${quantity}\n\nPlease share current pricing, print specifications and delivery options.\nThis is a pricing enquiry, not a confirmed order.`;
  const enquirySubject = encodeURIComponent(
    `Table display pricing — ${menu.restaurant.name}`,
  );
  const enquiryBody = encodeURIComponent(enquirySummary);
  const emailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(contactEmail)}&su=${enquirySubject}&body=${enquiryBody}`;
  const whatsappHref = `https://wa.me/9779768068838?text=${enquiryBody}`;

  useEffect(() => {
    let live = true;
    setArtwork(null);
    void makeTableDisplayArtwork(menu, location).then((faces) => {
      if (live) setArtwork(faces);
    });
    return () => {
      live = false;
    };
  }, [menu, location]);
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
                  <Suspense
                    fallback={
                      <span className="td-model-status" role="status">
                        Loading 3D Model…
                      </span>
                    }
                  >
                    <ProductModel
                      variant={display.id}
                      artwork={artwork}
                      rotation={rotation}
                    />
                  </Suspense>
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
              <span>{display.detail}</span>
            </div>
          </div>
        </section>
        <section
          className="td-details"
          aria-label={review ? "Display Enquiry" : "Display Details"}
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
              <span className="td-eyebrow">ENQUIRY SUMMARY</span>
              <h3 ref={reviewHeading} tabIndex={-1}>
                Your Display Selection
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
                {location && (
                  <div>
                    <dt>Order Location</dt>
                    <dd>{location.name}</dd>
                  </div>
                )}
              </dl>
              <div className="td-order-notice">
                <strong>Request current pricing from Foleoo.</strong>
                <p>
                  Your selection opens in a Gmail draft or WhatsApp message.
                  Review and send it yourself; nothing is sent automatically.
                </p>
              </div>
              <div className="td-contact-actions">
                <a
                  className="button primary td-order-button"
                  href={emailHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Email Foleoo about this display selection"
                >
                  <Mail size={17} aria-hidden="true" />
                  Email Foleoo
                </a>
                <a
                  className="button td-order-button td-order-button--whatsapp"
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="WhatsApp Foleoo about this display selection"
                >
                  <MessageCircle size={17} aria-hidden="true" />
                  WhatsApp Foleoo
                </a>
              </div>
              <button
                type="button"
                className="button secondary td-order-button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(enquirySummary);
                    setCopied(true);
                    setCopyError(false);
                  } catch {
                    setCopyError(true);
                  }
                }}
              >
                {copied ? <Check size={17} /> : <Copy size={17} />}
                {copied ? "Enquiry Copied" : "Copy Enquiry Details"}
              </button>
              <span className="sr-only" role="status">
                {copied
                  ? "Enquiry details copied. Email Foleoo to request pricing."
                  : ""}
              </span>
              {copyError && (
                <Field
                  label="Copy Your Enquiry Details"
                  hint="Select this text and copy it into an email."
                >
                  <textarea
                    ref={summary}
                    readOnly
                    value={enquirySummary}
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
              <div className="td-product-specs">
                <span>{display.material}</span>
                <span>{display.specification}</span>
              </div>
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
                  <Mail size={18} />
                  Request Pricing
                  <ArrowRight size={17} />
                </button>
                <p className="td-order-hint">
                  Ask about pricing, print options, and delivery.
                </p>
              </form>
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}
