import { useId } from "react";
import type { SocialPlatform } from "../../shared/social.js";
import { socialPlatformColors } from "../../shared/social.js";
import socialIcons from "../qr-assets/social-icons.json" with { type: "json" };

export default function SocialIcon({
  platform,
  size = 20,
}: {
  platform: SocialPlatform;
  size?: number;
}) {
  const gradientId = `foleoo-instagram-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={platform === "instagram" ? `url(#${gradientId})` : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-platform={platform}
      style={{ color: socialPlatformColors[platform] }}
    >
      {platform === "instagram" && (
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FEDA75" />
            <stop offset="32%" stopColor="#FA7E1E" />
            <stop offset="62%" stopColor="#D62976" />
            <stop offset="82%" stopColor="#962FBF" />
            <stop offset="100%" stopColor="#4F5BD5" />
          </linearGradient>
        </defs>
      )}
      <g dangerouslySetInnerHTML={{ __html: socialIcons[platform] }} />
    </svg>
  );
}
