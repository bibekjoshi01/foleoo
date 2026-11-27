import type { OrderLocation } from "../../shared/order-locations.js";
import type { Menu } from "../../shared/menu.js";
import {
  publicSocialLinks,
  socialQrDisplayPlatforms,
} from "../../shared/social.js";
import {
  makePrintSvg,
  makeSocialPrintSvg,
  makeWifiPrintSvg,
  socialHubUrl,
} from "../qr.js";

export type DisplayFaceKind = "menu" | "wifi" | "social";
export interface DisplayFaceArtwork {
  kind: DisplayFaceKind;
  label: string;
  svg?: string;
  unavailable?: string;
}

// Each face uses its own saved design and destination. Missing details never
// fall back to another QR type or an invented destination.
export async function makeTableDisplayArtwork(
  menu: Menu,
  location?: OrderLocation,
) {
  const social = menu.socialQr;
  const displayPlatforms = socialQrDisplayPlatforms(social);
  const availableSocialLinks = publicSocialLinks(social?.links);
  const socialReady =
    displayPlatforms.length > 0 &&
    displayPlatforms.every((id) =>
      availableSocialLinks.some((link) => link.platform === id),
    );
  const inputs: {
    kind: DisplayFaceKind;
    label: string;
    generate?: () => Promise<string>;
    unavailable: string;
  }[] = [
    {
      kind: "menu",
      label: "Menu",
      generate: () => makePrintSvg(menu, menu.qr, location),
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
      label: "Social Media",
      generate:
        social && socialReady
          ? () =>
              makeSocialPrintSvg(
                menu.restaurant.name,
                social.design,
                socialHubUrl(menu),
                displayPlatforms,
              )
          : undefined,
      unavailable: "Add social links in My QR and choose card icons",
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
