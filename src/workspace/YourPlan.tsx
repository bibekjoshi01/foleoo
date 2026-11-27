import { useEffect, useState } from "react";
import {
  Check,
  Crown,
  Image as ImageIcon,
  LoaderCircle,
  Store,
  Mail,
} from "lucide-react";
import type { AccountPlanResponse } from "../../shared/plan.js";
import { errorMessage, request } from "../api.js";
import { useOwner } from "../auth.js";
import { contactEmail } from "../contact.js";
import SocialIcon from "../ui/SocialIcon.js";
import { planLimits, planNames } from "../../shared/plan.js";
import "./your-plan.css";

export default function YourPlan() {
  const [plan, setPlan] = useState<AccountPlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { session, venue, refresh } = useOwner();
  const tier = plan?.plan ?? session.user.plan;
  const title = planNames[tier];
  const enquiry = encodeURIComponent(
    `Hello Foleoo, I'd like a Pro quote for ${venue.name}. My Foleoo account is ${session.user.email}. Please share pricing and activation details.`,
  );

  async function load(signal?: AbortSignal) {
    const result = await request<AccountPlanResponse>(
      "/api/account/plan",
      "GET",
      undefined,
      signal,
    );
    if (signal?.aborted) return;
    setPlan(result);
    if (result.plan !== session.user.plan) void refresh();
    setError("");
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void load(controller.signal)
      .catch((loadError) => {
        if (!controller.signal.aborted) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const imagePercent = plan
    ? Math.min(100, Math.round((plan.imagesUsed / plan.imagesLimit) * 100))
    : 0;

  return (
    <section className="yp-page" aria-labelledby="yp-title">
      <header className="yp-heading">
        <div>
          <span className="yp-eyebrow">ACCOUNT</span>
          <h1 id="yp-title">Your Plan</h1>
          <p>See what’s included and how much of your plan you’ve used.</p>
        </div>
        <span className="yp-current-pill">
          <Check size={15} aria-hidden="true" /> {title} Plan
        </span>
      </header>

      {error && (
        <div className="yp-error" role="alert">
          {error}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setLoading(true);
              void load()
                .catch((loadError) => setError(errorMessage(loadError)))
                .finally(() => setLoading(false));
            }}
          >
            Try Again
          </button>
        </div>
      )}

      <section className="yp-free-card" aria-labelledby="yp-free-title">
        <div className="yp-card-topline">
          <span className="yp-plan-mark">
            <Crown size={19} aria-hidden="true" />
          </span>
          <span className="yp-active-label">CURRENT PLAN</span>
        </div>
        <div className="yp-free-title-row">
          <div>
            <h2 id="yp-free-title">{title}</h2>
            <p>Everything you need to run your digital menus.</p>
          </div>
          <span className="yp-active-status">Active</span>
        </div>

        {loading ? (
          <div className="yp-usage-loading">
            <LoaderCircle size={17} className="spin" /> Loading usage…
          </div>
        ) : plan ? (
          <div className="yp-usage-grid">
            <div className="yp-usage-box">
              <div className="yp-usage-label">
                <Store size={16} aria-hidden="true" /> Venues
              </div>
              <strong>
                {plan.venuesUsed} <span>of {plan.venuesLimit}</span>
              </strong>
              <small>venues in your account</small>
            </div>
            <div className="yp-usage-box">
              <div className="yp-usage-label">
                <ImageIcon size={16} aria-hidden="true" /> Menu Photos
              </div>
              <strong>
                {plan.imagesUsed.toLocaleString("en-US")}{" "}
                <span>of {plan.imagesLimit.toLocaleString("en-US")}</span>
              </strong>
              <div
                className="yp-progress-track"
                role="progressbar"
                aria-label="Menu Photo Usage"
                aria-valuemin={0}
                aria-valuemax={plan.imagesLimit}
                aria-valuenow={Math.min(plan.imagesUsed, plan.imagesLimit)}
              >
                <span style={{ width: `${imagePercent}%` }} />
              </div>
              <small>stored across all venues</small>
            </div>
          </div>
        ) : null}
      </section>

      <section className="yp-included" aria-labelledby="yp-included-title">
        <div className="yp-section-title">
          <h2 id="yp-included-title">Menu Tools</h2>
          <span>Included in {title}</span>
        </div>
        <ul>
          <li>
            <Check size={17} aria-hidden="true" />
            <span>Build, edit, and publish digital menus any time</span>
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            <span>Create menu, Wi-Fi, and social media QRs</span>
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            <span>Download QR designs for printing</span>
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            <span>See menu views and read customer feedback</span>
          </li>
        </ul>
      </section>

      <section
        className="yp-included yp-pro-offer"
        aria-labelledby="yp-pro-title"
      >
        <div className="yp-section-title">
          <h2 id="yp-pro-title">
            <Crown size={19} aria-hidden="true" /> Foleoo Pro
          </h2>
        </div>
        <ul>
          <li>
            <Check size={17} aria-hidden="true" />
            All Free plan features
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            Up to {planLimits.pro.venues} venues
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            {planLimits.pro.images.toLocaleString("en-US")} menu photos across
            your account
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            {planLimits.pro.venueBytes / 1_000_000_000} GB of photo storage per
            venue
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            YouTube Videos on Menu Items
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            <span>
              Guest Ordering
              <small>
                Guests enter their order location so staff know where to serve
                them.
              </small>
            </span>
          </li>
          <li>
            <Check size={17} aria-hidden="true" />
            <span>
              Menu Advertising
              <small>Show your own ads on the menu guests open by QR.</small>
            </span>
          </li>
        </ul>
        {tier === "free" && (
          <>
            <p>
              Request a quote. Foleoo confirms pricing and activates Pro
              manually.
            </p>
            <div className="yp-contact-actions">
              <a
                className="button secondary"
                href={`https://wa.me/9779768068838?text=${enquiry}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <SocialIcon platform="whatsapp" size={19} /> WhatsApp Foleoo
              </a>
              <a
                className="button primary"
                href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(contactEmail)}&su=Foleoo%20Pro%20Quote&body=${enquiry}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Mail size={17} aria-hidden="true" /> Request a Quote
              </a>
            </div>
          </>
        )}
      </section>
    </section>
  );
}
