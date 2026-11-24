import type { Menu, QrDesign, Restaurant } from "../shared/menu.js";
import QRCode from "qrcode";
import { socialUrlError } from "../shared/social.js";

export function menuUrl(menu: Menu) {
  return `${(menu.qr.baseUrl || window.location.origin).replace(/\/$/, "")}/m/${menu.id}`;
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
) {
  const width = Math.max(...lines.map((line) => line.length));
  const font = Math.min(size, (maxWidth - width * spacing) / (width * 0.62));
  return lines
    .map(
      (line, index) =>
        `<text x="200" y="${y + index * lineHeight}" text-anchor="middle" font-family="${family}" font-size="${font}" ${bold ? 'font-weight="700"' : ""} letter-spacing="${spacing}" fill="${color}">${escape(line)}</text>`,
    )
    .join("");
}

export async function makePrintSvg(menu: Menu, design: QrDesign) {
  return makeQrCard(
    menu.restaurant.name,
    design,
    menuUrl({ ...menu, qr: design }),
    "menu",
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
) {
  const error = socialUrlError(url);
  if (error) throw new Error(error);
  return makeQrCard(venueName, design, new URL(url.trim()).href, "social");
}

async function makeQrCard(
  venueName: string,
  design: QrDesign,
  payload: string,
  kind: "menu" | "wifi" | "social",
) {
  const qr = await QRCode.toString(payload, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 4,
    color: { dark: design.color, light: "#ffffff" },
  });
  // Every layout keeps the same large QR and four-module white quiet zone.
  const inner = qr
    .replace(/<\?xml[^>]*>/, "")
    .replace("<svg ", '<svg x="61" y="201" width="278" height="278" ');
  const color = escape(design.color);
  const { template } = design;
  const darkHeader = template === "bold" || template === "split";
  const ink = darkHeader ? "#fffaf2" : color;
  const restaurantLines = twoLines(venueName.toUpperCase(), 29);
  const headingLines = twoLines(design.heading, 27);
  const subtitleLines = twoLines(design.subtitle, 48);
  const backgrounds: Record<QrDesign["template"], string> = {
    classic: `<rect width="400" height="560" fill="#faf9f5"/>
      <path d="M180 44H220" stroke="${color}" stroke-width="2"/>
      <rect x="45" y="187" width="310" height="306" rx="20" fill="#fff"/>
      <path d="M44 219V188H75M325 188H356V219M44 461V492H75M325 492H356V461" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.35"/>`,
    arch: `<rect width="400" height="560" fill="${color}"/>
      <path d="M18 542V200a182 182 0 0 1 364 0v342Z" fill="#fff8ec"/>
      <path d="M28 532V200a172 172 0 0 1 344 0v332" fill="none" stroke="${color}" opacity="0.15"/>
      <rect x="49" y="189" width="302" height="302" rx="18" fill="#fff"/>`,
    editorial: `<rect width="400" height="560" fill="#fbf8f0"/>
      <rect x="14" y="14" width="372" height="532" fill="none" stroke="${color}"/>
      <rect x="20" y="20" width="360" height="520" fill="none" stroke="${color}" stroke-width="0.5" opacity="0.4"/>
      <path d="M38 94H362M38 521H134M266 521H362" stroke="${color}" stroke-width="0.7"/>
      <path d="m200 25 5 5-5 5-5-5Z" fill="${color}"/>
      <rect x="49" y="189" width="302" height="302" rx="2" fill="#fff" stroke="${color}" stroke-width="0.5"/>`,
    bold: `<rect width="400" height="560" fill="${color}"/>
      <g fill="none" stroke="#fffaf2" opacity="0.12"><circle cx="388" cy="12" r="96"/><circle cx="388" cy="12" r="117"/><circle cx="12" cy="550" r="90"/></g>
      <rect x="48" y="188" width="304" height="304" rx="22" fill="#fff"/>`,
    split: `<rect width="400" height="560" fill="#f8f6ef"/>
      <path d="M0 0H400V213Q200 247 0 213Z" fill="${color}"/>
      <rect x="48" y="192" width="304" height="304" rx="20" fill="${color}" opacity="0.08"/>
      <rect x="48" y="186" width="304" height="304" rx="20" fill="#fff"/>
      <path d="M32 530H100M300 530H368" stroke="${color}" opacity="0.25"/>`,
    orbit: `<rect width="400" height="560" fill="#faf6ed"/>
      <g fill="none" stroke="${color}" opacity="0.16"><circle cx="-30" cy="-15" r="100"/><circle cx="-30" cy="-15" r="121"/><circle cx="410" cy="560" r="85"/><circle cx="410" cy="560" r="108"/></g>
      <circle cx="350" cy="48" r="8" fill="${color}" opacity="0.65"/>
      <path d="m37 129 5-10 5 10-5 10Z" fill="${color}" opacity="0.5"/>
      <rect x="48" y="188" width="304" height="304" rx="32" fill="#fff" stroke="${color}" stroke-width="0.7"/>`,
  };
  const serif =
    template === "arch" || template === "editorial" || template === "orbit";
  const footerInk = template === "bold" ? ink : color;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560" viewBox="0 0 400 560">
    ${backgrounds[template]}
    ${template === "editorial" ? "" : `<text x="200" y="32" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" letter-spacing="3" fill="${ink}" opacity="0.7">${kind === "wifi" ? "WELCOME" : kind === "social" ? "LET’S CONNECT" : "THE MENU"}</text>`}
    ${printText(restaurantLines, restaurantLines.length > 1 && template !== "arch" ? 61 : 72, 15, 18, ink, "Arial,sans-serif", 1.6, true, template === "arch" ? 220 : 330)}
    ${printText(headingLines, headingLines.length > 1 ? 116 : 132, 31, 31, ink, serif ? "Georgia,serif" : "Arial,sans-serif", -0.5, !serif)}
    ${printText(subtitleLines, subtitleLines.length > 1 ? 169 : 179, 13, 15, ink, "Arial,sans-serif")}
    ${inner}
    <text x="200" y="509" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" font-weight="700" letter-spacing="2.2" fill="${footerInk}">${kind === "wifi" ? "SCAN TO JOIN WI-FI" : kind === "social" ? "SCAN TO CONNECT" : "SCAN TO VIEW OUR MENU"}</text>
    <text x="200" y="536" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" fill="${footerInk}" opacity="0.65">${kind === "menu" ? "Menu by Foleoo" : "Made with Foleoo"}</text>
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
