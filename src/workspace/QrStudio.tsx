import type { OrderLocation } from "../../shared/order-locations.js";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { QrCode, Share2, ShoppingBag, Wifi } from "lucide-react";
import { MenuQrEditor, SocialQrEditor, WifiQrEditor } from "./QrEditors.js";
import TableDisplays from "./TableDisplays.js";
import type { EditorProps } from "./types.js";

const tabs = [
  { id: "menu", label: "Menu", icon: QrCode },
  { id: "wifi", label: "Wi-Fi", icon: Wifi },
  { id: "social", label: "Social Media", icon: Share2 },
] as const;
type Tab = (typeof tabs)[number]["id"];
export default function QrStudio({
  menu,
  save,
  notify,
  onDirtyChange,
  published,
  onGoMenu,
  canAssignLocations,
}: EditorProps & {
  canAssignLocations: boolean;
  published: boolean;
  onGoMenu: () => void;
}) {
  const [selectedLocation, setLocation] = useState<OrderLocation>();
  const location = canAssignLocations ? selectedLocation : undefined;
  const [active, setActive] = useState<Tab>(() => {
    const value = new URLSearchParams(window.location.search).get("qrTab");
    return value === "wifi" || value === "social" ? value : "menu";
  });
  const [dirty, setDirty] = useState({
    menu: false,
    wifi: false,
    social: false,
  });
  const [saveTarget, setSaveTarget] = useState<HTMLDivElement | null>(null);
  const [showDisplays, setShowDisplays] = useState(false);
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const menuDirty = useCallback(
    (value: boolean) => setDirty((current) => ({ ...current, menu: value })),
    [],
  );
  const wifiDirty = useCallback(
    (value: boolean) => setDirty((current) => ({ ...current, wifi: value })),
    [],
  );
  const socialDirty = useCallback(
    (value: boolean) => setDirty((current) => ({ ...current, social: value })),
    [],
  );
  useEffect(() => {
    onDirtyChange(dirty.menu || dirty.wifi || dirty.social);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  function select(tab: Tab) {
    setActive(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("qrTab", tab);
    window.history.replaceState(null, "", url);
  }
  const props = { menu, save, notify, saveTarget };
  return (
    <>
      <div className="ws-page-heading">
        <div>
          <h1>QR Code</h1>
          <p>Create QR cards for your menu, Wi-Fi and social pages.</p>
        </div>
        <button
          type="button"
          className="button ws-order-displays"
          onClick={() => setShowDisplays(true)}
        >
          <ShoppingBag size={17} aria-hidden="true" />
          Buy Displays
        </button>
      </div>
      <div className="ws-qr-toolbar">
        <div className="ws-qr-tabs" role="tablist" aria-label="QR Type">
          {tabs.map((tab, index) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${id}-${tab.id}-tab`}
              aria-controls={`${id}-${tab.id}-panel`}
              aria-selected={active === tab.id}
              tabIndex={active === tab.id ? 0 : -1}
              ref={(button) => {
                buttons.current[index] = button;
              }}
              onClick={() => select(tab.id)}
              onKeyDown={(event) => {
                let next = index;
                if (event.key === "ArrowRight")
                  next = (index + 1) % tabs.length;
                else if (event.key === "ArrowLeft")
                  next = (index + tabs.length - 1) % tabs.length;
                else if (event.key === "Home") next = 0;
                else if (event.key === "End") next = tabs.length - 1;
                else return;
                event.preventDefault();
                select(tabs[next]!.id);
                buttons.current[next]?.focus();
              }}
            >
              <tab.icon size={17} aria-hidden="true" />
              <span>{tab.label}</span>
              {dirty[tab.id] && (
                <span
                  className="ws-qr-tab-dirty"
                  role="img"
                  aria-label="Unsaved Changes"
                />
              )}
            </button>
          ))}
        </div>
        <div className="ws-qr-heading-actions" ref={setSaveTarget} />
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${id}-${tab.id}-panel`}
          aria-labelledby={`${id}-${tab.id}-tab`}
          hidden={active !== tab.id}
        >
          {tab.id === "menu" ? (
            <MenuQrEditor
              {...props}
              active={active === "menu"}
              onDirtyChange={menuDirty}
              location={location}
              onLocationChange={setLocation}
              canAssignLocations={canAssignLocations}
              published={published}
              onGoMenu={onGoMenu}
            />
          ) : tab.id === "wifi" ? (
            <WifiQrEditor
              {...props}
              active={active === "wifi"}
              onDirtyChange={wifiDirty}
            />
          ) : (
            <SocialQrEditor
              {...props}
              active={active === "social"}
              onDirtyChange={socialDirty}
            />
          )}
        </div>
      ))}
      {showDisplays && (
        <TableDisplays
          menu={menu}
          location={location}
          onClose={() => setShowDisplays(false)}
        />
      )}
    </>
  );
}
