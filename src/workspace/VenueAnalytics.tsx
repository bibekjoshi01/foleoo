import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  CalendarDays,
  Eye,
  LoaderCircle,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import type {
  AnalyticsDays,
  VenueAnalyticsResponse,
} from "../../shared/analytics.js";
import { errorMessage, request } from "../api.js";
import "./venue-analytics.css";

const ranges: AnalyticsDays[] = [7, 30, 90];

function formatDate(value: string, weekday = false) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...(weekday ? { weekday: "short" as const } : {}),
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00.000Z`));
}

export default function VenueAnalytics({
  venueId,
  published,
}: {
  venueId: string;
  published: boolean;
}) {
  const [days, setDays] = useState<AnalyticsDays>(30);
  const [data, setData] = useState<VenueAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(
    async (signal: AbortSignal) => {
      const result = await request<VenueAnalyticsResponse>(
        `/api/venues/${encodeURIComponent(venueId)}/analytics?days=${days}`,
        "GET",
        undefined,
        signal,
      );
      if (!signal.aborted) setData(result);
    },
    [days, venueId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    void load(controller.signal)
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load, attempt]);

  const maxViews = Math.max(
    1,
    ...(data?.dailyViews.map((day) => day.views) ?? []),
  );
  const peak = data?.dailyViews.reduce(
    (best, day) => (day.views > best.views ? day : best),
    { date: "", views: 0 },
  );
  const interval = data?.dailyViews.length ?? days;

  return (
    <section className="va-page" aria-labelledby="va-page-title">
      <header className="va-heading">
        <div>
          <span className="va-eyebrow">VENUE ANALYTICS</span>
          <h1 id="va-page-title">Menu Views</h1>
          <p>See how often guests open your published menu.</p>
        </div>
        <div className="va-ranges" role="group" aria-label="Analytics period">
          {ranges.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={days === range}
              className={days === range ? "is-active" : ""}
              onClick={() => setDays(range)}
            >
              {range} Days
            </button>
          ))}
        </div>
      </header>

      {error ? (
        <div className="va-error" role="alert">
          <div>
            <strong>Analytics Couldn’t Load</strong>
            <p>{error}</p>
          </div>
          <button
            type="button"
            className="button secondary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshCw size={16} />
            Try Again
          </button>
        </div>
      ) : (
        <>
          <section className="va-stat-grid" aria-label="Menu view summary">
            <article className="va-stat-card va-stat-card--primary">
              <span className="va-stat-icon">
                <Eye size={19} />
              </span>
              <span className="va-stat-label">Menu Views</span>
              <strong>
                {loading ? "—" : (data?.totalViews.toLocaleString() ?? 0)}
              </strong>
              <span className="va-stat-caption">Last {days} days</span>
            </article>
            <article className="va-stat-card">
              <span className="va-stat-icon">
                <CalendarDays size={19} />
              </span>
              <span className="va-stat-label">Today</span>
              <strong>
                {loading ? "—" : (data?.todayViews.toLocaleString() ?? 0)}
              </strong>
              <span className="va-stat-caption">UTC date</span>
            </article>
            <article className="va-stat-card">
              <span className="va-stat-icon">
                <TrendingUp size={19} />
              </span>
              <span className="va-stat-label">Best Day</span>
              <strong>
                {loading ? "—" : (peak?.views.toLocaleString() ?? 0)}
              </strong>
              <span className="va-stat-caption">
                {peak?.date ? formatDate(peak.date, true) : "In this period"}
              </span>
            </article>
          </section>

          <section className="va-chart-card" aria-labelledby="va-chart-title">
            <div className="va-chart-heading">
              <div className="va-chart-title-icon">
                <BarChart3 size={19} />
              </div>
              <div>
                <h2 id="va-chart-title">Daily Menu Views</h2>
                <p>One bar represents one UTC day</p>
              </div>
              {loading && (
                <LoaderCircle className="spin va-loading" size={18} />
              )}
            </div>

            {data && data.totalViews === 0 && !published ? (
              <div className="va-empty">
                <span>Publish your menu to start tracking views.</span>
              </div>
            ) : (
              <figure className="va-chart">
                <div
                  className="va-bars"
                  aria-hidden="true"
                  style={{
                    gridTemplateColumns: `repeat(${interval}, minmax(0, 1fr))`,
                  }}
                >
                  {data?.dailyViews.map((day, index) => {
                    const showLabel =
                      interval <= 7 ||
                      index % Math.ceil(interval / 6) === 0 ||
                      index === interval - 1;
                    const height = day.views
                      ? Math.max(8, (day.views / maxViews) * 100)
                      : 3;
                    return (
                      <div
                        className="va-bar-column"
                        key={day.date}
                        title={`${formatDate(day.date)}: ${day.views} ${day.views === 1 ? "view" : "views"}`}
                      >
                        {interval <= 7 && day.views > 0 && (
                          <span className="va-bar-value">{day.views}</span>
                        )}
                        <div className="va-bar-track">
                          <span style={{ height: `${height}%` }} />
                        </div>
                        <span className="va-bar-date">
                          {showLabel ? formatDate(day.date) : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <figcaption className="sr-only">
                  Daily menu view counts for the last {days} days.
                </figcaption>
              </figure>
            )}
            {data && (
              <ul className="sr-only">
                {data.dailyViews.map((day) => (
                  <li key={day.date}>
                    {formatDate(day.date)}: {day.views} views
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="va-note">
            <strong>How Views Are Counted</strong>
            <p>
              We count a published menu when it opens. QR scans and shared links
              look the same to us; reloads and repeat visits count again. Wi-Fi
              and social QR activity isn’t included. Counts start from the
              analytics launch date and don’t identify individual guests.
            </p>
          </aside>
        </>
      )}
    </section>
  );
}
