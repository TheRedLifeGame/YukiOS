import { os } from "../os/index.js";
import { $, bindEvent } from "../shared/domUtils.js";

let autoFullscreen;

function isDocumentFullscreen() {
  return Boolean(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.webkitCurrentFullScreenElement ||
    document.webkitIsFullScreen
  );
}

function getFullscreenRequest() {
  const root = document.documentElement;
  if (document.fullscreenEnabled !== false && root.requestFullscreen) {
    return root.requestFullscreen.bind(root);
  }
  const webkitRequest = root.webkitRequestFullscreen || root.webkitRequestFullScreen;
  return document.webkitFullscreenEnabled !== false && webkitRequest?.bind(root);
}

export async function toggleDesktopFullscreen() {
  autoFullscreen?.abort();
  try {
    if (isDocumentFullscreen()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen ||
        document.webkitCancelFullScreen;
      if (exit) {
        await exit.call(document);
        return;
      }
    } else {
      if (window.matchMedia("(display-mode: fullscreen)").matches) return;
      const request = getFullscreenRequest();
      if (request) {
        await request();
        return;
      }
    }
  } catch {}

  void os.dialog.alert(
    "Fullscreen controlled by your host",
    "Use your kiosk app’s fullscreen setting, or launch YukiOS as an installed web app in a browser that supports fullscreen.",
  );
}

export function startFullscreenOnInteraction() {
  if (window.electronAPI) return;
  const displayMode = window.matchMedia("(display-mode: fullscreen)");
  const button = $("#desktop-fullscreen-button");
  const syncButton = () => {
    const inFullscreen = isDocumentFullscreen();
    if (displayMode.matches || inFullscreen) autoFullscreen?.abort();
    if (!button) return;
    button.hidden = displayMode.matches && !inFullscreen;
    button.title = inFullscreen ? "Exit fullscreen" : "Enter fullscreen";
    button.setAttribute("aria-label", button.title);
  };
  if (displayMode.addEventListener) {
    bindEvent(displayMode, "change", syncButton);
  } else {
    displayMode.addListener?.(syncButton);
  }
  bindEvent(document, "fullscreenchange", syncButton);
  bindEvent(document, "webkitfullscreenchange", syncButton);
  bindEvent(button, "click", toggleDesktopFullscreen);
  syncButton();

  if (displayMode.matches || isDocumentFullscreen() || !getFullscreenRequest()) return;
  autoFullscreen = new AbortController();
  const enterFullscreen = async (event) => {
    if (!event.isTrusted || navigator.userActivation?.isActive === false) return;
    if (event.target?.closest?.("a, button, input, select, textarea, [role='button'], [contenteditable], #context-menu")) return;
    autoFullscreen.abort();
    if (displayMode.matches || isDocumentFullscreen()) return;
    try {
      await getFullscreenRequest()?.();
    } catch {}
  };
  bindEvent(document, "click", enterFullscreen, {
    capture: true,
    signal: autoFullscreen.signal,
  });
}
