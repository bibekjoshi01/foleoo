import type { Menu, QrDesign } from "../shared/menu.js";
import QRCode from "qrcode";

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
) {
  const width = Math.max(...lines.map((line) => line.length));
  const font = Math.min(size, (330 - width * spacing) / (width * 0.62));
  return lines
    .map(
      (line, index) =>
        `<text x="200" y="${y + index * lineHeight}" text-anchor="middle" font-family="${family}" font-size="${font}" ${bold ? 'font-weight="700"' : ""} letter-spacing="${spacing}" fill="${color}">${escape(line)}</text>`,
    )
    .join("");
}

export async function makePrintSvg(menu: Menu, design: QrDesign) {
  const qr = await QRCode.toString(menuUrl({ ...menu, qr: design }), {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 4,
    color: { dark: design.color, light: "#ffffff" },
  });
  const inner = qr
    .replace(/<\?xml[^>]*>/, "")
    .replace("<svg ", '<svg x="65" y="180" width="270" height="270" ');
  const color = escape(design.color);
  const arch = design.template === "arch";
  const editorial = design.template === "editorial";
  const restaurantLines = twoLines(menu.restaurant.name.toUpperCase(), 29);
  const headingLines = twoLines(design.heading, 27);
  const subtitleLines = twoLines(design.subtitle, 48);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560" viewBox="0 0 400 560">
    <rect width="400" height="560" rx="${arch ? 0 : 10}" fill="${arch ? color : "#fff"}"/>
    ${arch ? '<path d="M26 540V196a174 174 0 0 1 348 0v344Z" fill="#fffaf2"/>' : `<rect x="15" y="15" width="370" height="530" rx="5" fill="none" stroke="${color}" stroke-width="${editorial ? 1 : 0}"/>`}
    ${printText(restaurantLines, restaurantLines.length > 1 ? 52 : 63, 14, 17, color, "Arial,sans-serif", restaurantLines.length > 1 ? 0.7 : 2, true)}
    ${editorial ? `<path d="M45 88H355M45 500H355" stroke="${color}" stroke-width="0.7"/>` : ""}
    ${printText(headingLines, headingLines.length > 1 ? 119 : 135, headingLines.length > 1 ? 25 : 31, 27, color, "Georgia,serif")}
    ${printText(subtitleLines, subtitleLines.length > 1 ? 166 : 172, subtitleLines.length > 1 ? 12 : 14, 14, color, "Arial,sans-serif")}
    ${inner}
    <text x="200" y="482" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="700" letter-spacing="3" fill="${color}">SCAN TO VIEW OUR MENU</text>
    <text x="200" y="519" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" fill="${color}" opacity="0.6">Good taste starts here.</text>
  </svg>`;
}

export function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
