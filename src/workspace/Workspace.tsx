import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BarChart3,
  ClipboardList,
  Check,
  CheckCircle2,
  CircleHelp,
  Crown,
  ExternalLink,
  Eye,
  Info,
  LayoutList,
  LoaderCircle,
  Menu as MenuIcon,
  Megaphone,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  Settings2,
  Smartphone,
  X,
} from "lucide-react";
import { AccountControls, useOwner, VenuePicker } from "../auth.js";
import { Brand, Dialog } from "../ui/common.js";
import GuestMenu from "../guest/GuestMenu.js";
import { download } from "../qr.js";
import { planNames } from "../../shared/plan.js";
import { itemsForGuestPlan } from "../../shared/youtube.js";
import { guestContent } from "../menu-utils.js";
import { publicSocialLinks } from "../../shared/social.js";
import MenuEditor from "./MenuEditor.js";
import QrStudio from "./QrStudio.js";
import VenueSettings from "./VenueSettings.js";
import Advertising from "./Advertising.js";
import type { Advertisement } from "../../shared/menu.js";
import VenueAnalytics from "./VenueAnalytics.js";
import VenueOrders from "./VenueOrders.js";
import VenueFeedback from "./VenueFeedback.js";
import YourPlan from "./YourPlan.js";
import DevicePreview from "./DevicePreview.js";
import { useMenu } from "./useMenu.js";
import type { Notify, SaveMenu } from "./types.js";
import "./workspace.css";

type Page = (typeof pages)[number]["id"];
const navigationGroups = [
  {
    label: "Daily",
    pages: [{ id: "orders", label: "Orders", icon: ClipboardList }],
  },
  {
    label: "Manage",
    pages: [
      { id: "menu", label: "Menu", icon: LayoutList },
      { id: "qr", label: "QR Code", icon: QrCode },
      { id: "advertising", label: "Advertising", icon: Megaphone },
    ],
  },
  {
    label: "Admin",
    pages: [
      { id: "analytics", label: "Analytics", icon: BarChart3 },
      { id: "feedbacks", label: "Feedbacks", icon: MessageSquareText },
      { id: "settings", label: "Venue Details", icon: Settings2 },
    ],
  },
] as const;
const pages = [
  ...navigationGroups.flatMap((group) => [...group.pages]),
  { id: "plan", label: "Your Plan", icon: Crown } as const,
];
const sidebarKey = "foleoo-sidebar-collapsed";
function readCollapsed() {
  try {
    return localStorage.getItem(sidebarKey) === "1";
  } catch {
    return false;
  }
}
function Drawer({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="ws-drawer"
      aria-label="Workspace Navigation"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="ws-drawer-content">{children}</div>
    </dialog>
  );
}
export default function Workspace() {
  const { session, venue, markDirty, refresh } = useOwner();
  const model = useMenu(venue.id);
  const save: SaveMenu = useCallback(
    async (next) => {
      const result = await model.save(next);
      if (result.ok && next.restaurant.name !== venue.name) {
        void refresh().catch(() => {});
      }
      return result;
    },
    [model.save, venue.name, refresh],
  );
  const [page, setPage] = useState<Page>(() => {
    const value = new URLSearchParams(window.location.search).get("view");
    return pages.find((entry) => entry.id === value)?.id ?? "menu";
  });
  const [formDirty, setFormDirty] = useState(false);
  const [adEdit, setAdEdit] = useState<Advertisement | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [preview, setPreview] = useState(false);
  const [previewSize, setPreviewSize] = useState<"phone" | "desktop">("phone");
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    kind: "success" | "error";
  } | null>(null);
  const onDirtyChange = useCallback(
    (value: boolean) => setFormDirty(value),
    [],
  );
  const notify: Notify = useCallback(
    (message, kind = "success") => setToast({ message, kind }),
    [],
  );
  useEffect(() => {
    markDirty(model.unsaved || formDirty);
    return () => markDirty(false);
  }, [model.unsaved, formDirty, markDirty]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (model.unsaved || formDirty) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [model.unsaved, formDirty]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    document.title = `${pages.find((item) => item.id === page)!.label} — ${venue.name} | Foleoo`;
  }, [page, venue.name]);
  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(sidebarKey, next ? "1" : "0");
    } catch {
      // Storage may be blocked; the sidebar still toggles for this visit.
    }
  }
  function navigate(next: Page) {
    if (
      next !== page &&
      formDirty &&
      !window.confirm("Discard unsaved changes on this page?")
    )
      return;
    setPage(next);
    setNavOpen(false);
    if (next !== page) {
      setFormDirty(false);
      setAdEdit(null);
    }
    const url = new URL(window.location.href);
    if (next === "menu") url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  }
  const sidebar = (drawer = false) => (
    <>
      <div className="ws-logo-row">
        <Brand />
        <button
          type="button"
          className={`ws-plan-badge ws-plan-badge--${session.user.plan}`}
          aria-label={`Your Plan: ${planNames[session.user.plan]}`}
          title="View Your Plan"
          onClick={() => navigate("plan")}
        >
          <Crown size={13} aria-hidden="true" /> {planNames[session.user.plan]}
        </button>
        {drawer && (
          <button
            className="icon-button"
            aria-label="Close Navigation"
            onClick={() => setNavOpen(false)}
          >
            <X size={21} />
          </button>
        )}
      </div>
      <VenuePicker />
      <nav className="ws-navigation" aria-label="Workspace Pages">
        {navigationGroups.map((group) => (
          <div
            key={group.label}
            className="ws-nav-group"
            role="group"
            aria-label={group.label}
          >
            <span className="ws-nav-label" aria-hidden="true">
              {group.label}
            </span>
            {group.pages.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                title={collapsed && !drawer ? item.label : undefined}
                aria-current={page === item.id ? "page" : undefined}
                className={page === item.id ? "is-active" : ""}
                onClick={() => navigate(item.id)}
              >
                <item.icon size={18} strokeWidth={1.7} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="ws-sidebar-bottom">
        {model.state?.published && (
          <a
            href={`/m/${venue.id}`}
            target="_blank"
            rel="noreferrer"
            className="ws-guest-link"
            aria-label="Open Guest Menu"
            title={collapsed && !drawer ? "Open Guest Menu" : undefined}
          >
            <ExternalLink size={17} />
            <span>Open Guest Menu</span>
          </a>
        )}
        <button
          type="button"
          className="ws-help-link"
          aria-label="How Publishing Works"
          title={collapsed && !drawer ? "How Publishing Works" : undefined}
          onClick={() => {
            setHelp(true);
            setNavOpen(false);
          }}
        >
          <CircleHelp size={18} />
          <span>How Publishing Works</span>
        </button>
        <AccountControls onPlanClick={() => navigate("plan")} />
      </div>
    </>
  );
  if (model.loading || !model.state)
    return (
      <div className="loading-page">
        {model.loadError ? (
          <>
            <Info size={27} />
            <h1>Unable to Load Workspace</h1>
            <p role="alert">{model.loadError}</p>
            <button
              className="button primary"
              onClick={() => window.location.reload()}
            >
              Try Again
            </button>
          </>
        ) : (
          <>
            <LoaderCircle size={26} className="spin" />
            <p>Loading workspace…</p>
          </>
        )}
      </div>
    );
  const state = model.state;
  const menu = state.draft;
  const canAdvertise = session.user.plan === "pro";
  const editingAd = page === "advertising" && canAdvertise;
  const previewMenu = {
    ...menu,
    advertisement: canAdvertise
      ? editingAd
        ? (adEdit ?? menu.advertisement)
        : menu.advertisement
      : undefined,
    items: itemsForGuestPlan(menu.items, session.user.plan),
  };
  const changed =
    !state.published || guestContent(menu) !== guestContent(state.published);
  const available = menu.items.filter((item) => item.available).length;
  const canPublish =
    changed &&
    Boolean(state.published || available > 0) &&
    !model.saving &&
    !model.publishing &&
    !model.saveError &&
    !model.conflict &&
    !formDirty;
  return (
    <div className={`owner-app${collapsed ? " is-sidebar-collapsed" : ""}`}>
      <aside id="ws-sidebar" className="ws-sidebar">
        {sidebar()}
      </aside>
      {navOpen && (
        <Drawer onClose={() => setNavOpen(false)}>{sidebar(true)}</Drawer>
      )}
      <div className="ws-workspace">
        <header className="ws-topbar">
          <div className="ws-topbar-location">
            <button
              className="icon-button ws-menu-toggle"
              aria-label="Open Navigation"
              aria-expanded={navOpen}
              onClick={() => setNavOpen(true)}
            >
              <MenuIcon size={22} />
            </button>
            <button
              type="button"
              className="icon-button ws-sidebar-toggle"
              aria-label={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              aria-expanded={!collapsed}
              aria-controls="ws-sidebar"
              onClick={toggleSidebar}
            >
              {collapsed ? (
                <PanelLeftOpen size={19} />
              ) : (
                <PanelLeftClose size={19} />
              )}
            </button>
            <span>{venue.name}</span>
            <i />
            <strong>{pages.find((item) => item.id === page)!.label}</strong>
          </div>
          <div className="ws-topbar-actions">
            {page === "plan" ||
            (page === "advertising" && !canAdvertise) ? null : page ===
                "analytics" ||
              page === "feedbacks" ||
              page === "orders" ? (
              state.published ? (
                <a
                  className="button secondary"
                  href={`/m/${venue.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={17} />
                  Open Guest Menu
                </a>
              ) : null
            ) : (
              <>
                <span
                  className={`ws-save-state${model.saveError ? " is-error" : ""}`}
                  role="status"
                >
                  {model.saving ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : model.saveError || formDirty ? (
                    <Info size={16} />
                  ) : (
                    <Check size={16} />
                  )}
                  <span>
                    {model.saving
                      ? "Saving draft…"
                      : model.saveError
                        ? "Save Failed"
                        : formDirty
                          ? "Unsaved Changes"
                          : "Draft Saved"}
                  </span>
                </span>
                <button
                  type="button"
                  className="button secondary ws-preview-button"
                  disabled={
                    (formDirty && !editingAd) ||
                    model.saving ||
                    Boolean(model.saveError)
                  }
                  title={
                    formDirty && !editingAd
                      ? "Save changes before previewing."
                      : "Preview Draft"
                  }
                  onClick={() => setPreview(true)}
                >
                  <Eye size={18} />
                  <span>Preview Draft</span>
                </button>
                <button
                  type="button"
                  className="button primary ws-publish-button"
                  disabled={!canPublish}
                  title={
                    !state.published && !available
                      ? "Add at least one available item before publishing."
                      : formDirty
                        ? "Save changes on this page before publishing."
                        : undefined
                  }
                  onClick={async () => {
                    const result = await model.publish();
                    notify(
                      result.ok
                        ? "Menu published. Customers now see these changes."
                        : result.message,
                      result.ok ? "success" : "error",
                    );
                  }}
                >
                  {model.publishing ? (
                    <LoaderCircle size={17} className="spin" />
                  ) : null}
                  <span>
                    {model.publishing
                      ? "Publishing…"
                      : state.published
                        ? changed
                          ? "Publish Changes"
                          : "Published"
                        : "Publish Menu"}
                  </span>
                </button>
              </>
            )}
          </div>
        </header>
        <div className="ws-content-layout">
          <main className="ws-main-content">
            {(model.saveError || model.conflict) && (
              <div className="ws-notice ws-notice--error" role="alert">
                <Info size={20} />
                <div>
                  <strong>
                    {model.conflict
                      ? "A Newer Menu Exists"
                      : "Your Changes Have Not Been Saved"}
                  </strong>
                  <p>{model.saveError}</p>
                </div>
                <div className="ws-notice-actions">
                  <button
                    className="button secondary"
                    onClick={() =>
                      download(
                        JSON.stringify(menu, null, 2),
                        "foleoo-draft.json",
                        "application/json",
                      )
                    }
                  >
                    Download Draft
                  </button>
                  {model.conflict ? (
                    <button
                      className="button primary"
                      onClick={() => window.location.reload()}
                    >
                      Reload Latest
                    </button>
                  ) : (
                    <button
                      className="button primary"
                      onClick={async () => {
                        const result = await model.save(menu);
                        if (result.ok) notify("Draft saved.");
                      }}
                    >
                      Retry Save
                    </button>
                  )}
                </div>
              </div>
            )}
            {page === "analytics" ? (
              <VenueAnalytics
                venueId={venue.id}
                published={Boolean(state.published)}
              />
            ) : page === "orders" ? (
              <VenueOrders
                published={Boolean(state.published)}
                key={venue.id}
                venueId={venue.id}
                notify={notify}
                onPlan={() => navigate("plan")}
              />
            ) : page === "feedbacks" ? (
              <VenueFeedback
                key={venue.id}
                venueId={venue.id}
                published={Boolean(state.published)}
              />
            ) : page === "plan" ? (
              <YourPlan />
            ) : (
              <fieldset
                className="ws-page-controls"
                disabled={model.publishing}
              >
                <legend className="sr-only">Workspace Controls</legend>
                {page === "menu" ? (
                  <MenuEditor
                    menu={menu}
                    save={save}
                    notify={notify}
                    onDirtyChange={onDirtyChange}
                    onGoPlan={() => navigate("plan")}
                  />
                ) : page === "advertising" ? (
                  canAdvertise ? (
                    <Advertising
                      menu={menu}
                      save={save}
                      notify={notify}
                      onDirtyChange={onDirtyChange}
                      edit={adEdit}
                      onEdit={setAdEdit}
                    />
                  ) : (
                    <section className="ws-panel ws-settings-section ws-upgrade-panel">
                      <h1>Advertising</h1>
                      <p>
                        Feature an offer below your guest menu header with
                        Foleoo Pro.
                      </p>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => navigate("plan")}
                      >
                        View Your Plan
                      </button>
                    </section>
                  )
                ) : page === "qr" ? (
                  <QrStudio
                    key={venue.id}
                    canAssignLocations={session.user.plan === "pro"}
                    menu={menu}
                    save={save}
                    notify={notify}
                    onDirtyChange={onDirtyChange}
                    published={Boolean(state.published)}
                    onGoMenu={() => navigate("menu")}
                  />
                ) : (
                  <VenueSettings
                    menu={menu}
                    save={save}
                    notify={notify}
                    onDirtyChange={onDirtyChange}
                  />
                )}
              </fieldset>
            )}
          </main>
          {(page === "menu" || editingAd) && (
            <aside className="ws-draft-aside" aria-label="Draft Phone Preview">
              <div className="ws-draft-heading">
                <h2>
                  <Smartphone size={17} aria-hidden="true" />
                  Draft Preview
                </h2>
                <button
                  className="icon-button"
                  aria-label="Expand Draft Preview"
                  onClick={() => setPreview(true)}
                >
                  <Eye size={18} />
                </button>
              </div>
              <p>Updates with your draft. Publish to go live.</p>
              <DevicePreview
                device="phone"
                accent={menu.restaurant.accent}
                className="ws-sidebar-device"
              >
                <GuestMenu
                  menu={previewMenu}
                  preview
                  socialLinks={publicSocialLinks(menu.socialQr?.links)}
                />
              </DevicePreview>
              <div
                className={`ws-preview-save-state${model.unsaved || formDirty ? " is-unsaved" : ""}`}
                role="status"
              >
                {model.saving ? (
                  <LoaderCircle size={13} className="spin" aria-hidden="true" />
                ) : model.unsaved || formDirty ? (
                  <Info size={13} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={13} aria-hidden="true" />
                )}
                {model.saving
                  ? "Updating Preview…"
                  : model.unsaved || formDirty
                    ? "Unsaved Draft"
                    : "Saved Draft"}
              </div>
            </aside>
          )}
        </div>
      </div>
      {toast && (
        <div
          className={`ws-toast${toast.kind === "error" ? " is-error" : ""}`}
          role={toast.kind === "error" ? "alert" : "status"}
        >
          {toast.kind === "error" ? (
            <Info size={19} />
          ) : (
            <CheckCircle2 size={19} />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss Notification"
            onClick={() => setToast(null)}
          >
            <X size={17} />
          </button>
        </div>
      )}
      {preview && (
        <Dialog
          title="Draft Preview"
          onClose={() => setPreview(false)}
          wide={previewSize === "desktop"}
          headerContent={
            <div className="ws-preview-controls">
              <div className="ws-segmented">
                <button
                  type="button"
                  className={previewSize === "phone" ? "is-active" : ""}
                  aria-pressed={previewSize === "phone"}
                  onClick={() => setPreviewSize("phone")}
                >
                  Phone
                </button>
                <button
                  type="button"
                  className={`ws-desktop-preview-button${previewSize === "desktop" ? " is-active" : ""}`}
                  aria-pressed={previewSize === "desktop"}
                  onClick={() => setPreviewSize("desktop")}
                >
                  Laptop
                </button>
              </div>
              <span>
                {editingAd && formDirty ? "Unsaved Draft" : "Saved Draft"}
              </span>
            </div>
          }
        >
          <DevicePreview
            device={previewSize === "desktop" ? "laptop" : "phone"}
            accent={menu.restaurant.accent}
            className="ws-dialog-device"
          >
            <GuestMenu
              menu={previewMenu}
              preview
              socialLinks={publicSocialLinks(menu.socialQr?.links)}
            />
          </DevicePreview>
        </Dialog>
      )}
      {help && (
        <Dialog title="How Publishing Works" onClose={() => setHelp(false)}>
          <ol className="ws-help-steps">
            <li>
              <strong>Edit Your Draft</strong>
              <p>
                Item, availability, and venue changes are saved to your
                workspace.
              </p>
            </li>
            <li>
              <strong>Preview Your Menu</strong>
              <p>Check the saved draft on phone and laptop layouts.</p>
            </li>
            <li>
              <strong>Publish Changes</strong>
              <p>
                Your existing QR opens the updated menu. You do not need to
                reprint it.
              </p>
            </li>
          </ol>
        </Dialog>
      )}
    </div>
  );
}
