export const socialPlatforms = [
  {
    id: "instagram",
    name: "Instagram",
    placeholder: "https://www.instagram.com/yourcafe",
  },
  {
    id: "facebook",
    name: "Facebook",
    placeholder: "https://www.facebook.com/yourcafe",
  },
  {
    id: "tiktok",
    name: "TikTok",
    placeholder: "https://www.tiktok.com/@yourcafe",
  },
  {
    id: "youtube",
    name: "YouTube",
    placeholder: "https://www.youtube.com/@yourcafe",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    placeholder: "https://wa.me/9779800000000",
  },
  { id: "website", name: "Website", placeholder: "https://yourcafe.com" },
] as const;
export type SocialPlatform = (typeof socialPlatforms)[number]["id"];
export const socialPlatformColors: Record<SocialPlatform, string> = {
  instagram: "#E4405F",
  facebook: "#1877F2",
  tiktok: "#111111",
  youtube: "#FF0033",
  whatsapp: "#25D366",
  website: "#2563EB",
};
export interface PublicSocialLink {
  platform: SocialPlatform;
  name: string;
  url: string;
}
export interface PublicSocialLinksResponse {
  venueName: string;
  links: PublicSocialLink[];
}

export function socialUrlError(value: string) {
  if (!value.trim()) return "Enter a profile or website link.";
  if (value.length > 2048) return "Keep the link under 2,048 characters.";
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return "Use a full HTTPS link without sign-in details.";
    return "";
  } catch {
    return "Enter a full link beginning with https://.";
  }
}

export function publicSocialLinks(
  links?: Partial<Record<SocialPlatform, string>> | null,
): PublicSocialLink[] {
  if (!links || typeof links !== "object") return [];
  return socialPlatforms.flatMap(({ id, name }) => {
    const value = links[id];
    if (typeof value !== "string" || !value.trim() || socialUrlError(value))
      return [];
    try {
      return [{ platform: id, name, url: new URL(value.trim()).href }];
    } catch {
      return [];
    }
  });
}

export function socialQrDisplayPlatforms(
  social?: {
    platform: SocialPlatform;
    links: Partial<Record<SocialPlatform, string>>;
    displayPlatforms?: readonly SocialPlatform[];
  } | null,
): SocialPlatform[] {
  if (!social) return [];
  if (social.displayPlatforms !== undefined)
    return [...social.displayPlatforms].slice(0, 4);
  return social.links[social.platform]?.trim() &&
    !socialUrlError(social.links[social.platform]!)
    ? [social.platform]
    : [];
}
