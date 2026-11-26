import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Eye,
  Image,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mail,
  MessageSquareText,
  Pencil,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Users,
  X,
} from "lucide-react";
import type {
  VendorAuditItem,
  VendorAuditResponse,
  VendorCustomerDetailResponse,
  VendorCustomerListResponse,
  VendorCustomerSummary,
  VendorOverviewResponse,
  VendorSessionResponse,
  VendorVenueSummary,
} from "../../shared/vendor.js";
import type { Currency } from "../../shared/menu.js";
import { Brand, Dialog, Field } from "../ui/common.js";
import { setPageMetadata } from "../seo.js";
import { setVendorCsrfToken, VendorApiError, vendorRequest } from "./api.js";
import "./vendor-admin.css";

type View = "overview" | "customers" | "activity" | "detail";
type AuthState = "checking" | "login" | "authenticated" | "error";
const pageSize = 25;

function date(value: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";
}

function number(value: number) {
  return new Intl.NumberFormat().format(value);
}

function actionLabel(action: string) {
  const labels: Record<string, string> = {
    "admin.login": "Admin signed in",
    "admin.logout": "Admin signed out",
    "customer.plan.changed": "Account plan changed",
    "customer.name.updated": "Customer name updated",
    "customer.banned": "Customer account banned",
    "customer.unbanned": "Customer account restored",
    "venue.profile.updated": "Venue details updated",
  };
  return labels[action] ?? action;
}

function Status({ banned }: { banned: boolean }) {
  return (
    <span className={`va-status${banned ? " va-status--banned" : ""}`}>
      <i aria-hidden="true" /> {banned ? "Banned" : "Active"}
    </span>
  );
}

function Metric({
  label,
  value,
  icon,
  tint,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tint: string;
}) {
  return (
    <article className="va-metric">
      <span className={`va-metric-icon ${tint}`}>{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{number(value)}</strong>
      </div>
    </article>
  );
}

function CustomerTable({
  customers,
  onSelect,
}: {
  customers: VendorCustomerSummary[];
  onSelect: (id: string) => void;
}) {
  if (!customers.length)
    return <div className="va-empty">No customers match this search.</div>;
  return (
    <div className="va-table-wrap">
      <table className="va-table">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Venues</th>
            <th>Menu Views</th>
            <th>Unread Feedback</th>
            <th>Status</th>
            <th>Joined</th>
            <th aria-label="Open Customer" />
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.id}>
              <td>
                <button
                  className="va-customer-link"
                  type="button"
                  onClick={() => onSelect(customer.id)}
                >
                  <span className="va-avatar" aria-hidden="true">
                    {customer.displayName.slice(0, 2).toUpperCase()}
                  </span>
                  <span>
                    <strong>{customer.displayName}</strong>
                    <small>{customer.email}</small>
                  </span>
                </button>
              </td>
              <td>
                {customer.venueCount}
                <small className="va-cell-sub">
                  {customer.publishedVenueCount} published
                </small>
              </td>
              <td>{number(customer.menuViews)}</td>
              <td>{number(customer.unreadFeedbackCount)}</td>
              <td>
                <Status banned={Boolean(customer.bannedAt)} />
              </td>
              <td>{date(customer.createdAt)}</td>
              <td>
                <button
                  type="button"
                  className="va-open-button"
                  aria-label={`Open ${customer.displayName}`}
                  onClick={() => onSelect(customer.id)}
                >
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActivityList({
  events,
  compact = false,
}: {
  events: VendorAuditItem[];
  compact?: boolean;
}) {
  if (!events.length)
    return <div className="va-empty">No admin activity recorded yet.</div>;
  return (
    <ol className={`va-activity-list${compact ? " is-compact" : ""}`}>
      {events.map((event) => (
        <li key={event.id}>
          <span className="va-activity-marker" aria-hidden="true">
            <Activity size={15} />
          </span>
          <div className="va-activity-copy">
            <strong>{actionLabel(event.action)}</strong>
            <span>
              {event.customerName || event.venueName || "Foleoo admin"}
              {event.venueName && event.customerName
                ? ` · ${event.venueName}`
                : ""}
            </span>
            {typeof event.details.reason === "string" && (
              <small>Reason: {event.details.reason}</small>
            )}
          </div>
          <time dateTime={event.createdAt}>{date(event.createdAt)}</time>
        </li>
      ))}
    </ol>
  );
}

function LoginScreen({
  onLogin,
  busy,
  error,
}: {
  onLogin: (username: string, password: string) => Promise<void>;
  busy: boolean;
  error: string;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  return (
    <main className="va-login-page">
      <section className="va-login-card" aria-labelledby="va-login-title">
        <Brand />
        <div className="va-login-icon" aria-hidden="true">
          <LockKeyhole size={23} />
        </div>
        <span className="va-eyebrow">RESTRICTED ACCESS</span>
        <h1 id="va-login-title">Admin Sign In</h1>
        <p>Sign in to manage Foleoo customer accounts and venues.</p>
        {error && (
          <div className="va-error" role="alert">
            <CircleAlert size={17} aria-hidden="true" /> {error}
          </div>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void onLogin(username, password);
          }}
        >
          <Field label="Username">
            <input
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={128}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </Field>
          <Field label="Password">
            <input
              type="password"
              autoComplete="current-password"
              required
              maxLength={256}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <button className="va-button va-button--primary" disabled={busy}>
            {busy ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <LockKeyhole size={16} />
            )}
            {busy ? "Signing In…" : "Sign In"}
          </button>
        </form>
        <div className="va-login-footnote">
          <ShieldCheck size={15} aria-hidden="true" /> Restricted to Foleoo
          administrators
        </div>
      </section>
    </main>
  );
}

function Overview({
  data,
  onSelectCustomer,
  onViewCustomers,
}: {
  data: VendorOverviewResponse;
  onSelectCustomer: (id: string) => void;
  onViewCustomers: () => void;
}) {
  return (
    <div className="va-page-content">
      <div className="va-page-heading">
        <div>
          <span className="va-eyebrow">SYSTEM OVERVIEW</span>
          <h1>Overview</h1>
          <p>Customer accounts, venues, and menu activity across Foleoo.</p>
        </div>
      </div>
      <div className="va-metrics-grid">
        <Metric
          label="Customers"
          value={data.customerCount}
          tint="is-green"
          icon={<Users size={19} />}
        />
        <Metric
          label="Venues"
          value={data.venueCount}
          tint="is-blue"
          icon={<Store size={19} />}
        />
        <Metric
          label="Published Menus"
          value={data.publishedVenueCount}
          tint="is-purple"
          icon={<QrCode size={19} />}
        />
        <Metric
          label="Menu Views"
          value={data.menuViews}
          tint="is-orange"
          icon={<Eye size={19} />}
        />
        <Metric
          label="Unread Feedback"
          value={data.unreadFeedbackCount}
          tint="is-rose"
          icon={<MessageSquareText size={19} />}
        />
        <Metric
          label="Banned Accounts"
          value={data.bannedCustomerCount}
          tint="is-slate"
          icon={<Ban size={19} />}
        />
      </div>
      <div className="va-overview-columns">
        <section className="va-panel">
          <header className="va-panel-heading">
            <div>
              <h2>Recently Joined</h2>
              <p>Newest customer accounts</p>
            </div>
            <button
              type="button"
              className="va-text-action"
              onClick={onViewCustomers}
            >
              All Customers <ArrowRight size={15} />
            </button>
          </header>
          <CustomerTable
            customers={data.latestCustomers}
            onSelect={onSelectCustomer}
          />
        </section>
        <section className="va-panel va-overview-activity">
          <header className="va-panel-heading">
            <div>
              <h2>Admin Activity</h2>
              <p>Recent account and venue changes</p>
            </div>
          </header>
          <ActivityList events={data.recentActivity} compact />
        </section>
      </div>
    </div>
  );
}

function CustomerListPage({
  onSelect,
  refreshKey,
}: {
  onSelect: (id: string) => void;
  refreshKey: number;
}) {
  const [customers, setCustomers] = useState<VendorCustomerListResponse | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "banned">("all");
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      q: query,
      status,
      limit: String(pageSize),
      offset: String(offset),
    });
    void vendorRequest<VendorCustomerListResponse>(
      `/api/vendor/customers?${params.toString()}`,
    )
      .then((result) => {
        if (current) setCustomers(result);
      })
      .catch((requestError) => {
        if (current)
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load customers.",
          );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [query, status, offset, refreshKey]);

  const total = customers?.total ?? 0;
  return (
    <div className="va-page-content">
      <div className="va-page-heading">
        <div>
          <span className="va-eyebrow">ACCOUNT DIRECTORY</span>
          <h1>Customers</h1>
          <p>Review accounts, venues, plan usage, and activity.</p>
        </div>
        <span className="va-count-pill">{number(total)} accounts</span>
      </div>
      <section className="va-panel">
        <form
          className="va-directory-toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            setOffset(0);
            setQuery(search.trim());
          }}
        >
          <label className="va-search">
            <Search size={17} aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search customer, email, or venue"
              aria-label="Search customers"
            />
          </label>
          <select
            aria-label="Filter by account status"
            value={status}
            onChange={(event) => {
              setOffset(0);
              setStatus(event.target.value as typeof status);
            }}
          >
            <option value="all">All Accounts</option>
            <option value="active">Active</option>
            <option value="banned">Banned</option>
          </select>
          <button className="va-button va-button--secondary" type="submit">
            Search
          </button>
        </form>
        {error ? (
          <div className="va-inline-error" role="alert">
            <CircleAlert size={17} /> {error}
          </div>
        ) : loading && !customers ? (
          <div className="va-loading">
            <LoaderCircle size={19} className="spin" /> Loading customers…
          </div>
        ) : customers ? (
          <>
            <CustomerTable
              customers={customers.customers}
              onSelect={onSelect}
            />
            <footer className="va-pagination">
              <span>
                {total === 0
                  ? "No accounts"
                  : `${offset + 1}–${Math.min(offset + pageSize, total)} of ${number(total)}`}
              </span>
              <div>
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={offset === 0 || loading}
                  onClick={() => setOffset(Math.max(0, offset - pageSize))}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={offset + pageSize >= total || loading}
                  onClick={() => setOffset(offset + pageSize)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </footer>
          </>
        ) : null}
      </section>
    </div>
  );
}

function ActivityPage({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<VendorAuditResponse | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    void vendorRequest<VendorAuditResponse>("/api/vendor/activity")
      .then((result) => {
        if (current) setData(result);
      })
      .catch((requestError) => {
        if (current)
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load activity.",
          );
      });
    return () => {
      current = false;
    };
  }, [refreshKey]);
  return (
    <div className="va-page-content">
      <div className="va-page-heading">
        <div>
          <span className="va-eyebrow">AUDIT TRAIL</span>
          <h1>Activity</h1>
          <p>Administrative changes are recorded for review.</p>
        </div>
      </div>
      <section className="va-panel va-activity-panel">
        {error ? (
          <div className="va-inline-error" role="alert">
            <CircleAlert size={17} /> {error}
          </div>
        ) : data ? (
          <ActivityList events={data.events} />
        ) : (
          <div className="va-loading">
            <LoaderCircle size={19} className="spin" /> Loading activity…
          </div>
        )}
      </section>
    </div>
  );
}

function CustomerDetail({
  id,
  onBack,
  onChanged,
}: {
  id: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<VendorCustomerDetailResponse | null>(
    null,
  );
  const [loadError, setLoadError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [editingVenue, setEditingVenue] = useState<VendorVenueSummary | null>(
    null,
  );
  const [banning, setBanning] = useState(false);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    let current = true;
    setLoadError("");
    void vendorRequest<VendorCustomerDetailResponse>(
      `/api/vendor/customers/${encodeURIComponent(id)}`,
    )
      .then((result) => {
        if (current) {
          setDetail(result);
          setName(result.customer.displayName);
        }
      })
      .catch((requestError) => {
        if (current)
          setLoadError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load this account.",
          );
      });
    return () => {
      current = false;
    };
  }, [id, refresh]);

  const refreshDetail = () => {
    setRefresh((value) => value + 1);
    onChanged();
  };

  async function changePlan() {
    if (!detail || saving) return;
    const plan = detail.customer.plan === "free" ? "pro" : "free";
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      await vendorRequest<void>(`/api/vendor/customers/${id}/plan`, "PUT", {
        plan,
      });
      setDetail(
        (current) =>
          current && { ...current, customer: { ...current.customer, plan } },
      );
      setNotice(`Account switched to ${plan === "pro" ? "Pro" : "Free"}.`);
      refreshDetail();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to change plan.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setActionError("");
    try {
      await vendorRequest<void>(`/api/vendor/customers/${id}`, "PATCH", {
        displayName: name,
      });
      setEditingName(false);
      setNotice("Account name updated.");
      refreshDetail();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function saveVenue(
    event: FormEvent<HTMLFormElement>,
    venueId: string,
    profile: Pick<
      VendorVenueSummary,
      | "name"
      | "tagline"
      | "description"
      | "address"
      | "hours"
      | "contactNumber"
      | "website"
      | "currency"
    >,
  ) {
    event.preventDefault();
    setSaving(true);
    setActionError("");
    try {
      await vendorRequest(
        `/api/vendor/venues/${encodeURIComponent(venueId)}/profile`,
        "PUT",
        profile,
      );
      setEditingVenue(null);
      setNotice("Venue details updated.");
      refreshDetail();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function banCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setSaving(true);
    setActionError("");
    try {
      await vendorRequest<void>(`/api/vendor/customers/${id}/ban`, "POST", {
        reason,
      });
      setBanning(false);
      setReason("");
      setNotice(
        "Account banned. Owner sessions and public menus are disabled.",
      );
      refreshDetail();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Action failed.");
    } finally {
      setSaving(false);
    }
  }

  async function unbanCustomer() {
    if (
      !detail ||
      !window.confirm("Restore this customer account and its published menus?")
    )
      return;
    setSaving(true);
    setActionError("");
    try {
      await vendorRequest<void>(`/api/vendor/customers/${id}/unban`, "POST");
      setNotice("Account restored. The customer must sign in again.");
      refreshDetail();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Action failed.");
    } finally {
      setSaving(false);
    }
  }

  if (loadError)
    return (
      <div className="va-page-content">
        <button className="va-back-action" type="button" onClick={onBack}>
          <ArrowLeft size={16} /> Customers
        </button>
        <div className="va-inline-error" role="alert">
          <CircleAlert size={17} /> {loadError}
        </div>
      </div>
    );
  if (!detail)
    return (
      <div className="va-loading va-detail-loading">
        <LoaderCircle size={20} className="spin" /> Loading customer…
      </div>
    );

  const customer = detail.customer;
  return (
    <div className="va-page-content">
      <button className="va-back-action" type="button" onClick={onBack}>
        <ArrowLeft size={16} /> Customers
      </button>
      <div className="va-page-heading va-detail-heading">
        <div className="va-detail-identity">
          <span className="va-avatar va-avatar--large" aria-hidden="true">
            {customer.displayName.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <span className="va-eyebrow">CUSTOMER ACCOUNT</span>
            <h1>{customer.displayName}</h1>
            <p>
              <Mail size={14} aria-hidden="true" />{" "}
              <span>{customer.email}</span>
              <span className="va-detail-dot" aria-hidden="true">
                ·
              </span>
              Joined {date(customer.createdAt)}
            </p>
          </div>
        </div>
        <Status banned={Boolean(customer.bannedAt)} />
      </div>
      {(actionError || notice) && (
        <div
          className={actionError ? "va-inline-error" : "va-success"}
          role={actionError ? "alert" : "status"}
        >
          {actionError ? <CircleAlert size={17} /> : <Check size={17} />}
          {actionError || notice}
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => {
              setActionError("");
              setNotice("");
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
      <div className="va-detail-stats">
        <Metric
          label="Venues"
          value={customer.venueCount}
          tint="is-blue"
          icon={<Store size={18} />}
        />
        <Metric
          label="Published"
          value={customer.publishedVenueCount}
          tint="is-purple"
          icon={<QrCode size={18} />}
        />
        <Metric
          label="Menu Views"
          value={customer.menuViews}
          tint="is-orange"
          icon={<Eye size={18} />}
        />
        <Metric
          label="Menu Photos"
          value={customer.imageCount}
          tint="is-green"
          icon={<Image size={18} />}
        />
      </div>
      <section className="va-panel va-account-panel">
        <header className="va-panel-heading">
          <div>
            <h2>Account Details</h2>
            <p>Google sign-in email is read-only.</p>
          </div>
          <button
            type="button"
            className="va-button va-button--secondary"
            onClick={() => {
              setName(customer.displayName);
              setEditingName(true);
            }}
          >
            <Pencil size={15} /> Edit Name
          </button>
        </header>
        <div className="va-account-fields">
          <div>
            <span>Display Name</span>
            <strong>{customer.displayName}</strong>
          </div>
          <div>
            <span>Google Account</span>
            <strong>{customer.email}</strong>
          </div>
          <div>
            <span>Account Plan</span>
            <label className="va-plan-toggle">
              <input
                type="checkbox"
                role="switch"
                aria-label="Enable Pro plan"
                checked={customer.plan === "pro"}
                disabled={saving}
                onChange={() => void changePlan()}
              />
              {customer.plan === "pro" ? "Pro" : "Free"}
            </label>
          </div>
          <div>
            <span>Feedback Awaiting Review</span>
            <strong>{number(customer.unreadFeedbackCount)}</strong>
          </div>
          {customer.bannedAt && (
            <div>
              <span>Banned On</span>
              <strong>{date(customer.bannedAt)}</strong>
            </div>
          )}
          {customer.banReason && (
            <div className="va-account-reason">
              <span>Ban Reason</span>
              <strong>{customer.banReason}</strong>
            </div>
          )}
        </div>
      </section>
      <section className="va-panel">
        <header className="va-panel-heading">
          <div>
            <h2>Venues</h2>
            <p>Venue profile and menu performance</p>
          </div>
        </header>
        {detail.venues.length === 0 ? (
          <div className="va-empty">This account has no venues yet.</div>
        ) : (
          <div className="va-table-wrap">
            <table className="va-table va-venues-table">
              <thead>
                <tr>
                  <th>Venue</th>
                  <th>Location</th>
                  <th>Menu</th>
                  <th>Views</th>
                  <th>Photos</th>
                  <th>Feedback</th>
                  <th aria-label="Edit venue" />
                </tr>
              </thead>
              <tbody>
                {detail.venues.map((venue) => (
                  <tr key={venue.id}>
                    <td>
                      <strong>{venue.name}</strong>
                      <small className="va-cell-sub">{venue.currency}</small>
                    </td>
                    <td>{venue.address || "—"}</td>
                    <td>
                      <span
                        className={`va-publish-status${venue.published ? " is-published" : ""}`}
                      >
                        {venue.published ? "Published" : "Draft"}
                      </span>
                      {venue.publishedAt && (
                        <small className="va-cell-sub">
                          {date(venue.publishedAt)}
                        </small>
                      )}
                    </td>
                    <td>{number(venue.menuViews)}</td>
                    <td>{number(venue.imageCount)}</td>
                    <td>
                      {number(venue.unreadFeedbackCount)} unread
                      <small className="va-cell-sub">
                        {number(venue.feedbackCount)} total
                      </small>
                    </td>
                    <td>
                      <button
                        className="va-open-button"
                        type="button"
                        aria-label={`Edit ${venue.name}`}
                        onClick={() => setEditingVenue(venue)}
                      >
                        <Pencil size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="va-panel va-danger-zone">
        <div>
          <h2>Account Access</h2>
          <p>
            {customer.bannedAt
              ? "This owner is blocked from the workspace. Published menus are hidden until access is restored."
              : "Banning revokes owner sessions and hides this account’s published menus. Data is retained and can be restored."}
          </p>
        </div>
        {customer.bannedAt ? (
          <button
            type="button"
            className="va-button va-button--restore"
            disabled={saving}
            onClick={() => void unbanCustomer()}
          >
            {saving ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Check size={16} />
            )}
            Restore Account
          </button>
        ) : (
          <button
            type="button"
            className="va-button va-button--danger"
            disabled={saving}
            onClick={() => setBanning(true)}
          >
            <Ban size={16} /> Ban Account
          </button>
        )}
      </section>
      <section className="va-panel">
        <header className="va-panel-heading">
          <div>
            <h2>Recent Account Activity</h2>
            <p>Administrative changes for this customer</p>
          </div>
        </header>
        <ActivityList events={detail.activity} compact />
      </section>

      {editingName && (
        <Dialog
          title="Edit Account Name"
          description="This changes the name shown in the Foleoo workspace. The Google sign-in email stays unchanged."
          onClose={() => setEditingName(false)}
        >
          <form
            className="va-edit-form"
            onSubmit={(event) => void saveName(event)}
          >
            <Field label="Display Name">
              <input
                autoFocus
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <div className="va-dialog-actions">
              <button
                className="va-button va-button--secondary"
                type="button"
                onClick={() => setEditingName(false)}
              >
                Cancel
              </button>
              <button
                className="va-button va-button--primary"
                disabled={saving}
              >
                {saving ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Check size={16} />
                )}
                Save Name
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {editingVenue && (
        <VenueEditDialog
          venue={editingVenue}
          saving={saving}
          onClose={() => setEditingVenue(null)}
          onSave={saveVenue}
        />
      )}
      {banning && (
        <Dialog
          title="Ban Customer Account"
          description="This immediately ends owner sessions and hides all published menus. The customer’s data is retained."
          onClose={() => setBanning(false)}
        >
          <form
            className="va-edit-form"
            onSubmit={(event) => void banCustomer(event)}
          >
            <Field
              label="Reason for Ban"
              hint="Visible only to Foleoo administrators."
            >
              <textarea
                autoFocus
                required
                minLength={3}
                maxLength={500}
                rows={4}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <div className="va-dialog-actions">
              <button
                className="va-button va-button--secondary"
                type="button"
                onClick={() => setBanning(false)}
              >
                Cancel
              </button>
              <button className="va-button va-button--danger" disabled={saving}>
                {saving ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Ban size={16} />
                )}
                Ban Account
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

function VenueEditDialog({
  venue,
  saving,
  onClose,
  onSave,
}: {
  venue: VendorVenueSummary;
  saving: boolean;
  onClose: () => void;
  onSave: (
    event: FormEvent<HTMLFormElement>,
    id: string,
    profile: Pick<
      VendorVenueSummary,
      | "name"
      | "tagline"
      | "description"
      | "address"
      | "hours"
      | "contactNumber"
      | "website"
      | "currency"
    >,
  ) => Promise<void>;
}) {
  const [profile, setProfile] = useState({
    name: venue.name,
    tagline: venue.tagline,
    description: venue.description,
    address: venue.address,
    hours: venue.hours,
    contactNumber: venue.contactNumber,
    website: venue.website,
    currency: venue.currency,
  });
  function update<K extends keyof typeof profile>(
    key: K,
    value: (typeof profile)[K],
  ) {
    setProfile((current) => ({ ...current, [key]: value }));
  }
  return (
    <Dialog
      title="Edit Venue Details"
      description="Changes apply to both the owner draft and the live menu. The customer’s saved QR link stays the same."
      onClose={onClose}
      wide
    >
      <form
        className="va-edit-form"
        onSubmit={(event) => void onSave(event, venue.id, profile)}
      >
        <div className="va-edit-grid">
          <Field label="Venue Name">
            <input
              required
              maxLength={80}
              value={profile.name}
              onChange={(event) => update("name", event.target.value)}
            />
          </Field>
          <Field label="Menu Currency">
            <select
              value={profile.currency}
              onChange={(event) =>
                update("currency", event.target.value as Currency)
              }
            >
              {(["NPR", "INR", "USD", "EUR", "GBP"] as const).map(
                (currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ),
              )}
            </select>
          </Field>
          <Field label="Tagline">
            <input
              maxLength={160}
              value={profile.tagline}
              onChange={(event) => update("tagline", event.target.value)}
            />
          </Field>
          <Field label="Address">
            <input
              maxLength={200}
              value={profile.address}
              onChange={(event) => update("address", event.target.value)}
            />
          </Field>
          <Field label="Opening Hours">
            <input
              maxLength={160}
              value={profile.hours}
              onChange={(event) => update("hours", event.target.value)}
            />
          </Field>
          <Field label="Contact Number">
            <input
              type="tel"
              maxLength={40}
              value={profile.contactNumber}
              onChange={(event) => update("contactNumber", event.target.value)}
            />
          </Field>
          <Field label="Website">
            <input
              type="url"
              maxLength={2048}
              value={profile.website}
              onChange={(event) => update("website", event.target.value)}
              placeholder="https://yourcafe.com"
            />
          </Field>
          <Field label="Description">
            <textarea
              rows={4}
              maxLength={500}
              value={profile.description}
              onChange={(event) => update("description", event.target.value)}
            />
          </Field>
        </div>
        <div className="va-dialog-actions">
          <button
            className="va-button va-button--secondary"
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="va-button va-button--primary" disabled={saving}>
            {saving ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Check size={16} />
            )}
            Save Venue Details
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function VendorAdmin() {
  const [auth, setAuth] = useState<AuthState>("checking");
  const [view, setView] = useState<View>("overview");
  const [selectedCustomer, setSelectedCustomer] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [authError, setAuthError] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const [overview, setOverview] = useState<VendorOverviewResponse | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setPageMetadata({
      title: "Admin Console | Foleoo",
      description: "Restricted Foleoo administration.",
      path: "/vendor-login",
      robots: "noindex, nofollow",
    });
    let current = true;
    void vendorRequest<VendorSessionResponse>("/api/vendor/auth/session")
      .then((session) => {
        if (!current) return;
        setVendorCsrfToken(session.csrfToken);
        setAuth("authenticated");
      })
      .catch((error) => {
        if (!current) return;
        setVendorCsrfToken("");
        if (error instanceof VendorApiError && error.status === 401)
          setAuth("login");
        else {
          setAuthError(
            error instanceof Error
              ? error.message
              : "Unable to check admin access.",
          );
          setAuth("error");
        }
      });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    const expired = () => {
      setVendorCsrfToken("");
      setLoginError("Your admin session expired. Sign in again.");
      setAuth("login");
    };
    window.addEventListener("foleoo:vendor-unauthenticated", expired);
    return () =>
      window.removeEventListener("foleoo:vendor-unauthenticated", expired);
  }, []);

  const loadOverview = useCallback(async () => {
    setOverviewError("");
    try {
      setOverview(
        await vendorRequest<VendorOverviewResponse>("/api/vendor/overview"),
      );
    } catch (error) {
      setOverviewError(
        error instanceof Error ? error.message : "Unable to load overview.",
      );
    }
  }, []);

  useEffect(() => {
    if (auth === "authenticated" && view === "overview") void loadOverview();
  }, [auth, view, refreshKey, loadOverview]);

  async function login(username: string, password: string) {
    setLoginBusy(true);
    setLoginError("");
    try {
      await vendorRequest("/api/vendor/auth/login", "POST", {
        username,
        password,
      });
      const session = await vendorRequest<VendorSessionResponse>(
        "/api/vendor/auth/session",
      );
      setVendorCsrfToken(session.csrfToken);
      setAuth("authenticated");
      setView("overview");
    } catch (error) {
      setVendorCsrfToken("");
      setLoginError(error instanceof Error ? error.message : "Sign-in failed.");
      setAuth("login");
    } finally {
      setLoginBusy(false);
    }
  }

  async function logout() {
    setLogoutError("");
    try {
      await vendorRequest<void>("/api/vendor/auth/logout", "POST");
    } catch (error) {
      if (!(error instanceof VendorApiError && error.status === 401)) {
        setLogoutError("Sign-out failed. Check your connection and try again.");
        return;
      }
    }
    setVendorCsrfToken("");
    setOverview(null);
    setAuth("login");
    setView("overview");
    setSelectedCustomer("");
  }

  if (auth === "checking")
    return (
      <main className="va-login-page">
        <div className="va-loading">
          <LoaderCircle size={20} className="spin" /> Checking admin access…
        </div>
      </main>
    );
  if (auth === "error")
    return (
      <main className="va-login-page">
        <section className="va-login-card">
          <Brand />
          <div className="va-error" role="alert">
            <CircleAlert size={17} /> {authError}
          </div>
          <button
            type="button"
            className="va-button va-button--primary"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={16} /> Try Again
          </button>
        </section>
      </main>
    );
  if (auth === "login")
    return <LoginScreen onLogin={login} busy={loginBusy} error={loginError} />;

  const selectCustomer = (id: string) => {
    setSelectedCustomer(id);
    setView("detail");
  };
  const changed = () => setRefreshKey((value) => value + 1);
  const nav = [
    { id: "overview" as const, label: "Overview", icon: LayoutDashboard },
    { id: "customers" as const, label: "Customers", icon: Users },
    { id: "activity" as const, label: "Activity", icon: Clock3 },
  ];
  return (
    <main className="va-app">
      <aside className="va-sidebar">
        <div className="va-brand-lockup">
          <Brand />
          <span>ADMIN</span>
        </div>
        <div className="va-sidebar-label">OPERATIONS</div>
        <nav aria-label="Admin navigation" className="va-nav">
          {nav.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={
                view === id || (view === "detail" && id === "customers")
                  ? "is-active"
                  : ""
              }
              aria-current={
                view === id || (view === "detail" && id === "customers")
                  ? "page"
                  : undefined
              }
              onClick={() => setView(id)}
            >
              <Icon size={18} aria-hidden="true" /> {label}
              {id === "activity" && (
                <ChevronRight size={15} aria-hidden="true" />
              )}
            </button>
          ))}
        </nav>
        <div className="va-sidebar-bottom">
          <span className="va-authenticated-mark">
            <ShieldCheck size={16} aria-hidden="true" /> Authenticated
          </span>
          <button type="button" onClick={() => void logout()}>
            <LogOut size={17} aria-hidden="true" /> Sign Out
          </button>
        </div>
      </aside>
      <section className="va-main">
        <header className="va-topbar">
          <div className="va-topbar-title">
            <span>FOLEOO</span>
            <ChevronRight size={14} aria-hidden="true" />
            <strong>
              {view === "detail"
                ? "Customer Details"
                : nav.find((item) => item.id === view)?.label}
            </strong>
          </div>
          <div className="va-topbar-right">
            <span className="va-live-indicator">
              <i /> Admin Session
            </span>
            <button
              type="button"
              className="va-icon-button"
              aria-label="Refresh data"
              title="Refresh"
              onClick={() => setRefreshKey((value) => value + 1)}
            >
              <RefreshCw size={17} />
            </button>
            <button
              type="button"
              className="va-icon-button va-mobile-logout"
              aria-label="Sign Out"
              onClick={() => void logout()}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        {logoutError && (
          <div className="va-inline-error va-global-error" role="alert">
            <CircleAlert size={17} /> {logoutError}
            <button type="button" onClick={() => void logout()}>
              Retry Sign Out
            </button>
          </div>
        )}
        {overviewError && view === "overview" && (
          <div className="va-inline-error va-global-error" role="alert">
            <CircleAlert size={17} /> {overviewError}
            <button type="button" onClick={() => void loadOverview()}>
              Retry
            </button>
          </div>
        )}
        {view === "overview" ? (
          overview ? (
            <Overview
              data={overview}
              onSelectCustomer={selectCustomer}
              onViewCustomers={() => setView("customers")}
            />
          ) : !overviewError ? (
            <div className="va-loading va-page-loading">
              <LoaderCircle size={20} className="spin" /> Loading overview…
            </div>
          ) : null
        ) : view === "customers" ? (
          <CustomerListPage onSelect={selectCustomer} refreshKey={refreshKey} />
        ) : view === "activity" ? (
          <ActivityPage refreshKey={refreshKey} />
        ) : (
          <CustomerDetail
            key={selectedCustomer}
            id={selectedCustomer}
            onBack={() => setView("customers")}
            onChanged={changed}
          />
        )}
      </section>
    </main>
  );
}
