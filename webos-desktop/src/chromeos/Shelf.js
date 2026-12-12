import "../styles/chromeos.css";
import { createElement, os, StorageKeys } from "../framework.js";
import { $ } from "../shared/domUtils.js";
import { modeManager, MODES } from "../modeManager.js";
import { BusEvents } from "../core/EventBus.js";
import { showStartStyleMenu } from "../shared/contextMenu.js";
import { toggleDesktopFullscreen } from "../desktopui/startFullscreen.js";
import { getLauncher, initLauncher, destroyLauncher, resolveChromeOsAppIcon } from "./Launcher.js";
import { CHROMEOS_GAME_LIBRARY_ID, getChromeOsAppName, isChromeOsGame } from "./appVisibility.js";
import { getAppRegistry } from "../appRegistry.js";
import { ChromeOsQuickSettings } from "./quickSettings.js";
import { getEffectiveIcon } from "../shared/iconPack.js";

const DEFAULT_SHELF_APPS = [
  { appId: "browserApp", title: "Browser", icon: "static/icons/chrome.webp" },
  {
    appId: "explorerApp",
    title: "Files",
    icon: "static/icons/explorerwin11.png",
  },
  {
    appId: "settingsApp",
    title: "Settings",
    icon: "papirus:actions/configure",
  },
  {
    appId: CHROMEOS_GAME_LIBRARY_ID,
    title: "YukiSteam",
    icon: "papirus:apps/steam",
  },
];

function createShelfIcon(appId, icon) {
  const wrapper = createElement("span", {
    className: "shelf-item-icon",
    attributes: { "aria-hidden": "true" },
  });
  const effective = getEffectiveIcon(icon || "papirus:apps/application-default-icon");
  const resolved = resolveChromeOsAppIcon(appId, effective);
  if (typeof resolved === "string" && resolved.startsWith("fa")) {
    const className = resolved.includes(" ") ? resolved : `fas ${resolved}`;
    wrapper.append(createElement("i", { className }));
  } else {
    wrapper.append(
      createElement("img", {
        attributes: { src: resolved, alt: "" },
      }),
    );
  }
  return wrapper;
}

function createShelfAppButton(className, attributes, icon, title) {
  const button = createElement("button", {
    className,
    attributes: { ...attributes, type: "button", title, "aria-label": title },
  });
  button.append(
    createShelfIcon(attributes["data-app-id"], icon),
    createElement("span", { className: "shelf-running-dot" }),
  );
  return button;
}

export class Shelf {
  constructor(wm) {
    this.wm = wm;
    this.el = null;
    this.runningItems = new Map();
    this.activeWinId = null;
    this.pinnedItems = [];
    this.quickSettings = null;

    this.boundFocus = this.handleFocus.bind(this);
    this.boundClosed = this.handleClosed.bind(this);
    this.boundSettings = this.onSettingsChanged.bind(this);
    this.boundMode = this.onModeChanged.bind(this);
  }

  init() {
    if (this.el) return;
    this.loadPinnedItems();
    this.createDOM();
    for (const [winId, { iconValue, title }] of this.wm.openWindows) {
      if (iconValue) this.addRunningItem(winId, iconValue, title);
    }
    this.updateActiveState(document.activeElement?.closest(".window")?.id);
    initLauncher();
    getLauncher().setShelf(this);
    this.quickSettings = new ChromeOsQuickSettings(this);
    this.quickSettings.init();
    os.events.on(BusEvents.WINDOW_FOCUSED, this.boundFocus);
    os.events.on(BusEvents.WINDOW_CLOSED, this.boundClosed);
    os.events.on(BusEvents.SETTINGS_CHANGED, this.boundSettings);
    os.events.on(BusEvents.MODE_ENTERED, this.boundMode);
    os.events.on(BusEvents.MODE_EXITED, this.boundMode);
    this.applySettings();
  }

  destroy() {
    if (!this.el) return;
    this.quickSettings?.destroy();
    this.quickSettings = null;
    destroyLauncher();
    os.events.off(BusEvents.WINDOW_FOCUSED, this.boundFocus);
    os.events.off(BusEvents.WINDOW_CLOSED, this.boundClosed);
    os.events.off(BusEvents.SETTINGS_CHANGED, this.boundSettings);
    os.events.off(BusEvents.MODE_ENTERED, this.boundMode);
    os.events.off(BusEvents.MODE_EXITED, this.boundMode);
    this.el.remove();
    this.el = null;
    this.runningItems.clear();
    this.activeWinId = null;
    this.pinnedItems = [];
  }

  onModeChanged({ id }) {
    if (id !== MODES.CHROME_OS) return;
    if (modeManager.isActive(MODES.CHROME_OS)) {
      this.show();
    } else {
      this.hide();
    }
  }

  show() {
    if (this.el) this.el.style.display = "flex";
  }

  hide() {
    if (this.el) this.el.style.display = "none";
    this.quickSettings?.closeCalendarPopup();
  }

  createDOM() {
    this.el = createElement("div", { id: "chromeos-shelf" });

    const leftSection = createElement("div", { className: "shelf-left" });
    const rightSection = createElement("div", { className: "shelf-right" });

    this.launcherBtn = createElement("button", {
      className: "shelf-launcher-btn",
      attributes: {
        type: "button",
        title: "Launcher",
        "aria-label": "Launcher",
        "aria-controls": "chromeos-launcher",
        "aria-expanded": "false",
      },
    });
    this.launcherBtn.append(
      createElement("span", { className: "shelf-launcher-glyph" }),
    );
    leftSection.appendChild(this.launcherBtn);

    this.appsContainer = createElement("div", { className: "shelf-apps" });
    this.renderPinnedItems();

    this.el.appendChild(leftSection);
    this.el.appendChild(this.appsContainer);
    this.el.appendChild(rightSection);
    document.body.appendChild(this.el);

    this.el.addEventListener("click", (e) => {
      if (e.target.closest(".shelf-launcher-btn")) {
        e.stopPropagation();
        this.toggleLauncher();
      }
    });
    this.el.addEventListener("contextmenu", (event) => {
      if (event.defaultPrevented || event.target.closest(".shelf-right")) return;
      event.preventDefault();
      showStartStyleMenu(event, (addMenuItem) => {
        addMenuItem("Fullscreen", toggleDesktopFullscreen, "fa-expand");
      });
    });
  }

  toggleLauncher() {
    getLauncher().toggle();
  }

  loadPinnedItems() {
    const saved = os.storage.get(StorageKeys.chromeOsShelfPinnedItems);
    if (Array.isArray(saved)) {
      this.pinnedItems = saved
        .filter((item) => typeof item?.appId === "string")
        .map(({ appId, title, icon }) => ({ appId, title, icon }));
    } else {
      this.pinnedItems = DEFAULT_SHELF_APPS.map((a) => ({ ...a }));
    }
  }

  savePinnedItems() {
    os.storage.set(
      StorageKeys.chromeOsShelfPinnedItems,
      this.pinnedItems.map(({ appId, title, icon }) => ({ appId, title, icon })),
    );
  }

  isPinned(appId) {
    return this.pinnedItems.some((p) => p.appId === appId);
  }

  pinApp(appId, title, icon) {
    if (this.isPinned(appId) || isChromeOsGame(appId)) return;
    this.pinnedItems.push({ appId, title, icon });
    this.savePinnedItems();
    this.renderPinnedItems();
  }

  unpinApp(appId) {
    const idx = this.pinnedItems.findIndex((p) => p.appId === appId);
    if (idx === -1) return;
    this.pinnedItems.splice(idx, 1);
    this.savePinnedItems();
    this.renderPinnedItems();
  }

  findRunningWindow(appId) {
    for (const [winId, entry] of this.runningItems) {
      if (entry.appId !== appId) continue;
      const win = $(`#${CSS.escape(winId)}`);
      if (win) return win;
    }
    return null;
  }

  focusRunningWindow(win) {
    if (!win) return;
    if (win.style.display === "none") win.style.display = "";
    this.wm.bringToFront(win);
  }

  addRunningGameMenuItems(addMenuItem, addSeparator) {
    const games = [...this.runningItems].filter(([, entry]) => entry.isGame);
    if (!games.length) return;
    addSeparator();
    for (const [winId, { title }] of games) {
      addMenuItem(
        `Resume ${title}`,
        () => this.focusRunningWindow($(`#${CSS.escape(winId)}`)),
        "fa-gamepad",
      );
    }
  }

  renderPinnedItems() {
    const running = [...this.runningItems];
    this.runningItems.clear();
    this.appsContainer.replaceChildren();
    this.pinnedItems.forEach((app) => {
      if (isChromeOsGame(app.appId, app)) return;
      const title = getAppRegistry().getAppDisplayName(
        app.appId,
        getChromeOsAppName(app.appId, app.title),
      );
      const item = createShelfAppButton(
        "shelf-pinned-item",
        { "data-app-id": app.appId },
        app.icon,
        title,
      );
      item.addEventListener("click", () => {
        const win = this.findRunningWindow(app.appId);
        if (win) this.focusRunningWindow(win);
        else os.app.launch(app.appId).catch(() => {});
      });
      item.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        showStartStyleMenu(e, (addMenuItem, addSeparator) => {
          const runningWin = this.findRunningWindow(app.appId);
          if (runningWin) {
            if (this.wm.buildContextMenuItems) {
              this.wm.buildContextMenuItems(
                addMenuItem,
                addSeparator,
                runningWin,
              );
            }
            addSeparator();
          }
          addMenuItem(
            "New Window",
            () => os.app.launch(app.appId),
            "papirus:actions/list-add",
          );
          addSeparator();
          addMenuItem(
            "Unpin",
            () => this.unpinApp(app.appId),
            "papirus:actions/window-pin",
          );
          addSeparator();
          addMenuItem(
            "Launch",
            () => os.app.launch(app.appId),
            "papirus:actions/media-playback-start",
          );
          addSeparator();
          addMenuItem(
            "Rename",
            async () => {
              const appRegistry = getAppRegistry();
              const current = appRegistry.getAppDisplayName(
                app.appId,
                app.title,
              );
              const newName = await os.dialog.prompt(
                "Rename",
                "Enter a new name:",
                current,
              );
              if (newName && newName.trim()) {
                appRegistry.setAppName(app.appId, newName.trim());
              }
            },
            "papirus:actions/edit",
          );
          if (app.appId === CHROMEOS_GAME_LIBRARY_ID) {
            this.addRunningGameMenuItems(addMenuItem, addSeparator);
          }
        });
      });
      this.appsContainer.appendChild(item);
      app.el = item;
    });
    for (const [winId, { icon, title }] of running) {
      this.addRunningItem(winId, icon, title);
    }
  }

  addRunningItem(winId, icon, title) {
    if (this.runningItems.has(winId)) return;
    const win = $(`#${CSS.escape(winId)}`);
    const appId = winId === "games-app-win" ? CHROMEOS_GAME_LIBRARY_ID :
      win?.dataset.appId || this.wm.guessAppIdFromWinId(winId) || winId;
    const isGame = isChromeOsGame(appId, {
      type: win?.dataset.appType || (win?.dataset.isGame === "true" ? "game" : null),
    });
    const entry = { appId, icon, title, isGame };
    this.runningItems.set(winId, entry);
    if (isGame) return;

    const pinned = this.pinnedItems.find((pin) => pin.appId === appId && pin.el);
    if (pinned) {
      pinned.el.classList.add("running");
      if (winId === this.activeWinId) pinned.el.classList.add("active");
      return;
    }

    const item = createShelfAppButton(
      "shelf-running-item",
      { "data-win-id": winId, "data-app-id": appId },
      icon,
      getAppRegistry().getAppDisplayName(appId, getChromeOsAppName(appId, title)),
    );
    item.classList.toggle("active", winId === this.activeWinId);

    item.addEventListener("click", () => {
      this.focusRunningWindow($(`#${CSS.escape(winId)}`));
    });
    item.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const targetWin = $(`#${CSS.escape(winId)}`);
      if (!targetWin) return;
      showStartStyleMenu(e, (addMenuItem, addSeparator) => {
        if (this.wm.buildContextMenuItems) {
          this.wm.buildContextMenuItems(addMenuItem, addSeparator, targetWin);
        }
        addSeparator();
        addMenuItem(
          "Close",
          () => this.wm.closeWindow(targetWin),
          "papirus:actions/window-close",
        );
        if (appId === CHROMEOS_GAME_LIBRARY_ID) {
          this.addRunningGameMenuItems(addMenuItem, addSeparator);
        }
      });
    });

    this.appsContainer.appendChild(item);
    entry.el = item;
  }

  removeRunningItem(winId) {
    const entry = this.runningItems.get(winId);
    if (!entry) return;
    this.runningItems.delete(winId);
    entry.el?.remove();
    const pinned = this.pinnedItems.find((pin) => pin.appId === entry.appId);
    if (![...this.runningItems.values()].some((other) => other.appId === entry.appId)) {
      pinned?.el?.classList.remove("running", "active");
    }
    if (this.activeWinId === winId) this.updateActiveState(null);
  }

  updateActiveState(winId) {
    this.activeWinId = winId;
    const activeApp = this.runningItems.get(winId)?.appId;
    this.pinnedItems.forEach((pin) => {
      pin.el?.classList.toggle("active", pin.appId === activeApp);
    });
    this.runningItems.forEach((entry, id) => {
      entry.el?.classList.toggle("active", id === winId);
    });
  }

  handleFocus({ winId }) {
    this.updateActiveState(winId);
  }

  handleClosed({ winId }) {
    this.removeRunningItem(winId);
  }

  onSettingsChanged() {
    this.applySettings();
  }

  applySettings() {
    const pos = os.storage.get(StorageKeys.chromeOsShelfPosition) || "bottom";
    const autoHide =
      os.storage.get(StorageKeys.chromeOsShelfAutoHide) === "true";

    if (this.el) {
      this.el.dataset.shelfPos = pos;
      this.el.className = this.el.className
        .replace(/shelf-pos-\w+/g, "")
        .trim()
        .split(" ")
        .filter(Boolean)
        .concat(`shelf-pos-${pos}`)
        .join(" ");
      this.el.classList.toggle("shelf-autohide", autoHide);
    }
  }
}
