import { bindEvent } from "../shared/domUtils.js";

export function startFullscreenOnInteraction() {
  if (
    window.electronAPI ||
    window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)")
      .matches ||
    !document.fullscreenEnabled ||
    !document.documentElement.requestFullscreen
  ) {
    return;
  }

  const events = new AbortController();
  const enterFullscreen = (event) => {
    if (!event.isTrusted || navigator.userActivation?.isActive === false) return;
    events.abort();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };
  bindEvent(document, "click", enterFullscreen, {
    capture: true,
    signal: events.signal,
  });
}
