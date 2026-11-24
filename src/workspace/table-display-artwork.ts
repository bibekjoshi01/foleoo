import type { Menu } from "../../shared/menu.js";
import { socialPlatforms, socialUrlError } from "../../shared/social.js";
import { makePrintSvg, makeSocialPrintSvg, makeWifiPrintSvg } from "../qr.js";

export type DisplayFaceKind = "menu" | "wifi" | "social";
export interface DisplayFaceArtwork {
  kind: DisplayFaceKind;
  label: string;
  svg?: string;
  unavailable?: string;
}

// Each face uses its own saved design and destination. Missing details never
// fall back to another QR type or an invented destination.
export async function makeTableDisplayArtwork(menu: Menu) {
  const social = menu.socialQr;
  const socialUrl = social?.links[social.platform] ?? "";
  const platform = socialPlatforms.find(({ id }) => id === social?.platform);
  const inputs: {
    kind: DisplayFaceKind;
    label: string;
    generate?: () => Promise<string>;
    unavailable: string;
  }[] = [
    {
      kind: "menu",
      label: "Menu",
      generate: () => makePrintSvg(menu, menu.qr),
      unavailable: "Menu preview unavailable",
    },
    {
      kind: "wifi",
      label: "Wi-Fi",
      generate: menu.restaurant.wifi.trim()
        ? () =>
            makeWifiPrintSvg(
              menu.restaurant,
              menu.wifiQr ?? {
                ...menu.qr,
                heading: "Guest Wi-Fi",
                subtitle: "",
              },
            )
        : undefined,
      unavailable: "Add your Wi-Fi details in My QR",
    },
    {
      kind: "social",
      label: platform?.name ?? "Social Media",
      generate:
        social && !socialUrlError(socialUrl)
          ? () =>
              makeSocialPrintSvg(
                menu.restaurant.name,
                social.design,
                socialUrl,
                social.platform,
              )
          : undefined,
      unavailable: "Add your social link in My QR",
    },
  ];
  const artwork = await Promise.all(
    inputs.map(
      async ({
        kind,
        label,
        generate,
        unavailable,
      }): Promise<DisplayFaceArtwork> => {
        if (!generate) return { kind, label, unavailable };
        try {
          return { kind, label, svg: await generate() };
        } catch {
          return { kind, label, unavailable: `${label} preview unavailable` };
        }
      },
    ),
  );
  return Object.fromEntries(artwork.map((face) => [face.kind, face])) as Record<
    DisplayFaceKind,
    DisplayFaceArtwork
  >;
}
