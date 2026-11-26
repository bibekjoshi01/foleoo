import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, LoaderCircle, RefreshCw, Share2 } from "lucide-react";
import {
  socialPlatformColors,
  type PublicSocialLinksResponse,
} from "../../shared/social.js";
import { ApiError, request } from "../api.js";
import { setPageMetadata } from "../seo.js";
import SocialIcon from "../ui/SocialIcon.js";
import "./social-links.css";

export default function SocialLinksPage() {
  const id = window.location.pathname.split("/")[2] || "";
  const [data, setData] = useState<PublicSocialLinksResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    try {
      const result = await request<PublicSocialLinksResponse>(
        `/api/public/${encodeURIComponent(id)}/social`,
        "GET",
        undefined,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setData(result);
      setUnavailable(false);
      setError("");
      setPageMetadata({
        title: `${result.venueName} Social Links | Foleoo`,
        description: `Connect with ${result.venueName} on social media and the web.`,
        path: `/s/${encodeURIComponent(id)}`,
      });
    } catch (loadError) {
      if (controller.signal.aborted) return;
      const missing = loadError instanceof ApiError && loadError.status === 404;
      setUnavailable(missing);
      setData(null);
      setError(
        missing
          ? "These links are unavailable. Ask a member of staff for the latest information."
          : "Check your connection and try again.",
      );
      setPageMetadata({
        title: missing
          ? "Social Links Unavailable | Foleoo"
          : "Social Links | Foleoo",
        description: "Connect with a venue on social media and the web.",
        path: `/s/${encodeURIComponent(id)}`,
        ...(missing ? { robots: "noindex, follow" as const } : {}),
      });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    document.title = "Social Links";
    void load();
    return () => active.current?.abort();
  }, [load]);

  if (loading)
    return (
      <main className="social-links-page">
        <section className="social-links-error">
          <LoaderCircle className="spin" size={27} aria-hidden="true" />
          <h1>Loading Links</h1>
          <p>Please wait.</p>
        </section>
      </main>
    );

  return (
    <main className="social-links-page">
      {data ? (
        <section className="social-links-card" aria-labelledby="social-title">
          <div className="social-links-mark" aria-hidden="true">
            <Share2 size={23} />
          </div>
          <p className="social-links-eyebrow">CONNECT WITH</p>
          <h1 id="social-title">{data.venueName}</h1>
          <p className="social-links-intro">
            Find us on social media and the web.
          </p>
          <nav
            className="social-links-list"
            aria-label={`${data.venueName} links`}
          >
            {data.links.map(({ platform, name, url }) => (
              <a
                className="social-link-button"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                key={platform}
              >
                <span
                  className="social-link-icon"
                  style={{ color: socialPlatformColors[platform] }}
                >
                  <SocialIcon platform={platform} size={22} />
                </span>
                <span>{name}</span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            ))}
          </nav>
          <footer className="social-links-footer">Made with Foleoo</footer>
        </section>
      ) : (
        <section className="social-links-error" aria-live="polite">
          <span className="social-links-mark" aria-hidden="true">
            <Share2 size={23} />
          </span>
          <h1>{unavailable ? "Links Unavailable" : "Unable to Load Links"}</h1>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => void load()}>
            <RefreshCw size={17} aria-hidden="true" /> Try Again
          </button>
        </section>
      )}
    </main>
  );
}
