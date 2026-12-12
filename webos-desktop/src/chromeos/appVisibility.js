import { appMap } from "../games/gamesList.js";

export const CHROMEOS_GAME_LIBRARY_ID = "steamApp";

export const CHROMEOS_DEFAULT_APPS = Object.freeze([
  "browserApp",
  "explorerApp",
  "settingsApp",
  "cameraApp",
  "calculatorApp",
  "clockApp",
  "notepadApp",
  "terminalApp",
  CHROMEOS_GAME_LIBRARY_ID,
]);

const chromeOsAppNames = new Map([
  ["browserApp", "Browser"],
  ["explorerApp", "Files"],
  ["cameraApp", "Camera"],
  ["notepadApp", "Text"],
  ["mediaPlayerApp", "Media Player"],
  [CHROMEOS_GAME_LIBRARY_ID, "YukiSteam"],
]);

export function getChromeOsAppName(appId, fallback) {
  return chromeOsAppNames.get(appId) || fallback || appId;
}

const individualGames = new Set([
  "azerunApp",
  "chessApp",
  "geoguessrApp",
  "lolbeansApp",
  "skribblApp",
]);

export function isChromeOsGame(appId, appData) {
  return (
    appId !== CHROMEOS_GAME_LIBRARY_ID &&
    (appData?.type === "game" ||
      appData?.type === "swf" ||
      appData?.type === "megadrive" ||
      Object.hasOwn(appMap, appId) ||
      individualGames.has(appId))
  );
}
