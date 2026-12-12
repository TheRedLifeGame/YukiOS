import { APP_DESCRIPTIONS, descriptionMap } from "../games/gameDescriptions.js";
import { resolveIconUrl, resolvePapirusUrl } from "../shared/assetResolver.js";
import { getAppRegistry } from "../appRegistry.js";
import {
  SETTINGS_CATEGORIES,
  launchSettingsPane,
} from "../settings/settingsNav.js";
import { StorageKeys, os } from "../framework.js";
import { KeybindManager } from "../keybindManager.js";
import { $, createElement } from "../shared/domUtils.js";
import { modeManager, MODES } from "../modeManager.js";
import { showContextMenu } from "../shared/contextMenu.js";
import { BusEvents } from "../core/EventBus.js";
import { CHROMEOS_GAME_LIBRARY_ID, isChromeOsGame } from "./appVisibility.js";

const SEARCH_DEBOUNCE = 150;
const FEATURED_APPS = [
  "browserApp", "explorerApp", "settingsApp", CHROMEOS_GAME_LIBRARY_ID, "terminalApp",
];
const LIBRARY_SEARCH_TERMS = "Yuki Steam game games game library arcade";

export function resolveChromeOsAppIcon(appId, icon) {
  if (appId === "explorerApp") return resolvePapirusUrl("papirus:places/folder-blue");
  if (appId === "browserApp") return resolveIconUrl("static/icons/chrome.webp");
  return resolveIconUrl(icon);
}

export class Launcher {
  constructor() {
    this.el = null;
    this.searchInput = null;
    this.gridContainer = null;
    this.recentSection = null;
    this.recentGrid = null;
    this.recentHeading = null;
    this.gridHeading = null;
    this.content = null;
    this.isOpen = false;
    this.searchDebounceTimer = null;
    this.keyboardHandler = null;
    this.boundClickOutside = this.handleClickOutside.bind(this);
    this.boundModeChanged = this.onModeChanged.bind(this);
    this.domCreated = false;
    this.shelf = null;
  }

  setShelf(shelf) {
    this.shelf = shelf;
  }

  init() {
    this.bindGlobalEvents();
    os.events.on(BusEvents.MODE_ENTERED, this.boundModeChanged);
    os.events.on(BusEvents.MODE_EXITED, this.boundModeChanged);
  }

  destroy() {
    this.close();
    if (this.el) {
      this.el.remove();
      this.el = null;
    }
    document.removeEventListener("click", this.boundClickOutside);
    if (this.keyboardHandler) {
      document.removeEventListener("keydown", this.keyboardHandler);
      this.keyboardHandler = null;
    }
    os.events.off(BusEvents.MODE_ENTERED, this.boundModeChanged);
    os.events.off(BusEvents.MODE_EXITED, this.boundModeChanged);
  }

  onModeChanged({ id }) {
    if (id === MODES.CHROME_OS && !modeManager.isActive(MODES.CHROME_OS)) {
      this.close();
    }
  }

  createDOM() {
    this.el = createElement("div", { id: "chromeos-launcher" });
    this.el.innerHTML = `
      <div class="launcher-overlay">
        <div class="launcher-container">
          <div class="launcher-search-wrapper">
            <svg class="launcher-search-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
            <input type="search" class="launcher-search-input" placeholder="Search your apps and settings" aria-label="Search your apps and settings" autocomplete="off" spellcheck="false" />
          </div>
          <div class="launcher-content">
            <section class="launcher-recent" aria-labelledby="launcher-recent-title">
              <h2 id="launcher-recent-title" class="launcher-section-title launcher-sr-only">Suggested apps</h2>
              <div class="launcher-recent-grid"></div>
            </section>
            <h2 id="launcher-grid-title" class="launcher-section-title launcher-sr-only">All apps</h2>
            <div class="launcher-grid" aria-labelledby="launcher-grid-title"></div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.el);
    this.searchInput = $(".launcher-search-input", this.el);
    this.gridContainer = $(".launcher-grid", this.el);
    this.recentSection = $(".launcher-recent", this.el);
    this.recentGrid = $(".launcher-recent-grid", this.el);
    this.recentHeading = $("#launcher-recent-title", this.el);
    this.gridHeading = $("#launcher-grid-title", this.el);
    this.content = $(".launcher-content", this.el);
    this.bindDOMEvents();
  }

  bindGlobalEvents() {
    this.keyboardHandler = (e) => {
      if (modeManager.isActive(MODES.CHROME_OS) && KeybindManager.matches(e, "chromeos.launcher")) {
        e.preventDefault();
        if (!e.repeat) this.toggle();
        return;
      }
      if (!this.isOpen) return;
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        this.close({ restoreFocus: true });
      }
    };
    document.addEventListener("keydown", this.keyboardHandler);
  }

  bindDOMEvents() {
    this.searchInput.addEventListener("input", () => this.handleSearch());
    this.searchInput.addEventListener("keydown", (e) =>
      this.handleSearchKeybind(e),
    );
    document.addEventListener("click", this.boundClickOutside);
  }

  handleClickOutside(e) {
    if (!this.isOpen) return;
    if (!this.el.contains(e.target) && !e.target.closest?.("#context-menu, .shelf-launcher-btn")) {
      this.close();
    }
  }

  handleSearchKeybind(e) {
    if (e.key !== "Enter" || e.isComposing || !this.searchInput.value.trim()) return;
    e.preventDefault();
    clearTimeout(this.searchDebounceTimer);
    this.renderApps(this.searchInput.value.trim());
    $(".launcher-app-item", this.gridContainer)?.click();
  }

  handleSearch() {
    clearTimeout(this.searchDebounceTimer);
    this.searchDebounceTimer = setTimeout(() => {
      if (this.isOpen) this.renderApps(this.searchInput.value.trim());
    }, SEARCH_DEBOUNCE);
  }

  toggle() {
    if (this.isOpen) {
      this.close({ restoreFocus: true });
    } else {
      this.open();
    }
  }

  open() {
    if (!modeManager.isActive(MODES.CHROME_OS)) return;
    if (!this.domCreated) {
      this.createDOM();
      this.domCreated = true;
    }
    this.isOpen = true;
    this.shelf?.launcherBtn?.setAttribute("aria-expanded", "true");
    this.el.style.display = "flex";
    requestAnimationFrame(() => {
      if (this.isOpen) this.el.classList.add("open");
    });
    this.searchInput.value = "";
    this.renderApps("");
    this.searchInput.focus();
  }

  close({ restoreFocus = false } = {}) {
    if (!this.isOpen) return;
    this.isOpen = false;
    clearTimeout(this.searchDebounceTimer);
    this.shelf?.launcherBtn?.setAttribute("aria-expanded", "false");
    if (restoreFocus) this.shelf?.launcherBtn?.focus();
    if (this.el) {
      this.el.classList.remove("open");
      const launcher = this.el;
      setTimeout(() => {
        if (!this.isOpen) launcher.style.display = "none";
      }, 250);
    }
  }

  fuzzyMatch(query, target) {
    const q = query.toLowerCase().trim();
    const t = target.toLowerCase().trim();
    if (!q) return true;
    if (t.includes(q)) return true;
    const qWords = q.split(/\s+/);
    const tWords = t.split(/\s+/);
    for (let i = 0; i < qWords.length; i++) {
      const qw = qWords[i];
      let matched = false;
      for (let j = 0; j < tWords.length; j++) {
        const tw = tWords[j];
        if (tw === qw || tw.startsWith(qw)) {
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
    return true;
  }

  renderApps(query) {
    this.gridContainer.replaceChildren();
    this.content.scrollTop = 0;
    this.el.classList.toggle("is-searching", Boolean(query));
    this.gridHeading.textContent = query ? "Search results" : "All apps";

    const appRegistry = getAppRegistry();
    const allApps = os.app.getAllApps();
    const results = [];

    const addAppResult = (appId, appData) => {
      if (
        isChromeOsGame(appId, appData) ||
        appRegistry.isAppUninstalled(appId) ||
        appRegistry.isAppDisabled(appId)
      ) {
        return;
      }

      const appTitle = appId === CHROMEOS_GAME_LIBRARY_ID ? "YukiSteam" : appData.title || appId;
      const title = appRegistry.getAppDisplayName(appId, appTitle);
      const description = (
        appData.description || APP_DESCRIPTIONS[appId] ||
        descriptionMap[appId] ||
        ""
      ).toLowerCase();

      const terms = appId === CHROMEOS_GAME_LIBRARY_ID ? LIBRARY_SEARCH_TERMS : "";
      if (![title, appTitle, terms, description].some((field) => this.fuzzyMatch(query, field))) return;

      results.push({
        appId,
        appData: { ...appData, title: appTitle },
        title,
        rank: this.getSearchRank(query, title, terms),
      });
    };

    Object.entries(allApps).forEach(([appId, appData]) => {
      addAppResult(appId, appData);
    });

    if (query) SETTINGS_CATEGORIES.forEach((cat) => {
      const title = `Settings: ${cat.title}`;

      if (this.fuzzyMatch(query, title.toLowerCase())) {
        const appId = `settings-${cat.id}`;

        if (!results.find((r) => r.appId === appId)) {
          results.push({
            appId,
            appData: {
              title,
              icon: cat.icon,
              type: "system",
              category: "system",
            },
            title,
            rank: this.getSearchRank(query, cat.title),
          });
        }
      }
    });

    results.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
    this.renderRecentApps(query, results);
    results.forEach(({ appId, appData }) => {
      const item = this.createAppItem(appId, appData);
      this.gridContainer.appendChild(item);
    });

    if (results.length === 0) {
      const empty = createElement("div", {
        className: "launcher-empty",
      });

      empty.textContent = "No apps found";
      this.gridContainer.appendChild(empty);
    }
  }

  getSearchRank(query, title, terms = "") {
    const needle = query.toLowerCase();
    const name = title.toLowerCase();
    if (!needle || name === needle || terms.toLowerCase().split(" ").includes(needle)) return 0;
    if (name.startsWith(needle)) return 1;
    return this.fuzzyMatch(needle, name) ? 2 : 3;
  }

  renderRecentApps(query, results) {
    this.recentGrid.replaceChildren();
    this.recentSection.hidden = Boolean(query);
    if (query) return;

    const saved = os.storage.get(StorageKeys.recentlyUsedApps);
    const recent = Array.isArray(saved) ? saved : [];
    const available = new Map(results.map((app) => [app.appId, app]));
    this.recentHeading.textContent = recent.some((id) => available.has(id)) ? "Recent apps" : "Suggested apps";
    const suggested = [...new Set([...recent, ...FEATURED_APPS])]
      .filter((id) => available.has(id))
      .slice(0, FEATURED_APPS.length);
    this.recentSection.hidden = suggested.length === 0;
    for (const appId of suggested) {
      const { appData } = available.get(appId);
      this.recentGrid.appendChild(this.createAppItem(appId, appData));
    }
  }

  createAppItem(appId, appData) {
    const item = createElement("button", {
      className: "launcher-app-item",
      attributes: { type: "button" },
    });
    item.dataset.appId = appId;

    const rawIcon = typeof appData.icon === "string"
      ? appData.icon
      : "papirus:actions/bookmark-new";
    const iconValue = resolveChromeOsAppIcon(appId, rawIcon);
    const iconEl = createElement("span", {
      className: "launcher-app-icon",
      attributes: { "aria-hidden": "true" },
    });
    if (/^fa(?:[a-z]*\s|-)/.test(iconValue)) {
      iconEl.appendChild(createElement("i", { className: iconValue }));
    } else {
      const img = createElement("img", {
        className: rawIcon.startsWith("papirus:") ? "papirus-icon papirus-icon--32" : "",
        attributes: { src: iconValue, alt: "", loading: "lazy" },
      });
      iconEl.appendChild(img);
    }
    item.appendChild(iconEl);

    const label = createElement("span", { className: "launcher-app-label" });
    const appRegistry = getAppRegistry();
    label.textContent = appRegistry.getAppDisplayName(
      appId,
      appData.title || appId,
    );
    item.appendChild(label);

    item.addEventListener("click", () => {
      if (appId.startsWith("settings-")) {
        const key = appId.replace("settings-", "");
        const cat = SETTINGS_CATEGORIES.find((c) => c.id === key);
        launchSettingsPane(cat ? cat.pane : key);
      } else {
        os.app.launch(appId).catch(() => {});
      }
      this.close();
    });

    item.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isSettings = appId.startsWith("settings-");
      const isPinned = this.shelf && this.shelf.isPinned(appId);
      const isProtected = appRegistry.isProtected(appId);

      const items = [
        {
          id: "ctx-open",
          label: "Open",
          action: "open",
          icon: "papirus:actions/media-playback-start",
        },
        "hr",
      ];

      if (!isSettings && this.shelf) {
        items.push({
          id: "ctx-pin",
          label: isPinned ? "Unpin from shelf" : "Pin to shelf",
          action: "togglePin",
          icon: isPinned
            ? "papirus:actions/window-pin"
            : "papirus:actions/list-add",
        });
        items.push("hr");
      }

      items.push({
        id: "ctx-rename",
        label: "Rename",
        action: "rename",
        icon: "papirus:actions/edit",
      });

      if (!isSettings && !isProtected) {
        items.push({
          id: "ctx-delete",
          label: "Delete",
          action: "delete",
          icon: "papirus:actions/entry-delete",
        });
      }

      showContextMenu(e, items, {
        open: () => {
          if (isSettings) {
            const key = appId.replace("settings-", "");
            const cat = SETTINGS_CATEGORIES.find((c) => c.id === key);
            launchSettingsPane(cat ? cat.pane : key);
          } else {
            os.app.launch(appId).catch(() => {});
          }
          this.close();
        },
        togglePin: () => {
          if (!this.shelf) return;
          if (isPinned) {
            this.shelf.unpinApp(appId);
          } else {
            this.shelf.pinApp(
              appId,
              appData.title || appId,
              appData.icon || "papirus:actions/bookmark-new",
            );
          }
        },
        rename: async () => {
          const current = appRegistry.getAppDisplayName(
            appId,
            appData.title || appId,
          );
          const newName = await os.dialog.prompt(
            "Rename",
            "Enter a new name:",
            current,
          );
          if (newName && newName.trim()) {
            appRegistry.setAppName(appId, newName.trim());
            label.textContent = newName.trim();
          }
        },
        delete: async () => {
          const confirmed = await os.dialog.confirm(
            "Delete",
            `Delete "${appData.title || appId}"?`,
          );
          if (confirmed) {
            appRegistry.uninstallApp(appId);
            item.remove();
          }
        },
      });
    });

    return item;
  }
}

let launcherInstance = null;

export function getLauncher() {
  if (!launcherInstance) {
    launcherInstance = new Launcher();
  }
  return launcherInstance;
}

export function initLauncher() {
  getLauncher().init();
}

export function destroyLauncher() {
  if (launcherInstance) {
    launcherInstance.destroy();
    launcherInstance = null;
  }
}
