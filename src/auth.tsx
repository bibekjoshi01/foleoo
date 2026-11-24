import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  Coffee,
  LoaderCircle,
  LogOut,
  Plus,
  ShieldCheck,
  Store,
} from "lucide-react";
import { request, setCsrfToken, errorMessage, ApiError } from "./api.js";
import type { AuthSession, Currency, Venue } from "../shared/menu.js";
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
function GoogleMark() {
  return (
    <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M43.6 24.5c0-1.4-.1-2.7-.4-4H24v7.6h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.7c3.9-3.6 6-8.8 6-14.9Z"
      />
      <path
        fill="#34A853"
        d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.7-5.1c-1.8 1.2-4.1 1.9-6.8 1.9-5.3 0-9.9-3.6-11.5-8.5H5.6v5.3A20.4 20.4 0 0 0 24 44Z"
      />
      <path
        fill="#FBBC05"
        d="M12.5 27.4a12.2 12.2 0 0 1 0-7.8v-5.3H5.6a20 20 0 0 0 0 18.4l6.9-5.3Z"
      />
      <path
        fill="#EA4335"
        d="M24 11.1c3 0 5.5 1 7.5 2.9l5.6-5.6A19.7 19.7 0 0 0 24 3a20.4 20.4 0 0 0-18.4 11.3l6.9 5.3c1.6-4.9 6.2-8.5 11.5-8.5Z"
      />
    </svg>
  );
}
function Login() {
  const failed = new URLSearchParams(window.location.search).has("error");
  return (
    <main className="auth-layout">
      <section className="auth-story">
        <a href="/" className="auth-logo">
          folio<span>.</span>
        </a>
        <div>
          <span className="auth-eyebrow">A FRESH MENU. A FOREVER QR.</span>
          <h1>
            A little less paper.
            <br />A lot more possibility.
          </h1>
          <p>
            A beautiful menu for your kind of place. Update your dishes, design
            your QR, and make every first impression a good one.
          </p>
          <div className="auth-proof">
            <Coffee size={18} />
            Made for cafés, restaurants, and small hotels.
          </div>
        </div>
        <small>Good food deserves a good first impression.</small>
      </section>
      <section className="auth-form-panel">
        <div className="auth-card">
          <span className="auth-icon">
            <Store size={27} />
          </span>
          <h2>Welcome to your table.</h2>
          <p>
            Sign in to create or manage your venue.
            <br />
            Your next fresh chapter starts here.
          </p>
          {failed && (
            <div className="auth-error" role="alert">
              Google sign-in could not be completed. Please try again.
            </div>
          )}
          <a className="google-button" href="/api/auth/google">
            <GoogleMark />
            Continue with Google
          </a>
          <div className="auth-privacy">
            <ShieldCheck size={16} />
            <span>
              We only use your name and email to create your account. We never
              request access to your Google files or inbox.
            </span>
          </div>
          <div className="auth-free">
            <span />
            Free menus. Beautiful QR designs. No card needed.
          </div>
        </div>
      </section>
    </main>
  );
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
          folio<span>.</span>
        </span>
        <button className="text-button" onClick={() => void logout()}>
          <LogOut size={15} />
          Sign out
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
        <div className="eyebrow">
          HELLO, {session.user.name.split(" ")[0]?.toUpperCase()}
        </div>
        <h1>Tell us about your place.</h1>
        <p>
          We’ll give it a menu and a permanent QR link.
          <br />
          You bring the good food.
        </p>
        <label className="field">
          Venue name
          <input
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. The Daily Grind"
          />
        </label>
        <label className="field">
          Menu currency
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
          Create my venue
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
        <h2>We couldn’t connect to your workspace.</h2>
        <p role="alert">{error}</p>
        <button
          className="button primary"
          onClick={() => {
            setLoading(true);
            void refresh();
          }}
        >
          Try again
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
export function AccountControls() {
  const { session, logout } = useOwner();
  return (
    <div className="account-controls">
      <div className="owner-avatar">
        {session.user.name.slice(0, 2).toUpperCase()}
      </div>
      <div>
        <strong>{session.user.name}</strong>
        <span title={session.user.email}>{session.user.email}</span>
      </div>
      <button
        className="icon-button"
        aria-label="Sign out"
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
          aria-label="Choose venue"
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
          {session.venues.length < 10 && (
            <option value="__new">+ Add a venue</option>
          )}
        </select>
      </label>
    </div>
  );
}
