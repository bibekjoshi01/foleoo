import type { MenuItem } from "./menu.js";
import type { AccountPlan } from "./plan.js";

export const youtubeIdPattern = /^[A-Za-z0-9_-]{11}$/;

export function youtubeIdFromLink(link: string): string | undefined {
  if (link.length > 2048) return;
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return;
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") {
    id = /^\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  } else if (
    ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)
  ) {
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:shorts|embed|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  }
  return id && youtubeIdPattern.test(id) ? id : undefined;
}

export function itemsForGuestPlan(
  items: MenuItem[],
  plan: AccountPlan,
): MenuItem[] {
  if (plan === "pro") return items;
  return items.map(({ youtubeVideoId: _video, ...item }) => item);
}
