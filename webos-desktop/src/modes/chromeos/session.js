import { MODES } from "../../modeManager.js";
import { SystemUtilities } from "../../system.js";
import { SessionMode } from "../shared/sessionBase.js";

const chromeSession = new SessionMode(MODES.CHROME_OS);

export function applyChromeOsSettings() {
  chromeSession.enter();
  SystemUtilities.setWallpaper(
    "/static/wallpapers/chromeos-wallpapers/chromeos-default.jpg",
  );
}

export function disableChromeOsSettings() {
  chromeSession.exit();
}
