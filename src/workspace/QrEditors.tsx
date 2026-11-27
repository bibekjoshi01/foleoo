import type { OrderLocation } from "../../shared/order-locations.js";
import LocationQrPicker from "./LocationQrPicker.js";
import { useCallback, useEffect, useState } from "react";
import { Info } from "lucide-react";
import type { QrDesign, SocialQr } from "../../shared/menu.js";
import {
  socialPlatforms,
  socialQrDisplayPlatforms,
  socialUrlError,
  type SocialPlatform,
} from "../../shared/social.js";
import {
  makePrintSvg,
  menuPath,
  makeSocialPrintSvg,
  makeWifiPrintSvg,
  socialHubUrl,
} from "../qr.js";
import { menuSnapshot } from "../menu-utils.js";
import { Field } from "../ui/common.js";
import SocialIcon from "../ui/SocialIcon.js";
import QrCardEditor from "./QrCardEditor.js";
import type { EditorProps } from "./types.js";

type QrEditorProps = EditorProps & {
  active: boolean;
  saveTarget: HTMLDivElement | null;
};
function useDirty(dirty: boolean, onDirtyChange: EditorProps["onDirtyChange"]) {
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
}
export function MenuQrEditor({
  menu,
  save,
  notify,
  onDirtyChange,
  active,
  saveTarget,
  published,
  onGoMenu,
  location,
  onLocationChange,
  canAssignLocations,
}: QrEditorProps & {
  location?: OrderLocation;
  onLocationChange: (location?: OrderLocation) => void;
  canAssignLocations: boolean;
  published: boolean;
  onGoMenu: () => void;
}) {
  const [design, setDesign] = useState(menu.qr);
  const dirty = menuSnapshot(design) !== menuSnapshot(menu.qr);
  useDirty(dirty, onDirtyChange);
  const generate = useCallback(
    (next: QrDesign) => makePrintSvg(menu, next, location),
    [menu, location],
  );
  return (
    <>
      {!published && (
        <div className="ws-notice">
          <Info size={19} />
          <div>
            <strong>Publish Your Menu First</strong>
            <p>Add your items and publish before downloading your menu QR.</p>
          </div>
          <button type="button" className="button secondary" onClick={onGoMenu}>
            Go to Menu
          </button>
        </div>
      )}
      <QrCardEditor
        active={active}
        saveTarget={saveTarget}
        guestMenuUrl={published ? menuPath(menu.id, location?.id) : undefined}
        design={design}
        onChange={setDesign}
        generate={generate}
        onSave={() => save({ ...menu, qr: design })}
        dirty={dirty}
        canExport={published}
        emptyText="Your menu QR preview will appear here."
        venueName={menu.restaurant.name}
        filename={`foleoo-menu-${menu.id}${location ? "-" + location.name.replace(/[^\p{L}\p{N}_-]+/gu, "-") + "-" + location.id.slice(0, 8) : ""}`}
        label="Menu"
        notify={notify}
      >
        {canAssignLocations && (
          <LocationQrPicker
            venueId={menu.id}
            selected={location}
            onChange={onLocationChange}
          />
        )}
      </QrCardEditor>
    </>
  );
}
export function WifiQrEditor({
  menu,
  save,
  notify,
  onDirtyChange,
  active,
  saveTarget,
}: QrEditorProps) {
  const [initialDesign] = useState<QrDesign>(() => ({
    ...menu.qr,
    heading: "Guest Wi-Fi",
    subtitle: "",
  }));
  const [design, setDesign] = useState(menu.wifiQr ?? initialDesign);
  const [network, setNetwork] = useState({
    wifi: menu.restaurant.wifi,
    wifiPassword: menu.restaurant.wifiPassword,
  });
  const dirty =
    menuSnapshot(design) !== menuSnapshot(menu.wifiQr ?? initialDesign) ||
    network.wifi !== menu.restaurant.wifi ||
    network.wifiPassword !== menu.restaurant.wifiPassword;
  useDirty(dirty, onDirtyChange);
  const generate = useCallback(
    (next: QrDesign) =>
      makeWifiPrintSvg({ name: menu.restaurant.name, ...network }, next),
    [menu.restaurant.name, network],
  );
  return (
    <QrCardEditor
      active={active}
      saveTarget={saveTarget}
      design={design}
      onChange={setDesign}
      generate={generate}
      onSave={() =>
        save({
          ...menu,
          wifiQr: design,
          restaurant: { ...menu.restaurant, ...network },
        })
      }
      dirty={dirty}
      canGenerate={Boolean(network.wifi.trim())}
      emptyText="Enter your network name to preview a Wi-Fi QR."
      venueName={menu.restaurant.name}
      filename={`foleoo-wifi-${menu.id}`}
      label="Wi-Fi"
      notify={notify}
    >
      <section className="ws-form-section ws-qr-setup">
        <h2>Guest Wi-Fi</h2>
        <Field label="Network Name">
          <input
            autoComplete="off"
            maxLength={100}
            value={network.wifi}
            placeholder="Your guest network"
            onChange={(e) => setNetwork({ ...network, wifi: e.target.value })}
          />
        </Field>
        <Field label="Guest Password" hint="Leave blank for an open network.">
          <input
            type="text"
            autoComplete="off"
            maxLength={100}
            value={network.wifiPassword}
            placeholder="Guest network password"
            onChange={(e) =>
              setNetwork({ ...network, wifiPassword: e.target.value })
            }
          />
        </Field>
        <p className="ws-field-hint">
          Save and publish to update Wi-Fi on your guest menu. Download a new
          card if the network details change.
        </p>
      </section>
    </QrCardEditor>
  );
}
export function SocialQrEditor({
  menu,
  save,
  notify,
  onDirtyChange,
  active,
  saveTarget,
}: QrEditorProps) {
  const normalize = (value: SocialQr): SocialQr => ({
    ...value,
    displayPlatforms: socialQrDisplayPlatforms(value),
  });
  const [initialConfig] = useState<SocialQr>(() => ({
    platform: "instagram",
    links: {
      instagram: "",
      facebook: "",
      tiktok: "",
      youtube: "",
      whatsapp: "",
      website: "",
    },
    displayPlatforms: [],
    design: { ...menu.qr, heading: "Follow Us", subtitle: "" },
  }));
  const [config, setConfig] = useState(() =>
    normalize(menu.socialQr ?? initialConfig),
  );
  const normalizedSaved = normalize(menu.socialQr ?? initialConfig);
  const dirty = menuSnapshot(config) !== menuSnapshot(normalizedSaved);
  useDirty(dirty, onDirtyChange);
  const displayedPlatforms = config.displayPlatforms ?? [];
  const canGenerate =
    displayedPlatforms.length > 0 &&
    displayedPlatforms.every(
      (id) => config.links[id]?.trim() && !socialUrlError(config.links[id]),
    );
  const updateLink = (id: SocialPlatform, value: string) => {
    const displayed = displayedPlatforms.filter(
      (platform) => platform !== id || Boolean(value.trim()),
    );
    if (value.trim() && !displayed.includes(id) && displayed.length < 4)
      displayed.push(id);
    setConfig({
      ...config,
      platform: displayed[0] ?? config.platform,
      links: { ...config.links, [id]: value },
      displayPlatforms: displayed,
    });
  };
  const toggleDisplayPlatform = (id: SocialPlatform, checked: boolean) => {
    const displayed = checked
      ? [...displayedPlatforms, id].slice(0, 4)
      : displayedPlatforms.filter((platform) => platform !== id);
    setConfig({
      ...config,
      platform: displayed[0] ?? config.platform,
      displayPlatforms: displayed,
    });
  };
  const generate = useCallback(
    (design: QrDesign) =>
      makeSocialPrintSvg(
        menu.restaurant.name,
        design,
        socialHubUrl(menu),
        displayedPlatforms,
      ),
    [menu, displayedPlatforms],
  );
  return (
    <QrCardEditor
      active={active}
      saveTarget={saveTarget}
      design={config.design}
      onChange={(design) => setConfig({ ...config, design })}
      generate={generate}
      onSave={async () => {
        const invalid = socialPlatforms.find(
          ({ id }) => config.links[id] && socialUrlError(config.links[id]),
        );
        if (invalid) {
          setConfig({ ...config, platform: invalid.id });
          return {
            ok: false,
            message: `Check the ${invalid.name} link. ${socialUrlError(config.links[invalid.id])}`,
          };
        }
        const links = Object.fromEntries(
          Object.entries(config.links).map(([key, value]) => [
            key,
            value.trim(),
          ]),
        ) as SocialQr["links"];
        const next = {
          ...config,
          displayPlatforms: displayedPlatforms,
          platform: displayedPlatforms[0] ?? config.platform,
          links,
        };
        setConfig(next);
        return save({ ...menu, socialQr: next });
      }}
      dirty={dirty}
      canGenerate={canGenerate}
      canExport={!dirty}
      emptyText="Add a social link, then choose which icons appear on the printed card."
      venueName={menu.restaurant.name}
      filename={`foleoo-social-${menu.id}`}
      label="Social Media"
      notify={notify}
    >
      <section className="ws-form-section ws-qr-setup">
        <h2>Connect with Customers</h2>
        <p className="ws-field-hint">
          Add as many links as you use. One QR opens a page with all your links.
        </p>
        <div className="ws-social-fields">
          {socialPlatforms.map(({ id, name, placeholder }) => {
            const value = config.links[id];
            const error = value ? socialUrlError(value) : "";
            return (
              <Field key={id} label={name}>
                <input
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={value}
                  maxLength={2048}
                  placeholder={placeholder}
                  aria-invalid={Boolean(error)}
                  onChange={(event) => updateLink(id, event.target.value)}
                />
                {error && (
                  <small className="form-error" role="alert">
                    {error}
                  </small>
                )}
              </Field>
            );
          })}
        </div>
        <div className="ws-social-print-selection">
          <div className="ws-social-print-heading">
            <strong>Icons on Printed Card</strong>
            <span>{displayedPlatforms.length} of 4</span>
          </div>
          <p className="ws-field-hint">
            Choose up to four. These icons sit beside the QR code.
          </p>
          <div className="ws-social-platform-options">
            {socialPlatforms.map(({ id, name }) => {
              const available = Boolean(config.links[id].trim());
              const checked = displayedPlatforms.includes(id);
              return (
                <label
                  key={id}
                  className={`ws-social-platform-option${checked ? " is-selected" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={
                      !available || (!checked && displayedPlatforms.length >= 4)
                    }
                    onChange={(event) =>
                      toggleDisplayPlatform(id, event.target.checked)
                    }
                  />
                  <SocialIcon platform={id} size={19} />
                  <span>{name}</span>
                </label>
              );
            })}
          </div>
        </div>
        {displayedPlatforms.length > 0 && !canGenerate && (
          <p className="form-error" role="alert">
            Check each selected link before previewing the QR.
          </p>
        )}
        <p className="ws-field-hint">
          Guests can open every saved link from your social page, even if it
          isn’t selected for the printed card.
        </p>
      </section>
    </QrCardEditor>
  );
}
