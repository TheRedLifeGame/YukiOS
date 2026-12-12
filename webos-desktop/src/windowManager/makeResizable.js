import { StorageKeys, os } from "../framework.js";
import { createElement } from "../shared/domUtils.js";
import { getSnapAreaPx } from "./snapGeometry.js";
import { getWindowGeometrySpace } from "./windowGeometry.js";
import { trackWindowPointer } from "./windowPointer.js";

const resizeDirections = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const resizableWindows = new WeakMap();

function getMagnetThreshold() {
  const enabled = os.storage.get(StorageKeys.windowMagnetEnabled);
  if (enabled === "false" || enabled === false) return 0;
  const saved = Number.parseInt(os.storage.get(StorageKeys.windowMagnetThreshold), 10);
  return Number.isFinite(saved) ? Math.max(4, Math.min(40, saved)) : 10;
}

function getResizeMinimum(win) {
  const id = `${win.dataset.appId || ""} ${win.id}`.toLowerCase();
  if (id.includes("calculator")) return [280, 340];
  if (id.includes("explorer")) return [560, 380];
  return [300, 300];
}

function getResizeRange(start, end, delta, leading, trailing, minimum, min, max, magnet) {
  if (leading) {
    const next = Math.min(end - minimum, Math.max(Math.min(min, start), start + delta));
    return [Math.abs(next - min) < magnet && min <= end - minimum ? min : next, end];
  }
  if (trailing) {
    const next = Math.max(start + minimum, Math.min(Math.max(max, end), end + delta));
    return [start, Math.abs(next - max) < magnet && start + minimum <= max ? max : next];
  }
  return [start, end];
}

export function windowMakeResizable(win, wm, setHeightUnsetElement = null) {
  const existing = resizableWindows.get(win);
  if (existing) {
    if (setHeightUnsetElement) existing.heightElement = setHeightUnsetElement;
    return;
  }
  const state = { heightElement: setHeightUnsetElement };
  resizableWindows.set(win, state);
  const handles = createElement("div", {
    className: "window-resize-handles",
    attributes: { "aria-hidden": "true" },
  });
  for (const direction of resizeDirections) {
    handles.append(createElement("div", {
      className: `window-resize-handle resize-${direction}`,
      attributes: { "data-resize-direction": direction },
    }));
  }
  const mountHandles = () => {
    if (win.childElementCount && handles.parentNode !== win) win.append(handles);
  };
  const observer = new MutationObserver(mountHandles);
  observer.observe(win, { childList: true });
  mountHandles();
  let stopPointer = null;

  win.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.defaultPrevented || wm.isDraggingWindow || stopPointer)
      return;
    if (win.dataset.fullscreen === "true" || win.dataset.tiled === "true") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const handle = target.closest(".window-resize-handle");
    const modifier = event.button === 2 && (event.altKey || event.metaKey);
    if (handle ? event.button !== 0 : !modifier) return;

    event.preventDefault();
    event.stopPropagation();
    wm.bringToFront(win);

    const rect = win.getBoundingClientRect();
    if (win.dataset.snapZone) wm.unsnap(win);
    win.classList.remove("snapping");

    const { scale, originX, originY } = getWindowGeometrySpace(win);
    const [minW, minH] = getResizeMinimum(win);
    const direction = handle?.dataset.resizeDirection || "se";
    const area = getSnapAreaPx();
    const minX = area.left;
    const minY = area.top;
    const maxX = minX + area.width;
    const maxY = minY + area.height;
    const width = Math.min(minW * scale, rect.width, area.width);
    const height = Math.min(minH * scale, rect.height, area.height);
    const magnet = getMagnetThreshold();
    wm.isDraggingWindow = true;
    document.body.classList.add("is-resizing");

    const applyGeometry = (left, top, right, bottom) => {
      const x = (left - originX) / scale;
      const y = (top - originY) / scale;
      const w = (right - left) / scale;
      const h = (bottom - top) / scale;
      Object.assign(win.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${w}px`,
        height: `${h}px`,
      });
      wm.openWindows.get(win.id)?.record?.setGeometry(x, y, w, h);
      if (state.heightElement?.style) state.heightElement.style.height = "unset";
    };

    applyGeometry(rect.left, rect.top, rect.right, rect.bottom);
    stopPointer = trackWindowPointer(handle || win, event, {
      move(moveEvent) {
        const dx = moveEvent.clientX - event.clientX;
        const dy = moveEvent.clientY - event.clientY;
        const [left, right] = getResizeRange(rect.left, rect.right, dx,
          direction.includes("w"), direction.includes("e"), width, minX, maxX, magnet);
        const [top, bottom] = getResizeRange(rect.top, rect.bottom, dy,
          direction.includes("n"), direction.includes("s"), height, minY, maxY, magnet);
        win.classList.toggle("magnetized", magnet > 0 && (
          (direction.includes("w") && left === minX) ||
          (direction.includes("e") && right === maxX) ||
          (direction.includes("n") && top === minY) ||
          (direction.includes("s") && bottom === maxY)
        ));
        applyGeometry(left, top, right, bottom);
      },
      end() {
        stopPointer = null;
        wm.isDraggingWindow = false;
        document.body.classList.remove("is-resizing");
        win.classList.remove("magnetized");
        wm.triggerSessionSave?.();
      },
    });
  });
  win.addEventListener("contextmenu", (event) => {
    if (event.altKey || event.metaKey) event.preventDefault();
  });
  win.addEventListener("remove", () => {
    stopPointer?.();
    observer.disconnect();
  });
}
