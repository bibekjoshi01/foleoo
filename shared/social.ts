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
