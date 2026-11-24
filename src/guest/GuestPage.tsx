import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, Utensils } from "lucide-react";
import type { PublicMenuResponse } from "../../shared/menu.js";
import { ApiError, request } from "../api.js";
import GuestMenu from "./GuestMenu.js";

export default function GuestPage() {
  const id = window.location.pathname.split("/")[2] || "";
  const [data, setData] = useState<PublicMenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const active = useRef<AbortController | null>(null);
  const load = useCallback(
    async (initial = false) => {
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      if (initial) setLoading(true);
      else setRefreshing(true);
      try {
        const result = await request<PublicMenuResponse>(
          `/api/public/${encodeURIComponent(id)}`,
          "GET",
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setData(result);
        setError("");
        setUnavailable(false);
        document.title = `${result.menu.restaurant.name} — Menu`;
      } catch (error) {
        if (controller.signal.aborted) return;
        const missing = error instanceof ApiError && error.status === 404;
        setUnavailable(missing);
        document.title = missing ? "Menu unavailable" : "Unable to load menu";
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
    document.title = "Loading menu";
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
        <h1>Loading menu</h1>
        <p>Please wait.</p>
      </main>
    );
  if (!data)
    return (
      <main className="gm-page-state">
        <span className="gm-state-icon">
          <Utensils size={28} aria-hidden="true" />
        </span>
        <h1>{unavailable ? "Menu unavailable" : "Unable to load menu"}</h1>
        <p role="alert">{error}</p>
        <button type="button" disabled={refreshing} onClick={() => void load()}>
          <RefreshCw size={17} className={refreshing ? "spin" : ""} />
          {refreshing ? "Trying again…" : "Try again"}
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
      <GuestMenu menu={data.menu} />
    </main>
  );
}
