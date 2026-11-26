import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { ChevronRight, Coffee, LoaderCircle, LogOut, Plus } from "lucide-react";
import { request, setCsrfToken, errorMessage, ApiError } from "./api.js";
import type { AuthSession, Currency, Venue } from "../shared/menu.js";
import { planNames, planLimits } from "../shared/plan.js";
import Login from "./login.js";

interface OwnerContext {
  session: AuthSession;
  venue: Venue;
  selectVenue: (id: string) => void;
  newVenue: () => void;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  markDirty: (dirty: boolean) => void;
}
const Context = createContext<OwnerContext | null>(null);
export function useOwner() {
  const context = useContext(Context);
  if (!context) throw new Error("Owner context is unavailable.");
  return context;
}
function VenueOnboarding({
  session,
  onCreated,
  onCancel,
  logout,
}: {
  session: AuthSession;
  onCreated: (venue: Venue) => Promise<void>;
  onCancel?: () => void;
  logout: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState<Currency>("NPR");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="onboarding">
      <div className="onboarding-top">
        <span className="auth-logo">
          Foleoo<span>.</span>
        </span>
        <button
          type="button"
          className="text-button logout-button"
          title="LogOut"
          aria-label="LogOut"
          onClick={() => void logout()}
        >
          <LogOut size={15} />
          Sign Out
        </button>
      </div>
      <form
        className="onboarding-card"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const venue = await request<Venue>("/api/venues", "POST", {
              name,
              currency,
            });
            await onCreated(venue);
          } catch (error) {
            setError(errorMessage(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="auth-icon">
          <Coffee size={27} />
        </span>
        <div className="eyebrow">VENUE SETUP</div>
        <h1>Create a Venue</h1>
        <p>Add your business name and menu currency.</p>
        <label className="field">
          Venue Name
          <input
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Enter Your Venue Name"
          />
        </label>
        <label className="field">
          Menu Currency
          <select
            value={currency}
            onChange={(event) => setCurrency(event.target.value as Currency)}
          >
            {[
              ["NPR", "Nepalese rupee"],
              ["INR", "Indian rupee"],
              ["USD", "US dollar"],
              ["EUR", "Euro"],
              ["GBP", "British pound"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label} ({value})
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button primary full-width" disabled={busy}>
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : (
            <Plus size={17} />
          )}
          Create Venue
        </button>
        {onCancel && (
          <button
            type="button"
            className="button secondary full-width"
            onClick={onCancel}
          >
            Back to workspace
          </button>
        )}
        <small>
          Your menu starts as a private draft. Publish when it’s ready.
        </small>
      </form>
    </main>
  );
}
export function OwnerGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(
    () => sessionStorage.getItem("folio:venue") || "",
  );
  const [creating, setCreating] = useState(false);
  const authEpoch = useRef(0);
  const dirty = useRef(false);
  const refresh = useCallback(async () => {
    const epoch = ++authEpoch.current;
    setError("");
    try {
      const data = await request<AuthSession>("/api/auth/session");
      if (epoch !== authEpoch.current) return;
      setCsrfToken(data.csrfToken);
      setSession(data);
      setError("");
    } catch (error) {
      if (epoch !== authEpoch.current) return;
      if (error instanceof ApiError && error.status === 401) {
        setSession(null);
        setCsrfToken("");
      } else setError(errorMessage(error));
    } finally {
      if (epoch === authEpoch.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const expired = () => {
      ++authEpoch.current;
      setLoading(false);
      setSession(null);
      setCsrfToken("");
    };
    window.addEventListener("folio:unauthenticated", expired);
    return () => window.removeEventListener("folio:unauthenticated", expired);
  }, [refresh]);
  const allowLeave = () =>
    !dirty.current ||
    window.confirm(
      "Your latest draft changes have not been saved. Leave this workspace anyway?",
    );
  const selectVenue = (id: string) => {
    if (!allowLeave()) return;
    dirty.current = false;
    setSelected(id);
    sessionStorage.setItem("folio:venue", id);
  };
  const logout = async () => {
    if (!allowLeave()) return;
    ++authEpoch.current;
    try {
      await request<void>("/api/auth/logout", "POST");
      setCsrfToken("");
      setSession(null);
      sessionStorage.removeItem("folio:venue");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSession(null);
        setCsrfToken("");
        setError("");
      } else setError(errorMessage(error));
    }
  };
  if (loading)
    return (
      <div className="loading-page">
        <LoaderCircle className="spin" />
        <p>Setting the table…</p>
      </div>
    );
  if (error)
    return (
      <div className="loading-page">
        <h2>We Couldn’t Connect to Your Workspace.</h2>
        <p role="alert">{error}</p>
        <button
          className="button primary"
          onClick={() => {
            setLoading(true);
            void refresh();
          }}
        >
          Try Again
        </button>
      </div>
    );
  if (!session) return <Login />;
  const venue =
    session.venues.find((venue) => venue.id === selected) || session.venues[0];
  if (!venue || creating)
    return (
      <VenueOnboarding
        session={session}
        logout={logout}
        onCancel={venue ? () => setCreating(false) : undefined}
        onCreated={async (venue) => {
          await refresh();
          selectVenue(venue.id);
          setCreating(false);
        }}
      />
    );
  return (
    <Context.Provider
      value={{
        session,
        venue,
        selectVenue,
        newVenue: () => {
          if (allowLeave()) {
            dirty.current = false;
            setCreating(true);
          }
        },
        markDirty: (value) => {
          dirty.current = value;
        },
        logout,
        refresh,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function AccountControls({ onPlanClick }: { onPlanClick: () => void }) {
  const { session, logout } = useOwner();
  return (
    <div className="account-controls">
      <div className="owner-avatar">
        {session.user.name.slice(0, 2).toUpperCase()}
      </div>
      <div className="account-details">
        <strong>{session.user.name}</strong>
        <span title={session.user.email}>{session.user.email}</span>
        <button
          type="button"
          className="account-plan-link"
          onClick={onPlanClick}
        >
          <span>Your Plan</span>
          <strong>{planNames[session.user.plan]}</strong>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        className="icon-button logout-button"
        aria-label="LogOut"
        title="LogOut"
        onClick={() => void logout()}
      >
        <LogOut size={17} />
      </button>
    </div>
  );
}
export function VenuePicker() {
  const { session, venue, selectVenue, newVenue } = useOwner();
  return (
    <div className="venue-picker">
      <span className="venue-avatar">
        <Coffee size={20} />
      </span>
      <label>
        <span>Your venue</span>
        <select
          aria-label="Choose Venue"
          value={venue.id}
          onChange={(event) => {
            if (event.target.value === "__new") newVenue();
            else selectVenue(event.target.value);
          }}
        >
          {session.venues.map((venue) => (
            <option key={venue.id} value={venue.id}>
              {venue.name}
            </option>
          ))}
          {session.venues.length < planLimits[session.user.plan].venues ? (
            <option value="__new">+ Add a Venue</option>
          ) : (
            <option value="__limit" disabled>
              {planNames[session.user.plan]} Limit Reached ·{" "}
              {planLimits[session.user.plan].venues} Venues
            </option>
          )}
        </select>
      </label>
    </div>
  );
}
