import type { OrderLocation } from "../shared/order-locations.js";
import type { Menu, QrDesign, Restaurant } from "../shared/menu.js";
import QRCode from "qrcode";
import {
  socialPlatforms,
  socialPlatformColors,
  type SocialPlatform,
} from "../shared/social.js";
import { contrastText } from "./menu-utils.js";
import manrope from "./qr-assets/manrope.json" with { type: "json" };
import socialIcons from "./qr-assets/social-icons.json" with { type: "json" };

// Keep at least 5:1 contrast against the QR's white quiet zone. Light custom
// colours remain in the artwork while the actual code uses a darker shade.
export function qrPrintInk(color: string) {
  const channels = color
    .slice(1)
    .match(/.{2}/g)!
    .map((value) => parseInt(value, 16));
  const luminance = () =>
    channels.reduce((sum, value, index) => {
      const srgb = value / 255;
      return (
        sum +
        (srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4) *
          [0.2126, 0.7152, 0.0722][index]!
      );
    }, 0);
  while (luminance() > 0.16) {
    channels.forEach((value, index) => {
      channels[index] = Math.floor(value * 0.9);
    });
  }
  return `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

export function menuPath(id: string, locationId?: string) {
  return (
    "/m/" +
    encodeURIComponent(id) +
    (locationId ? "?location=" + encodeURIComponent(locationId) : "")
  );
}
export function menuUrl(menu: Menu, locationId?: string) {
  return `${(menu.qr.baseUrl || window.location.origin).replace(/\/$/, "")}${menuPath(menu.id, locationId)}`;
}

export function socialHubUrl(menu: Menu) {
  return `${(menu.qr.baseUrl || window.location.origin).replace(/\/$/, "")}/s/${encodeURIComponent(menu.id)}`;
}

const escape = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      (
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        }) as Record<string, string>
      )[char]!,
  );

function displayedBadgeSize(count: number) {
  return count === 1 ? 44 : 40;
}

function twoLines(value: string, threshold: number) {
  if (value.length <= threshold) return [value];
  const middle = Math.ceil(value.length / 2);
  const before = value.lastIndexOf(" ", middle);
  const after = value.indexOf(" ", middle);
  const split =
    before > middle - 8
      ? before
      : after > 0 && after < middle + 8
        ? after
        : middle;
  return [value.slice(0, split).trim(), value.slice(split).trim()];
}

function printText(
  lines: string[],
  y: number,
  size: number,
  lineHeight: number,
  color: string,
  family: string,
  spacing = 0,
  bold = false,
  maxWidth = 330,
  centerX = 200,
) {
  const width = Math.max(...lines.map((line) => line.length));
  const font = Math.min(size, (maxWidth - width * spacing) / (width * 0.62));
  return lines
    .map(
      (line, index) =>
        `<text x="${centerX}" y="${y + index * lineHeight}" text-anchor="middle" font-family="${family}" font-size="${font}" font-weight="${bold ? 600 : 400}" letter-spacing="${spacing}" fill="${color}">${escape(line)}</text>`,
    )
    .join("");
}

export async function makePrintSvg(
  menu: Menu,
  design: QrDesign,
  location?: OrderLocation,
) {
  return makeQrCard(
    menu.restaurant.name,
    design,
    menuUrl({ ...menu, qr: design }, location?.id),
    "menu",
    [],
    location?.name,
  );
}

// Wi-Fi payload format: https://github.com/zxing/zxing/wiki/Barcode-Contents#wi-fi-network-config-android-ios-11
export function wifiPayload(
  network: Pick<Restaurant, "wifi" | "wifiPassword">,
) {
  if (!network.wifi.trim()) throw new Error("Enter a network name first.");
  const escapeField = (value: string) => value.replace(/[\\;,:\"]/g, "\\$&");
  const ssid = escapeField(network.wifi);
  return network.wifiPassword
    ? `WIFI:T:WPA;S:${ssid};P:${escapeField(network.wifiPassword)};;`
    : `WIFI:T:nopass;S:${ssid};;`;
}

export async function makeWifiPrintSvg(
  restaurant: Pick<Restaurant, "name" | "wifi" | "wifiPassword">,
  design: QrDesign,
) {
  return makeQrCard(
    restaurant.name,
    { ...design, subtitle: design.subtitle || restaurant.wifi },
    wifiPayload(restaurant),
    "wifi",
  );
}

export async function makeSocialPrintSvg(
  venueName: string,
  design: QrDesign,
  url: string,
  platformsOrPlatform: SocialPlatform[] | SocialPlatform = ["website"],
) {
  let target: URL;
  try {
    target = new URL(url.trim());
  } catch {
    throw new Error("Use a valid HTTP or HTTPS social page link.");
  }
  if (
    !["https:", "http:"].includes(target.protocol) ||
    !target.hostname ||
    target.username ||
    target.password
  )
    throw new Error("Use a valid HTTP or HTTPS social page link.");
  const displayedPlatforms = [
    ...new Set(
      typeof platformsOrPlatform === "string"
        ? [platformsOrPlatform]
        : platformsOrPlatform,
    ),
  ].slice(0, 4);
  if (!displayedPlatforms.length)
    throw new Error("Select at least one social icon for the printed card.");
  const matchingPlatformName = displayedPlatforms.some(
    (platform) =>
      socialPlatforms.find(({ id }) => id === platform)?.name.toLowerCase() ===
      design.subtitle.trim().toLowerCase(),
  );
  return makeQrCard(
    venueName,
    matchingPlatformName ? { ...design, subtitle: "" } : design,
    target.href,
    "social",
    displayedPlatforms,
  );
}

async function makeQrCard(
  venueName: string,
  design: QrDesign,
  payload: string,
  kind: "menu" | "wifi" | "social",
  platforms: SocialPlatform[] = [],
  locationName?: string,
) {
  const hasBadge = kind === "wifi" || platforms.length > 0;
  const readableColor = qrPrintInk(design.color);
  const qr = await QRCode.toString(payload, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 4,
    color: { dark: readableColor, light: "#ffffff" },
  });
  // The badge overlaps the panel, outside the QR's four-module quiet zone.
  const qrPosition = hasBadge
    ? 'x="77" y="238" width="246" height="246"'
    : 'x="61" y="201" width="278" height="278"';
  const inner = qr
    .replace(/<\?xml[^>]*>/, "")
    .replace("<svg ", `<svg ${qrPosition} `);
  const color = escape(design.color);
  const { template } = design;
  const darkHeader = template === "bold" || template === "split";
  const ink = darkHeader ? contrastText(design.color) : readableColor;
  const restaurantLines = twoLines(venueName.toUpperCase(), 29);
  const headingLines = twoLines(design.heading, 20);
  const subtitleLines = twoLines(design.subtitle, 48);
  const panelTop = hasBadge ? 204 : 188;
  const panelHeight = 492 - panelTop;
  const backgrounds: Record<QrDesign["template"], string> = {
    classic: `<rect width="400" height="560" fill="#faf9f5"/>
      <path d="M180 44H220" stroke="${color}" stroke-width="2"/>
      <rect x="45" y="${panelTop}" width="310" height="${panelHeight}" rx="20" fill="#fff"/>
      <path d="M44 ${panelTop + 31}V${panelTop}H75M325 ${panelTop}H356V${panelTop + 31}M44 461V492H75M325 492H356V461" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.35"/>`,
    arch: `<rect width="400" height="560" fill="${color}"/>
      <path d="M18 542V200a182 182 0 0 1 364 0v342Z" fill="#fff8ec"/>
      <path d="M28 532V200a172 172 0 0 1 344 0v332" fill="none" stroke="${color}" opacity="0.15"/>
      <rect x="49" y="${panelTop}" width="302" height="${panelHeight}" rx="18" fill="#fff"/>`,
    editorial: `<rect width="400" height="560" fill="#fbf8f0"/>
      <rect x="14" y="14" width="372" height="532" fill="none" stroke="${color}"/>
      <rect x="20" y="20" width="360" height="520" fill="none" stroke="${color}" stroke-width="0.5" opacity="0.4"/>
      <path d="M38 84H362M38 521H134M266 521H362" stroke="${color}" stroke-width="0.7"/>
      <path d="m200 25 5 5-5 5-5-5Z" fill="${color}"/>
      <rect x="49" y="${panelTop}" width="302" height="${panelHeight}" rx="2" fill="#fff" stroke="${color}" stroke-width="0.5"/>`,
    bold: `<rect width="400" height="560" fill="${color}"/>
      <g fill="none" stroke="#fffaf2" opacity="0.12"><circle cx="388" cy="12" r="96"/><circle cx="388" cy="12" r="117"/><circle cx="12" cy="550" r="90"/></g>
      <rect x="48" y="${panelTop}" width="304" height="${panelHeight}" rx="22" fill="#fff"/>`,
    split: `<rect width="400" height="560" fill="#f8f6ef"/>
      <path d="M0 0H400V213Q200 247 0 213Z" fill="${color}"/>
      <rect x="48" y="${panelTop + 6}" width="304" height="${panelHeight}" rx="20" fill="${color}" opacity="0.08"/>
      <rect x="48" y="${panelTop}" width="304" height="${panelHeight}" rx="20" fill="#fff"/>
      <path d="M32 530H100M300 530H368" stroke="${color}" opacity="0.25"/>`,
    orbit: `<rect width="400" height="560" fill="#faf6ed"/>
      <g fill="none" stroke="${color}" opacity="0.16"><circle cx="-30" cy="-15" r="100"/><circle cx="-30" cy="-15" r="121"/><circle cx="410" cy="560" r="85"/><circle cx="410" cy="560" r="108"/></g>
      <circle cx="350" cy="48" r="8" fill="${color}" opacity="0.65"/>
      <path d="m37 129 5-10 5 10-5 10Z" fill="${color}" opacity="0.5"/>
      <rect x="48" y="${panelTop}" width="304" height="${panelHeight}" rx="32" fill="#fff" stroke="${color}" stroke-width="0.7"/>`,
  };
  const footerInk = template === "bold" ? ink : readableColor;
  const family = "Manrope,Arial,sans-serif";
  const wifiIconPaths =
    '<path d="M2 8.8a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>';
  const iconBadge = hasBadge
    ? kind === "wifi"
      ? `<g data-icon="wifi" transform="translate(178 182)" color="${readableColor}">
        <rect width="44" height="44" rx="14" fill="#fff" stroke="${readableColor}" stroke-opacity="0.18"/>
        <rect x="3" y="3" width="38" height="38" rx="11" fill="currentColor" opacity="0.07"/>
        <svg x="6" y="6" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${wifiIconPaths}</svg>
      </g>`
      : (() => {
          const size = displayedBadgeSize(platforms.length);
          const gap = platforms.length > 1 ? 6 : 0;
          const total = platforms.length * size + (platforms.length - 1) * gap;
          const start = 200 - total / 2;
          return platforms
            .map((platform, index) => {
              const inset = size <= 40 ? 4 : 6;
              const iconSize = size - inset * 2;
              const brandColor = socialPlatformColors[platform];
              const gradientId = `foleoo-social-instagram-${index}`;
              const instagramGradient =
                platform === "instagram"
                  ? `<defs><linearGradient id="${gradientId}" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#FEDA75"/><stop offset="32%" stop-color="#FA7E1E"/><stop offset="62%" stop-color="#D62976"/><stop offset="82%" stop-color="#962FBF"/><stop offset="100%" stop-color="#4F5BD5"/></linearGradient></defs>`
                  : "";
              const iconStroke =
                platform === "instagram" ? `url(#${gradientId})` : brandColor;
              return `<g data-platform="${platform}" transform="translate(${start + index * (size + gap)} 182)" color="${brandColor}">
                <rect width="${size}" height="${size}" rx="${size <= 40 ? 12 : 14}" fill="#fff" stroke="${brandColor}" stroke-opacity="0.24"/>
                <rect x="3" y="3" width="${size - 6}" height="${size - 6}" rx="${size <= 40 ? 9 : 11}" fill="${brandColor}" opacity="0.07"/>
                <svg x="${inset}" y="${inset}" width="${iconSize}" height="${iconSize}" viewBox="0 0 24 24" fill="none" stroke="${iconStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${instagramGradient}${socialIcons[platform]}</svg>
              </g>`;
            })
            .join("");
        })()
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560" viewBox="0 0 400 560">
    <defs><style>${manrope.css}</style></defs>
    ${backgrounds[template]}
    ${template === "editorial" ? "" : `<text x="200" y="32" text-anchor="middle" font-family="${family}" font-size="9" font-weight="500" letter-spacing="2.5" fill="${ink}" opacity="0.7">${kind === "wifi" ? "WELCOME" : kind === "social" ? "LET’S CONNECT" : "THE MENU"}</text>`}
    ${printText(restaurantLines, restaurantLines.length > 1 && template !== "arch" ? 61 : 72, 14, 18, ink, family, 1.3, true, template === "arch" ? 220 : 330)}
    ${printText(headingLines, headingLines.length > 1 ? (hasBadge ? 110 : 115) : 132, hasBadge && headingLines.length > 1 ? 30 : 33, hasBadge ? 29 : 33, ink, family, -0.8, true)}
    ${printText(subtitleLines, hasBadge ? (subtitleLines.length > 1 ? 157 : 169) : subtitleLines.length > 1 ? 169 : 178, hasBadge && subtitleLines.length > 1 ? 11 : 12, 14, ink, family)}
    ${inner}
    ${iconBadge}
    <text x="200" y="509" text-anchor="middle" font-family="${family}" font-size="10" font-weight="600" letter-spacing="1.8" fill="${footerInk}">${kind === "wifi" ? "SCAN TO JOIN WI-FI" : kind === "social" ? "SCAN TO CONNECT" : "SCAN TO VIEW OUR MENU"}</text>
    <text x="200" y="536" text-anchor="middle" font-family="${family}" font-size="${locationName ? 13 : 10}" font-weight="${locationName ? 600 : 400}" fill="${footerInk}" opacity="${locationName ? 1 : 0.65}">${locationName ? escape(locationName) : kind === "menu" ? "Menu by Foleoo" : "Made with Foleoo"}</text>
  </svg>`;
}

export async function downloadQrCard(
  content: string,
  filename: string,
  format: "svg" | "png",
) {
  if (format === "svg") {
    download(content, `${filename}.svg`, "image/svg+xml");
    return;
  }
  const objectUrl = URL.createObjectURL(
    new Blob([content], { type: "image/svg+xml" }),
  );
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Unable to load the QR artwork."));
      image.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 2240;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create the QR image.");
    context.drawImage(image, 0, 0, 1600, 2240);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value
            ? resolve(value)
            : reject(new Error("Unable to export the QR image.")),
        "image/png",
      ),
    );
    const pngUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = pngUrl;
    link.download = `${filename}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(pngUrl), 10000);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
