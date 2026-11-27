import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, Utensils } from "lucide-react";
import { setPageMetadata } from "../seo.js";
import type { PublicMenuResponse } from "../../shared/menu.js";
import { ApiError, request } from "../api.js";
import GuestOrdering from "./GuestOrdering.js";

export default function GuestPage() {
  const id = window.location.pathname.split("/")[2] || "";
  const [data, setData] = useState<PublicMenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const active = useRef<AbortController | null>(null);
  const viewRecorded = useRef(false);
  const load = useCallback(
    async (initial = false) => {
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      if (initial) setLoading(true);
      else setRefreshing(true);
      try {
        const locationId = new URLSearchParams(window.location.search).get(
          "location",
        );
        const query = locationId
          ? "?location=" + encodeURIComponent(locationId)
          : "";
        const result = await request<PublicMenuResponse>(
          `/api/public/${encodeURIComponent(id)}${query}`,
          "GET",
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (!viewRecorded.current) {
          viewRecorded.current = true;
          void request<void>(
            `/api/public/${encodeURIComponent(id)}/view`,
            "POST",
          ).catch(() => {});
        }
        setData(result);
        setError("");
        setUnavailable(false);
        const description =
          result.menu.restaurant.description.trim() ||
          `View the published menu and prices from ${result.menu.restaurant.name}.`;
        setPageMetadata({
          title: `${result.menu.restaurant.name} Menu | Foleoo`,
          description: description.replace(/\s+/g, " ").slice(0, 155),
          path: `/m/${encodeURIComponent(id)}`,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        const missing = error instanceof ApiError && error.status === 404;
        setUnavailable(missing);
        setPageMetadata({
          title: missing ? "Menu Unavailable | Foleoo" : "Menu | Foleoo",
          description: "Open a venue’s published digital menu on Foleoo.",
          path: `/m/${encodeURIComponent(id)}`,
          ...(missing ? { robots: "noindex, follow" as const } : {}),
        });
        setError(
          missing
            ? "This menu link is unavailable. Check the QR code or ask a member of staff."
            : "Check your connection and try again.",
        );
        if (missing) setData(null);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id],
  );
  useEffect(() => {
    document.title = "Loading Menu";
    void load(true);
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const interval = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active.current?.abort();
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  if (loading)
    return (
      <main className="gm-page-state">
        <LoaderCircle className="spin" size={27} aria-hidden="true" />
        <h1>Loading Menu</h1>
        <p>Please wait.</p>
      </main>
    );
  if (!data)
    return (
      <main className="gm-page-state">
        <span className="gm-state-icon">
          <Utensils size={28} aria-hidden="true" />
        </span>
        <h1>{unavailable ? "Menu Unavailable" : "Unable to Load Menu"}</h1>
        <p role="alert">{error}</p>
        <button type="button" disabled={refreshing} onClick={() => void load()}>
          <RefreshCw size={17} className={refreshing ? "spin" : ""} />
          {refreshing ? "Trying again…" : "Try Again"}
        </button>
      </main>
    );
  return (
    <main className="gm-public-page">
      {error && (
        <div className="gm-refresh-error" role="status">
          <span>Unable to refresh. Showing the last loaded menu.</span>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void load()}
          >
            Retry
          </button>
        </div>
      )}
      <GuestOrdering key={id} data={data} refresh={load} />
    </main>
  );
}
