import { StorageKeys, os, MODES } from "../framework.js";
import { $, $$, createElement } from "../shared/domUtils.js";
import { parseBool } from "../utils/utils.js";
import {
  wobbleStart,
  wobbleMove,
  wobbleEnd,
} from "./AnimationSystem.js";
import {
  isPhysicsChaosActive,
  grabPhysicsBody,
  notePhysicsDrag,
  releasePhysicsBody,
} from "../shared/desktopPhysics.js";
import { updateMaximizeControls } from "./windowControls.js";
import {
  showSnapBar,
  revealSnapBar,
  hideSnapBar,
  isSnapBarAt,
  getSnapBarHover,
  snapBarTipSize,
  snapBarActivationZone,
  snapBarDragThreshold,
} from "./SnapLayoutBar.js";
import { getSnapAreaPx, snapRectToPixels } from "./snapGeometry.js";
import { getWindowGeometrySpace } from "./windowGeometry.js";
import { trackWindowPointer } from "./windowPointer.js";
import { BusEvents } from "../core/EventBus.js";
const draggableWindows = new WeakSet();
const headerSelector = ".window-header:not(.tc-preview-header), .browser-tabbar, .app-menubar";
const interactiveSelector =
  "a, button, input, select, textarea, [contenteditable], .browser-tab, .tab-close, .tab-new-btn, .steam-menu-item, .steam-user-profile, .steam-notifications, .app-menubar-item, .explorer-tab, .explorer-tab-close, .explorer-tab-new, .browser-native-root .tab, .browser-native-root .new-tab, .window-resize-handle";

const MAGNET_BREAK_EXTRA = 8;

function isMagnetEnabled() {
  try {
    const v = os.storage.get(StorageKeys.windowMagnetEnabled);
    return v !== "false" && v !== false;
  } catch {
    return true;
  }
}

function getMagnetThreshold() {
  try {
    const raw = os.storage.get(StorageKeys.windowMagnetThreshold);
    const n = parseInt(raw, 10);
    if (!Number.isNaN(n)) return Math.max(4, Math.min(40, n));
  } catch {}
  return 10;
}

function getTaskbarPositionAndRect() {
  const taskbar = $("#taskbar");
  if (!taskbar) return { position: "bottom", rect: null };
  const rect = taskbar.getBoundingClientRect();
  const position = taskbar.classList.contains("position-left")
    ? "left"
    : taskbar.classList.contains("position-right")
      ? "right"
      : taskbar.classList.contains("position-top")
        ? "top"
        : "bottom";
  return { position, rect };
}

function getTilingBarInset() {
  try {
    const bar = $("#tiling-bar");
    if (
      !bar ||
      bar.style.display === "none" ||
      !os.modes.isActive(MODES.TILING)
    )
      return { top: 0, bottom: 0 };
    const h =
      bar.getBoundingClientRect().height ||
      parseInt(getComputedStyle(bar).height, 10) ||
      0;
    if (!h) return { top: 0, bottom: 0 };
    const isBottom = bar.classList.contains("position-bottom");
    return isBottom ? { top: 0, bottom: h } : { top: h, bottom: 0 };
  } catch {
    return { top: 0, bottom: 0 };
  }
}

function applyMagnet(newLeft, newTop, winW, winH, drag) {
  if (!isMagnetEnabled() || drag.tiling)
    return { left: newLeft, top: newTop, magnetized: false, magnetAxis: null };
  const threshold = getMagnetThreshold();
  const breakThreshold = threshold + MAGNET_BREAK_EXTRA;
  const vpLeft = newLeft;
  const vpTop = newTop;
  const vpRight = vpLeft + winW;
  const vpBottom = vpTop + winH;
  const wasMagnetized = !!drag.magnetized;
  const wasAxis = drag.magnetAxis || "";
  const wasX = wasAxis.includes("x");
  const wasY = wasAxis.includes("y");
  let nextLeft = newLeft;
  let nextTop = newTop;
  let magnetizedX = false;
  let magnetizedY = false;
  let stuckVpLeft = drag.stuckVpLeft;
  let stuckVpTop = drag.stuckVpTop;

  if (
    wasX &&
    stuckVpLeft !== null &&
    Math.abs(vpLeft - stuckVpLeft) <= breakThreshold
  ) {
    magnetizedX = true;
    nextLeft = stuckVpLeft;
  } else if (wasX && stuckVpLeft !== null) {
    magnetizedX = false;
    stuckVpLeft = null;
  }
  if (
    wasY &&
    stuckVpTop !== null &&
    Math.abs(vpTop - stuckVpTop) <= breakThreshold
  ) {
    magnetizedY = true;
    nextTop = stuckVpTop;
  } else if (wasY && stuckVpTop !== null) {
    magnetizedY = false;
    stuckVpTop = null;
  }

  const taskbarPos = drag.taskbarPosition;
  const taskbarRect = drag.taskbarRect;
  const tilingInset = getTilingBarInset();
  const screenTop = tilingInset.top;
  const screenBottom = window.innerHeight - tilingInset.bottom;
  const screenLeft = 0;
  const screenRight = window.innerWidth;

  if (!magnetizedY && taskbarRect) {
    if (taskbarPos === "bottom") {
      const taskbarTop = taskbarRect.top;
      const stuckTop = taskbarTop - winH;
      const dist = Math.abs(vpBottom - taskbarTop);
      const overlapX = vpRight > 0 && vpLeft < window.innerWidth;
      const limit = wasY ? breakThreshold : threshold;
      if (overlapX && dist <= limit) {
        magnetizedY = true;
        nextTop = stuckTop;
        stuckVpTop = stuckTop;
      }
    } else if (taskbarPos === "top") {
      const taskbarBottom = taskbarRect.bottom;
      const stuckTop = taskbarBottom;
      const dist = Math.abs(vpTop - taskbarBottom);
      const overlapX = vpRight > 0 && vpLeft < window.innerWidth;
      const limit = wasY ? breakThreshold : threshold;
      if (overlapX && dist <= limit) {
        magnetizedY = true;
        nextTop = stuckTop;
        stuckVpTop = stuckTop;
      }
    }
  }
  if (!magnetizedX && taskbarRect) {
    if (taskbarPos === "left") {
      const taskbarRight = taskbarRect.right;
      const stuckLeft = taskbarRight;
      const dist = Math.abs(vpLeft - taskbarRight);
      const overlapY = vpBottom > 0 && vpTop < window.innerHeight;
      const limit = wasX ? breakThreshold : threshold;
      if (overlapY && dist <= limit) {
        magnetizedX = true;
        nextLeft = stuckLeft;
        stuckVpLeft = stuckLeft;
      }
    } else if (taskbarPos === "right") {
      const taskbarLeft = taskbarRect.left;
      const stuckLeft = taskbarLeft - winW;
      const dist = Math.abs(vpRight - taskbarLeft);
      const overlapY = vpBottom > 0 && vpTop < window.innerHeight;
      const limit = wasX ? breakThreshold : threshold;
      if (overlapY && dist <= limit) {
        magnetizedX = true;
        nextLeft = stuckLeft;
        stuckVpLeft = stuckLeft;
      }
    }
  }

  if (!magnetizedY) {
    const overlapX = vpRight > 0 && vpLeft < window.innerWidth;
    if (overlapX) {
      if (taskbarPos !== "top") {
        const distTop = Math.abs(vpTop - screenTop);
        if (distTop <= threshold) {
          magnetizedY = true;
          const targetVpTop = screenTop;
          nextTop = targetVpTop;
          stuckVpTop = targetVpTop;
        }
      }
      if (!magnetizedY && taskbarPos !== "bottom") {
        const distBottom = Math.abs(vpBottom - screenBottom);
        if (distBottom <= threshold) {
          const targetVpTop = screenBottom - winH;
          magnetizedY = true;
          nextTop = targetVpTop;
          stuckVpTop = targetVpTop;
        }
      }
    }
  }
  if (!magnetizedX) {
    const overlapY = vpBottom > 0 && vpTop < window.innerHeight;
    if (overlapY) {
      if (taskbarPos !== "left") {
        const distLeft = Math.abs(vpLeft - screenLeft);
        if (distLeft <= threshold) {
          magnetizedX = true;
          const targetVpLeft = screenLeft;
          nextLeft = targetVpLeft;
          stuckVpLeft = targetVpLeft;
        }
      }
      if (!magnetizedX && taskbarPos !== "right") {
        const distRight = Math.abs(vpRight - screenRight);
        if (distRight <= threshold) {
          const targetVpLeft = screenRight - winW;
          magnetizedX = true;
          nextLeft = targetVpLeft;
          stuckVpLeft = targetVpLeft;
        }
      }
    }
  }

  const magnetized = magnetizedX || magnetizedY;
  let magnetAxis = null;
  if (magnetizedX && magnetizedY) magnetAxis = "xy";
  else if (magnetizedX) magnetAxis = "x";
  else if (magnetizedY) magnetAxis = "y";

  if (magnetized) {
    const finalStuckVpLeft = magnetizedX ? stuckVpLeft : null;
    const finalStuckVpTop = magnetizedY ? stuckVpTop : null;
    return {
      left: nextLeft,
      top: nextTop,
      magnetized: true,
      magnetAxis,
      stuckVpLeft:
        finalStuckVpLeft !== null
          ? finalStuckVpLeft
          : magnetizedX ? nextLeft : null,
      stuckVpTop:
        finalStuckVpTop !== null
          ? finalStuckVpTop
          : magnetizedY ? nextTop : null,
    };
  }
  return { left: nextLeft, top: nextTop, magnetized: false, magnetAxis: null };
}

export function windowMakeDraggable(win, wm) {
  if (draggableWindows.has(win)) return;
  draggableWindows.add(win);
  let drag = null;
  let stopPointer = null;

  const initDragState = (posX, posY) => {
    const rect = win.getBoundingClientRect();
    const { position: taskbarPosition, rect: taskbarRect } =
      getTaskbarPositionAndRect();
    return {
      offsetX: posX - rect.left,
      offsetY: posY - rect.top,
      space: getWindowGeometrySpace(win, rect),
      grabX: posX,
      grabY: posY,
      lastClientX: posX,
      lastClientY: posY,
      unsnapPending: !!win.dataset.snapZone,
      tiling: !!win.dataset.tilingDrag,
      tilingHovered: null,
      snapBounds: getSnapBounds(),
      activeZone: null,
      newLeft: rect.left,
      newTop: rect.top,
      moved: false,
      winW: rect.width,
      winH: rect.height,
      taskbarPosition,
      taskbarRect,
      magnetized: false,
      magnetAxis: null,
      stuckVpLeft: null,
      stuckVpTop: null,
      snapBarShown: false,
      snapPicked: false,
    };
  };

  const updateSnapBar = (clientX, clientY) => {
    if (!drag || drag.snapPicked) return;
    if (drag.tiling) return;
    if (isPhysicsChaosActive()) return;
    try {
      if (wm.tilingManager && wm.tilingManager.enabled) return;
    } catch {}
    const inZone = clientY <= snapBarActivationZone();
    if (!inZone) {
      if (drag.snapBarShown) {
        drag.snapBarShown = false;
        hideSnapBar();
      }
      return;
    }
    if (!drag.snapBarShown) {
      const dx = clientX - drag.grabX;
      const dy = clientY - drag.grabY;
      if (Math.hypot(dx, dy) < snapBarDragThreshold()) return;
      drag.snapBarShown = true;
      showSnapBar(win, wm);
    }
    if (clientY <= snapBarTipSize()) revealSnapBar();
  };

  const applyDragMove = (clientX, clientY) => {
    if (!drag) return;
    if (drag.snapPicked) return;
    drag.moved = true;
    if (drag.unsnapPending) {
      drag.unsnapPending = false;
      wm.unsnap(win);
      const r = win.getBoundingClientRect();
      drag.offsetX = Math.min(r.width, drag.offsetX * r.width / drag.winW);
      drag.offsetY = Math.min(drag.offsetY, r.height);
      drag.winW = r.width;
      drag.winH = r.height;
      drag.space = getWindowGeometrySpace(win, r);
      drag.grabX = clientX;
      drag.grabY = clientY;
      drag.lastClientX = clientX;
      drag.lastClientY = clientY;
    }

    const magnet = applyMagnet(
      clientX - drag.offsetX,
      clientY - drag.offsetY,
      drag.winW,
      drag.winH,
      drag,
    );
    const keepVisible = !drag.tiling && !isPhysicsChaosActive();
    const edge = Math.min(48 * drag.space.scale, drag.winW);
    const header = Math.min(24 * drag.space.scale, drag.winH);
    const area = getSnapAreaPx();
    const left = keepVisible
      ? Math.max(area.left + edge - drag.winW, Math.min(area.left + area.width - edge, magnet.left))
      : magnet.left;
    const top = keepVisible
      ? Math.max(area.top, Math.min(area.top + area.height - header, magnet.top))
      : magnet.top;
    const newLeft = (left - drag.space.originX) / drag.space.scale;
    const newTop = (top - drag.space.originY) / drag.space.scale;
    drag.magnetized = magnet.magnetized;
    drag.magnetAxis = magnet.magnetAxis;
    if (magnet.magnetized) {
      drag.stuckVpLeft = magnet.stuckVpLeft;
      drag.stuckVpTop = magnet.stuckVpTop;
      win.classList.add("magnetized");
    } else {
      win.classList.remove("magnetized");
    }
    drag.newLeft = newLeft;
    drag.newTop = newTop;
    win.style.left = `${newLeft}px`;
    win.style.top = `${newTop}px`;
    if (isPhysicsChaosActive()) notePhysicsDrag(win);

    const dxm = clientX - drag.lastClientX;
    const dym = clientY - drag.lastClientY;
    drag.lastClientX = clientX;
    drag.lastClientY = clientY;
    wobbleMove(win, dxm, dym);

    if (drag.tiling) {
      win.classList.remove("snapping-preview");
      wm.hideSnapGhost();
      if (drag.tilingHovered) {
        drag.tilingHovered.classList.remove("tile-drop-hover");
        drag.tilingHovered = null;
      }
      const tiling = wm.tilingManager;
      const targetWinId = tiling?.getWindowAtCursor();
      if (targetWinId && targetWinId !== win.id) {
        const targetWin = $("#" + targetWinId);
        if (targetWin) {
          targetWin.classList.add("tile-drop-hover");
          drag.tilingHovered = targetWin;
        }
      }
    } else {
      const barBlocks = drag.snapBarShown && isSnapBarAt(clientY);
      const zone = barBlocks
        ? null
        : getSnapZoneFromBounds(clientX, clientY, drag.snapBounds);
      drag.activeZone = zone;
      wm.activeSnapZone = zone;
      if (zone) {
        win.classList.add("snapping-preview");
        wm.showSnapGhost(zone);
      } else {
        win.classList.remove("snapping-preview");
        wm.hideSnapGhost();
      }
    }
  };

  const endDrag = (canceled) => {
    if (!drag) return;
    const chaos = isPhysicsChaosActive();
    wm.isDraggingWindow = false;
    document.body.classList.remove("is-dragging");
    win.classList.remove("dragging");
    win.classList.remove("magnetized");
    win.classList.remove("snapping-preview");

    if (drag.tilingHovered)
      drag.tilingHovered.classList.remove("tile-drop-hover");
    wobbleEnd(win);

    if (drag.tiling) {
      const tiling = wm.tilingManager;
      if (!canceled && tiling && tiling.enabled) {
        const targetWinId = tiling.getWindowAtCursor();
        if (targetWinId && targetWinId !== win.id) {
          tiling.swapWindowWithTarget(win.id, targetWinId);
        }
      }
    } else if (!canceled && !drag.snapPicked && drag.activeZone && !chaos) {
      wm.applySnap(win, drag.activeZone);
    } else if (!drag.snapPicked && drag.moved) {
      if (chaos) {
        releasePhysicsBody(win);
      } else {
        win.style.left = `${drag.newLeft}px`;
        win.style.top = `${drag.newTop}px`;
        const entry = wm.openWindows.get(win.id);
        if (entry?.record) entry.record.setGeometry(drag.newLeft, drag.newTop);
      }
    }

    delete win.dataset.tilingDrag;
    wm.activeSnapZone = null;
    wm.hideSnapGhost();
    if (wm.triggerSessionSave && !chaos) wm.triggerSessionSave();
    drag = null;
  };

  win.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || event.defaultPrevented || stopPointer)
      return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest(interactiveSelector))
      return;
    const header = target.closest(headerSelector);
    if (!header && !event.altKey) return;
    if (win.dataset.fullscreen === "true") return;

    stopPointer = trackWindowPointer(header || win, event, {
      move(moveEvent) {
        if (!drag) {
          if (Math.hypot(moveEvent.clientX - event.clientX, moveEvent.clientY - event.clientY) < 4)
            return;
          wm.bringToFront(win);
          wm.isDraggingWindow = true;
          document.body.classList.add("is-dragging");
          if (wm.tilingManager?.enabled && parseBool(win.dataset.tiled))
            win.dataset.tilingDrag = "true";
          drag = initDragState(event.clientX, event.clientY);
          wobbleStart(win);
          win.classList.add("dragging");
          if (isPhysicsChaosActive()) grabPhysicsBody(win);
        }
        applyDragMove(moveEvent.clientX, moveEvent.clientY);
        updateSnapBar(moveEvent.clientX, moveEvent.clientY);
      },
      end(canceled) {
        const hovered = !canceled && getSnapBarHover();
        hideSnapBar();
        if (hovered && drag) {
          drag.snapPicked = true;
          wm.applySnapRect(win, hovered);
        }
        endDrag(canceled);
        stopPointer = null;
      },
    });
  });

  win.addEventListener("contextmenu", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest(headerSelector) || target.closest(".browser-native-root .tab, .browser-native-root .new-tab"))
      return;
    event.preventDefault();
    event.stopPropagation();
    wm.showWindowContextMenu(event, win);
  });
  win.addEventListener("remove", () => stopPointer?.());
}

export function getSnapBounds() {
  const margin = 20;
  const w = window.innerWidth;
  const h = window.innerHeight;

  const taskbar = $("#taskbar");
  let taskbarPosition = "bottom";
  let taskbarWidth = 0;
  let taskbarHeight = 0;

  if (taskbar) {
    taskbarPosition = taskbar.classList.contains("position-left")
      ? "left"
      : taskbar.classList.contains("position-right")
        ? "right"
        : taskbar.classList.contains("position-top")
          ? "top"
          : "bottom";

    if (taskbarPosition === "left" || taskbarPosition === "right") {
      taskbarWidth = taskbar.offsetWidth;
    } else {
      taskbarHeight = taskbar.offsetHeight;
    }
  } else {
    console.warn(
      "Taskbar element not found for snap zone detection, using bottom position as fallback",
    );
    taskbarHeight = 48;
  }

  let leftBoundary = margin;
  let rightBoundary = w - margin;
  let topBoundary = margin;
  let bottomBoundary = h - margin;

  if (taskbarPosition === "left") {
    leftBoundary = taskbarWidth + margin;
  } else if (taskbarPosition === "right") {
    rightBoundary = w - taskbarWidth - margin;
  } else if (taskbarPosition === "top") {
    topBoundary = taskbarHeight + margin;
  } else {
    bottomBoundary = h - taskbarHeight - margin;
  }

  return { leftBoundary, rightBoundary, topBoundary, bottomBoundary };
}

export function getSnapZoneFromBounds(x, y, bounds) {
  if (y < bounds.topBoundary && x < bounds.leftBoundary) return "top-left";
  if (y < bounds.topBoundary && x > bounds.rightBoundary) return "top-right";
  if (y > bounds.bottomBoundary && x < bounds.leftBoundary)
    return "bottom-left";
  if (y > bounds.bottomBoundary && x > bounds.rightBoundary)
    return "bottom-right";

  if (y < bounds.topBoundary) return "maximize";
  if (x < bounds.leftBoundary) return "left";
  if (x > bounds.rightBoundary) return "right";

  return null;
}

export function getSnapZone(wm, x, y) {
  return getSnapZoneFromBounds(x, y, getSnapBounds());
}

export function showSnapGhost(wm, zone) {
  let ghost = $("#snap-ghost");
  if (!ghost) {
    ghost = createElement("div");
    ghost.id = "snap-ghost";
    $("#desktop")?.appendChild(ghost) || document.body.appendChild(ghost);
  }
  ghost.style.display = "";
  ghost.className = `snap-ghost-${zone} snap-ghost-active`;
}

export function hideSnapGhost(wm) {
  const ghost = $("#snap-ghost");
  if (ghost) {
    ghost.classList.remove("snap-ghost-active");
  }
}

const edgeSnapLayouts = {
  maximize: { left: 0, top: 0, width: 100, height: 100 },
  left: { left: 0, top: 0, width: 50, height: 100 },
  right: { left: 50, top: 0, width: 50, height: 100 },
  "top-left": { left: 0, top: 0, width: 50, height: 50 },
  "top-right": { left: 50, top: 0, width: 50, height: 50 },
  "bottom-left": { left: 0, top: 50, width: 50, height: 50 },
  "bottom-right": { left: 50, top: 50, width: 50, height: 50 },
};

function setSnapGeometry(win, layout) {
  const rect = snapRectToPixels(layout);
  const { scale, originX, originY } = getWindowGeometrySpace(win);
  Object.assign(win.style, {
    top: `${(rect.top - originY) / scale}px`,
    left: `${(rect.left - originX) / scale}px`,
    width: `${rect.width / scale}px`,
    height: `${rect.height / scale}px`,
  });
  os.events.emit(BusEvents.WINDOW_SNAPPED);
}

export function applySnapRect(wm, win, rect) {
  if (!win || !rect) return;
  const entry = wm.openWindows.get(win.id);
  if (entry?.record) {
    entry.record.savePreSnapGeometry();
    entry.record.snapZone = "snap-layout";
    entry.record.snapRect = { ...rect };
  }
  win.dataset.snapZone = "snap-layout";
  win.dataset.oldStyle = win.getAttribute("style");
  updateMaximizeControls(win);
  setSnapGeometry(win, rect);
}

export function applySnap(wm, win, zone, skipSavePreSnap = false) {
  const layout = edgeSnapLayouts[zone];
  if (!layout) return;
  const entry = wm.openWindows.get(win.id);
  if (entry?.record) {
    if (!skipSavePreSnap) {
      entry.record.savePreSnapGeometry();
    }
    entry.record.snapZone = zone;
    entry.record.snapRect = null;
  }
  win.dataset.snapZone = zone;
  win.dataset.oldStyle = win.getAttribute("style");
  updateMaximizeControls(win);
  setSnapGeometry(win, layout);
}

export function unsnap(wm, win) {
  const entry = wm.openWindows.get(win.id);
  if (entry?.record) {
    entry.record.restorePreSnapGeometry();
    entry.record.snapRect = null;
  }
  const old = win.dataset.oldStyle;
  if (old) {
    win.setAttribute("style", old);
    delete win.dataset.oldStyle;
  }
  delete win.dataset.snapZone;
  updateMaximizeControls(win);
}
