import { useCallback, useEffect, useState } from "react";
import { Info } from "lucide-react";
import type { QrDesign, SocialQr } from "../../shared/menu.js";
import {
  socialPlatforms,
  socialUrlError,
  type SocialPlatform,
} from "../../shared/social.js";
import { makePrintSvg, makeSocialPrintSvg, makeWifiPrintSvg } from "../qr.js";
import { menuSnapshot } from "../menu-utils.js";
import { Field } from "../ui/common.js";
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
}: QrEditorProps & { published: boolean; onGoMenu: () => void }) {
  const [design, setDesign] = useState(menu.qr);
  const dirty = menuSnapshot(design) !== menuSnapshot(menu.qr);
  useDirty(dirty, onDirtyChange);
  const generate = useCallback(
    (next: QrDesign) => makePrintSvg(menu, next),
    [menu],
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
        guestMenuUrl={published ? `/m/${menu.id}` : undefined}
        design={design}
        onChange={setDesign}
        generate={generate}
        onSave={() => save({ ...menu, qr: design })}
        dirty={dirty}
        canExport={published}
        emptyText="Your menu QR preview will appear here."
        venueName={menu.restaurant.name}
        filename={`foleoo-menu-${menu.id}`}
        label="Menu"
        notify={notify}
      />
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
    design: { ...menu.qr, heading: "Follow Us", subtitle: "" },
  }));
  const [config, setConfig] = useState(menu.socialQr ?? initialConfig);
  const dirty =
    menuSnapshot(config) !== menuSnapshot(menu.socialQr ?? initialConfig);
  useDirty(dirty, onDirtyChange);
  const platform = socialPlatforms.find(({ id }) => id === config.platform)!;
  const url = config.links[config.platform];
  const urlError = socialUrlError(url);
  const generate = useCallback(
    (design: QrDesign) =>
      makeSocialPrintSvg(
        menu.restaurant.name,
        { ...design, subtitle: design.subtitle || platform.name },
        url,
      ),
    [menu.restaurant.name, platform.name, url],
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
        const next = { ...config, links };
        setConfig(next);
        return save({ ...menu, socialQr: next });
      }}
      dirty={dirty}
      canGenerate={!urlError}
      emptyText="Add a full profile or website link to preview your social QR."
      venueName={menu.restaurant.name}
      filename={`foleoo-${config.platform}-${menu.id}`}
      label="Social Media"
      notify={notify}
    >
      <section className="ws-form-section ws-qr-setup">
        <h2>Connect with Customers</h2>
        <Field label="Platform">
          <select
            value={config.platform}
            onChange={(e) =>
              setConfig({
                ...config,
                platform: e.target.value as SocialPlatform,
              })
            }
          >
            {socialPlatforms.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={
            config.platform === "website"
              ? "Website URL"
              : "Profile or Page URL"
          }
        >
          <input
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={url}
            maxLength={2048}
            placeholder={platform.placeholder}
            aria-invalid={Boolean(url && urlError)}
            onChange={(e) =>
              setConfig({
                ...config,
                links: { ...config.links, [config.platform]: e.target.value },
              })
            }
          />
        </Field>
        {url && urlError && (
          <p className="form-error" role="alert">
            {urlError}
          </p>
        )}
        <p className="ws-field-hint">
          One QR opens one profile or website. Your links are saved separately
          for each platform.
        </p>
      </section>
    </QrCardEditor>
  );
}
