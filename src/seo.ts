export interface PageMetadata {
  title: string;
  description: string;
  path: string;
  robots?: "index, follow" | "noindex, follow" | "noindex, nofollow";
}

export function setPageMetadata({
  title,
  description,
  path,
  robots,
}: PageMetadata) {
  document.title = title;

  setMeta('meta[name="description"]', "name", "description", description);
  setMeta('meta[name="robots"]', "name", "robots", robots ?? "index, follow");
  setMeta('meta[property="og:title"]', "property", "og:title", title);
  setMeta(
    'meta[property="og:description"]',
    "property",
    "og:description",
    description,
  );
  setMeta('meta[name="twitter:title"]', "name", "twitter:title", title);
  setMeta(
    'meta[name="twitter:description"]',
    "name",
    "twitter:description",
    description,
  );

  const canonical = document.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  const canonicalOrigin = canonical?.href
    ? new URL(canonical.href).origin
    : window.location.origin;
  const canonicalUrl = new URL(path, `${canonicalOrigin}/`).href;
  if (canonical) canonical.href = canonicalUrl;
  setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
}

function setMeta(
  selector: string,
  attribute: "name" | "property",
  key: string,
  content: string,
) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.append(element);
  }
  element.content = content;
}
