import { os, StorageKeys } from "../../framework.js";
import { parseLocalTarget } from "../../shared/virtualFsNet.js";

export function isNoProxyEnabled() {
  return os.storage.get(StorageKeys.browserNoProxy) === true;
}

export function setNoProxyEnabled(enabled) {
  os.storage.set(StorageKeys.browserNoProxy, enabled);
}

export function getDirectPageUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/\.$/, "");
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !hostname.endsWith(".onion") &&
      !parseLocalTarget(url.href)
    ) {
      return url.href;
    }
  } catch {}
  return "";
}
