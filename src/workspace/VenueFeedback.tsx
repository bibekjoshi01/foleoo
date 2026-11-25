import { useEffect, useState } from "react";
import {
  Check,
  CheckCheck,
  LoaderCircle,
  MessageSquareText,
  RefreshCw,
} from "lucide-react";
import type {
  VenueFeedbackItem,
  VenueFeedbackResponse,
} from "../../shared/feedback.js";
import { errorMessage, request } from "../api.js";
import "./venue-feedback.css";

const pageSize = 50;

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function VenueFeedback({
  venueId,
  published,
}: {
  venueId: string;
  published: boolean;
}) {
  const [data, setData] = useState<VenueFeedbackResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [savingEnabled, setSavingEnabled] = useState(false);
  const [markingRead, setMarkingRead] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load(signal?: AbortSignal) {
    const response = await request<VenueFeedbackResponse>(
      `/api/venues/${encodeURIComponent(venueId)}/feedback`,
      "GET",
      undefined,
      signal,
    );
    setData(response);
    setError("");
  }

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setLoading(true);
    setError("");
    void load(controller.signal)
      .catch((loadError) => {
        if (!controller.signal.aborted) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [venueId]);

  async function toggleEnabled() {
    if (!data || savingEnabled) return;
    setSavingEnabled(true);
    setError("");
    try {
      const result = await request<{ enabled: boolean }>(
        `/api/venues/${encodeURIComponent(venueId)}/feedback/enabled`,
        "PUT",
        { enabled: !data.enabled },
      );
      setData((current) =>
        current ? { ...current, enabled: result.enabled } : current,
      );
    } catch (toggleError) {
      setError(errorMessage(toggleError));
    } finally {
      setSavingEnabled(false);
    }
  }

  async function markRead(item: VenueFeedbackItem) {
    if (item.readAt || markingRead) return;
    setMarkingRead(item.id);
    setError("");
    try {
      const result = await request<{ readAt: string }>(
        `/api/venues/${encodeURIComponent(venueId)}/feedback/${encodeURIComponent(item.id)}/read`,
        "POST",
        {},
      );
      setData((current) =>
        current
          ? {
              ...current,
              feedback: current.feedback.map((entry) =>
                entry.id === item.id
                  ? { ...entry, readAt: result.readAt }
                  : entry,
              ),
            }
          : current,
      );
    } catch (readError) {
      setError(errorMessage(readError));
    } finally {
      setMarkingRead(null);
    }
  }

  async function loadMore() {
    if (!data || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const next = await request<VenueFeedbackResponse>(
        `/api/venues/${encodeURIComponent(venueId)}/feedback?offset=${data.feedback.length}`,
      );
      setData((current) =>
        current
          ? {
              ...next,
              feedback: [...current.feedback, ...next.feedback],
            }
          : next,
      );
    } catch (moreError) {
      setError(errorMessage(moreError));
    } finally {
      setLoadingMore(false);
    }
  }

  const unreadCount = data?.feedback.filter((item) => !item.readAt).length ?? 0;

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      await load();
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="vf-page" aria-labelledby="vf-title">
      <header className="vf-heading">
        <div>
          <h1 id="vf-title">Feedbacks</h1>
          <p>Read messages customers leave from your published menu.</p>
        </div>
        {data && (
          <div className="vf-toggle-card">
            <div className="vf-toggle-copy">
              <strong>Customer Feedback</strong>
              <span>
                {data.enabled
                  ? published
                    ? "Guests can send a message"
                    : "Available after you publish"
                  : "Feedback is turned off"}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={data.enabled}
              aria-label="Customer Feedback"
              className={`vf-switch${data.enabled ? " is-on" : ""}`}
              disabled={savingEnabled}
              onClick={() => void toggleEnabled()}
            >
              {savingEnabled ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <span />
              )}
            </button>
          </div>
        )}
      </header>

      {error && (
        <div className="vf-error" role="alert">
          <span>{error}</span>
          {!data && (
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
              <RefreshCw size={15} /> Try Again
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="vf-state">
          <LoaderCircle size={23} className="spin" aria-hidden="true" />
          <span>Loading feedback…</span>
        </div>
      ) : data ? (
        <>
          {!data.enabled && (
            <div className="vf-disabled-note">
              {published
                ? "Customer feedback is off. Turn it on to show “Give Feedback” on your published menu. Previous messages remain here."
                : "Customer feedback is off. Turn it on to show “Give Feedback” after you publish a menu. Previous messages remain here."}
            </div>
          )}
          <div className="vf-list-heading">
            <div>
              <h2>Customer Messages</h2>
              <span>
                {data.feedback.length} shown
                {unreadCount ? ` · ${unreadCount} unread on this page` : ""}
              </span>
            </div>
            <button
              type="button"
              className="vf-refresh"
              disabled={loading}
              onClick={() => void refresh()}
            >
              <RefreshCw size={15} className={loading ? "spin" : ""} />
              Refresh
            </button>
          </div>
          {data.feedback.length ? (
            <div className="vf-table-wrap">
              <table className="vf-table">
                <caption className="sr-only">
                  Customer feedback messages
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Message</th>
                    <th scope="col">Full Name</th>
                    <th scope="col">Received</th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.feedback.map((item) => (
                    <tr
                      key={item.id}
                      className={item.readAt ? "is-read" : "is-unread"}
                    >
                      <td data-label="Message">
                        <p className="vf-message">{item.message}</p>
                      </td>
                      <td data-label="Full Name" className="vf-name">
                        {item.fullName || "—"}
                      </td>
                      <td data-label="Received" className="vf-date">
                        {formatDate(item.createdAt)}
                      </td>
                      <td data-label="Status">
                        <span
                          className={`vf-status${item.readAt ? " is-read" : " is-unread"}`}
                        >
                          {item.readAt ? (
                            <CheckCheck size={15} />
                          ) : (
                            <span className="vf-unread-dot" />
                          )}
                          {item.readAt ? "Read" : "Unread"}
                        </span>
                      </td>
                      <td data-label="Action" className="vf-action">
                        {!item.readAt && (
                          <button
                            type="button"
                            className="vf-mark-read"
                            disabled={markingRead !== null}
                            onClick={() => void markRead(item)}
                          >
                            {markingRead === item.id ? (
                              <LoaderCircle size={15} className="spin" />
                            ) : (
                              <Check size={15} />
                            )}
                            Mark as Read
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="vf-empty">
              <span>
                <MessageSquareText size={23} aria-hidden="true" />
              </span>
              <h3>No Feedback Yet</h3>
              <p>New messages from your customers will appear here.</p>
            </div>
          )}
          {data.hasMore && (
            <button
              type="button"
              className="button secondary vf-load-more"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore && <LoaderCircle size={16} className="spin" />}
              {loadingMore ? "Loading…" : "Load More"}
            </button>
          )}
        </>
      ) : null}
    </section>
  );
}
