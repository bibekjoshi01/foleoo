import { useEffect, useState } from "react";
import {
  Check,
  Crown,
  Image as ImageIcon,
  LoaderCircle,
  Store,
  Video,
} from "lucide-react";
import type { AccountPlanResponse } from "../../shared/plan.js";
import { errorMessage, request } from "../api.js";
import { Dialog } from "../ui/common.js";
import "./your-plan.css";

export default function YourPlan() {
  const [plan, setPlan] = useState<AccountPlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showProInfo, setShowProInfo] = useState(false);

  async function load(signal?: AbortSignal) {
    const result = await request<AccountPlanResponse>(
      "/api/account/plan",
      "GET",
      undefined,
      signal,
    );
    setPlan(result);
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
          <Check size={15} aria-hidden="true" /> Free Plan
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
            <h2 id="yp-free-title">Free</h2>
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
                {plan.imagesUsed} <span>of {plan.imagesLimit}</span>
              </strong>
              <div
                className="yp-progress-track"
                role="progressbar"
                aria-label="Menu Photo Usage"
                aria-valuemin={0}
                aria-valuemax={plan.imagesLimit}
                aria-valuenow={plan.imagesUsed}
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
          <h2 id="yp-included-title">What You Can Do</h2>
          <span>Included in Free</span>
        </div>
        <ul>
          <li>
            <Check size={17} aria-hidden="true" />
            <span>Create up to 3 venues</span>
          </li>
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
          <li>
            <Check size={17} aria-hidden="true" />
            <span>Store up to 50 menu photos across your account</span>
          </li>
        </ul>
      </section>

      <section className="yp-pro-card" aria-labelledby="yp-pro-title">
        <div className="yp-pro-icon">
          <Video size={20} aria-hidden="true" />
        </div>
        <div className="yp-pro-copy">
          <span className="yp-pro-label">COMING SOON</span>
          <h2 id="yp-pro-title">Need More?</h2>
          <p>
            Pro is planned to include more photo storage, video uploads, and an
            order system.
          </p>
        </div>
        <button
          type="button"
          className="button yp-pro-button"
          onClick={() => setShowProInfo(true)}
        >
          <Crown size={16} aria-hidden="true" /> Upgrade to Pro
        </button>
      </section>

      {showProInfo && (
        <Dialog
          title="Pro Is Coming Soon"
          description="Everyone is currently on the Free plan. Pro upgrades aren’t available yet."
          onClose={() => setShowProInfo(false)}
        >
          <div className="yp-pro-dialog">
            <p>
              We’re planning Pro for venues that need more photo storage, video
              uploads, and an order system. Your Free plan and existing menus
              remain available.
            </p>
            <button
              type="button"
              className="button secondary"
              onClick={() => setShowProInfo(false)}
            >
              Got It
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
