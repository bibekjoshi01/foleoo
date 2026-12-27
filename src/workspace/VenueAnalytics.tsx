import { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  BarChart3,
  CalendarDays,
  ChevronDown,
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
import { formatPrice } from "../menu-utils.js";
import "./venue-analytics.css";

const ranges: AnalyticsDays[] = [7, 30, 90];
type Metric = "revenue" | "views";
const metrics = {
  revenue: {
    label: "Revenue",
    description: "See how much your completed orders bring in.",
    chartTitle: "Daily Revenue",
    empty: "Publish your menu to start taking orders.",
    icon: Banknote,
    noteTitle: "How Revenue Is Counted",
    note: "We add up completed orders on the day they were placed. Pending, accepted, declined and cancelled orders aren’t included. Only orders in your menu’s current currency are counted.",
  },
  views: {
    label: "Menu Views",
    description: "See how often guests open your published menu.",
    chartTitle: "Daily Menu Views",
    empty: "Publish your menu to start tracking views.",
    icon: Eye,
    noteTitle: "How Views Are Counted",
    note: "We count a published menu when it opens. QR scans and shared links look the same to us; reloads and repeat visits count again. Wi-Fi and social QR activity isn’t included. Counts start from the analytics launch date and don’t identify individual guests.",
  },
} as const;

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
  const [metric, setMetric] = useState<Metric>("revenue");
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

  const copy = metrics[metric];
  const MetricIcon = copy.icon;
  const isRevenue = metric === "revenue";
  const daily = data
    ? isRevenue
      ? data.dailyRevenue.map((day) => ({
          date: day.date,
          value: day.revenueMinor,
        }))
      : data.dailyViews.map((day) => ({ date: day.date, value: day.views }))
    : [];
  const total = isRevenue ? data?.totalRevenueMinor : data?.totalViews;
  const today = isRevenue ? data?.todayRevenueMinor : data?.todayViews;
  const maxValue = Math.max(1, ...daily.map((day) => day.value));
  const peak = daily.reduce(
    (best, day) => (day.value > best.value ? day : best),
    { date: "", value: 0 },
  );
  const interval = data ? daily.length : days;
  const format = (value = 0) =>
    isRevenue && data
      ? formatPrice(value / 100, data.currency)
      : value.toLocaleString();
  const describe = (value: number) =>
    isRevenue ? format(value) : `${value} ${value === 1 ? "view" : "views"}`;
  const barLabel = (value: number) =>
    isRevenue
      ? new Intl.NumberFormat("en", {
          notation: "compact",
          maximumFractionDigits: 1,
        }).format(value / 100)
      : value;

  return (
    <section className="va-page" aria-labelledby="va-page-title">
      <header className="va-heading">
        <div>
          <span className="va-eyebrow">VENUE ANALYTICS</span>
          <h1 id="va-page-title">{copy.label}</h1>
          <p>{copy.description}</p>
        </div>
        <div className="va-controls">
          <label className="va-period">
            <CalendarDays size={16} aria-hidden="true" />
            <select
              aria-label="Analytics period"
              value={days}
              onChange={(event) =>
                setDays(Number(event.target.value) as AnalyticsDays)
              }
            >
              {ranges.map((range) => (
                <option key={range} value={range}>
                  {range} Days
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
          <div
            className="va-metrics"
            role="group"
            aria-label="Analytics metric"
          >
            {(["revenue", "views"] as const).map((value) => {
              const Icon = metrics[value].icon;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={metric === value}
                  className={metric === value ? "is-active" : ""}
                  onClick={() => setMetric(value)}
                >
                  <Icon size={16} aria-hidden="true" />
                  {metrics[value].label}
                </button>
              );
            })}
          </div>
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
          <section
            className="va-stat-grid"
            aria-label={`${copy.label} summary`}
          >
            <article className="va-stat-card va-stat-card--primary">
              <span className="va-stat-icon">
                <MetricIcon size={19} />
              </span>
              <span className="va-stat-label">{copy.label}</span>
              <strong>{loading ? "—" : format(total)}</strong>
              <span className="va-stat-caption">Last {days} days</span>
            </article>
            <article className="va-stat-card">
              <span className="va-stat-icon">
                <CalendarDays size={19} />
              </span>
              <span className="va-stat-label">Today</span>
              <strong>{loading ? "—" : format(today)}</strong>
              <span className="va-stat-caption">UTC date</span>
            </article>
            <article className="va-stat-card">
              <span className="va-stat-icon">
                <TrendingUp size={19} />
              </span>
              <span className="va-stat-label">Best Day</span>
              <strong>{loading ? "—" : format(peak.value)}</strong>
              <span className="va-stat-caption">
                {peak.date ? formatDate(peak.date, true) : "In this period"}
              </span>
            </article>
          </section>

          <section className="va-chart-card" aria-labelledby="va-chart-title">
            <div className="va-chart-heading">
              <div className="va-chart-title-icon">
                <BarChart3 size={19} />
              </div>
              <div>
                <h2 id="va-chart-title">{copy.chartTitle}</h2>
                <p>One bar represents one UTC day</p>
              </div>
              {loading && (
                <LoaderCircle className="spin va-loading" size={18} />
              )}
            </div>

            {data && total === 0 && !published ? (
              <div className="va-empty">
                <span>{copy.empty}</span>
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
                  {daily.map((day, index) => {
                    const showLabel =
                      interval <= 7 ||
                      index % Math.ceil(interval / 6) === 0 ||
                      index === interval - 1;
                    const height = day.value
                      ? Math.max(8, (day.value / maxValue) * 100)
                      : 3;
                    return (
                      <div
                        className="va-bar-column"
                        key={day.date}
                        title={`${formatDate(day.date)}: ${describe(day.value)}`}
                      >
                        {interval <= 7 && day.value > 0 && (
                          <span className="va-bar-value">
                            {barLabel(day.value)}
                          </span>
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
                  {copy.chartTitle} for the last {days} days.
                </figcaption>
              </figure>
            )}
            {data && (
              <ul className="sr-only">
                {daily.map((day) => (
                  <li key={day.date}>
                    {formatDate(day.date)}: {describe(day.value)}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="va-note">
            <strong>{copy.noteTitle}</strong>
            <p>{copy.note}</p>
          </aside>
        </>
      )}
    </section>
  );
}
