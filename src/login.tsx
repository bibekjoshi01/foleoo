import { useEffect } from "react";
import { ChevronDown, Info, LockKeyhole, QrCode, Store } from "lucide-react";
import { setPageMetadata } from "./seo.js";
import "./login.css";

export default function Login() {
  const failed = new URLSearchParams(window.location.search).has("error");
  useEffect(() => {
    setPageMetadata({
      title: "Free Digital Menu & QR Code for Restaurants | Foleoo",
      description:
        "Create a digital menu for your restaurant, café, or small hotel. Update dishes, prices, and offers while the same printed QR code keeps working.",
      path: "/",
    });
  }, []);

  return (
    <main className="login-page">
      <section className="login-visual" aria-labelledby="login-product-title">
        <picture className="login-photo">
          <source
            media="(max-width: 680px)"
            srcSet="/images/cafe-interior-mobile.webp"
          />
          <img
            src="/images/cafe-interior.webp"
            alt="Tables, seating, and a coffee counter inside a café"
            width="1600"
            height="1097"
            fetchPriority="high"
          />
        </picture>

        <a className="login-brand" href="/" aria-label="Foleoo Home">
          <span className="login-brand-symbol" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          Foleoo<span className="login-brand-period">.</span>
        </a>

        <div className="login-product-copy">
          <span className="login-product-label">
            <QrCode size={17} aria-hidden="true" />
            DIGITAL MENUS FOR HOSPITALITY
          </span>
          <h1 id="login-product-title">
            Edit Your Menu.
            <br />
            Keep Your QR.
          </h1>
          <p>
            Update dishes, prices, and availability.{" "}
            <br className="login-desktop-break" />
            Publish changes to the same menu link.
          </p>
        </div>
      </section>

      <section className="login-entry" aria-labelledby="login-title">
        <div className="login-form">
          <div className="login-workspace-icon" aria-hidden="true">
            <Store size={25} strokeWidth={1.6} />
          </div>
          <span className="login-eyebrow">OWNER WORKSPACE</span>
          <h2 id="login-title">Sign In to Foleoo</h2>
          <p className="login-description">
            Create or manage your venue’s digital menu.
          </p>

          {failed && (
            <div className="login-error" role="alert">
              <Info size={18} aria-hidden="true" />
              <p>We couldn’t complete Google sign-in. Please try again.</p>
            </div>
          )}

          <a className="login-google" href="/api/auth/google">
            <img
              src="/images/google-g.png"
              alt=""
              width="20"
              height="20"
              aria-hidden="true"
            />
            <span>Continue with Google</span>
          </a>

          <p className="login-first-visit">
            First time here? Signing in creates your account.
          </p>

          <p className="login-legal-consent">
            By continuing with Google, you agree to our{" "}
            <a href="/terms">Terms</a> and acknowledge our{" "}
            <a href="/privacy">Privacy Policy</a>.
          </p>

          <div className="login-access-note">
            <LockKeyhole size={16} strokeWidth={1.7} aria-hidden="true" />
            <p>Your menu stays private until you publish it.</p>
          </div>

          <details className="login-google-details">
            <summary>
              About Google Sign-In
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <p>
              Foleoo requests your basic Google profile and email address to
              create your account. This does not grant access to Gmail or Google
              Drive.
            </p>
          </details>

          <nav className="login-legal-links" aria-label="Legal information">
            <a href="/privacy">Privacy</a>
            <span aria-hidden="true">·</span>
            <a href="/terms">Terms</a>
          </nav>
        </div>
      </section>
    </main>
  );
}
