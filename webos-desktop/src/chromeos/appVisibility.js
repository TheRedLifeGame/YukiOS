import { appMap } from "../games/gamesList.js";

export const CHROMEOS_GAME_LIBRARY_ID = "steamApp";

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
