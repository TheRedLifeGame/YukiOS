import { resolveIconUrl, resolvePapirusUrl } from "../shared/assetResolver.js";
import { createElement } from "../shared/domUtils.js";

function createFallbackIcon() {
  return createElement("span", {
    className: "chromeos-app-icon--fallback",
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 10h16M8 7.5h1"/></svg>',
  });
}

export function createChromeOsAppIcon(appId, icon, { lazy = false } = {}) {
  const files = appId === "explorerApp";
  const browser = appId === "browserApp";
  const source = files
    ? "papirus:places/folder-blue"
    : browser ? "static/icons/chrome.webp" : icon;
  if (typeof source !== "string" || !source) return createFallbackIcon();

  const resolved = files ? resolvePapirusUrl(source) : resolveIconUrl(source);
  if (typeof resolved !== "string" || !resolved) return createFallbackIcon();
  if (/^fa(?:[a-z]*\s|-)/.test(resolved)) {
    const glyph = resolved.includes(" ") ? resolved : `fas ${resolved}`;
    return createElement("i", { className: `chromeos-app-icon--glyph ${glyph}` });
  }

  const mono = /^papirus:(actions|status|panel)\//.test(source);
  const img = createElement("img", {
    className: mono ? "chromeos-app-icon--mono" : "",
    attributes: { alt: "", ...(lazy ? { loading: "lazy" } : {}) },
  });
  img.addEventListener("error", () => img.replaceWith(createFallbackIcon()), { once: true });
  img.src = resolved;
  return img;
}
