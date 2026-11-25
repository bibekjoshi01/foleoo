import type { SocialPlatform } from "../../shared/social.js";
import socialIcons from "../qr-assets/social-icons.json" with { type: "json" };

export default function SocialIcon({
  platform,
  size = 20,
}: {
  platform: SocialPlatform;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: socialIcons[platform] }}
    />
  );
}
