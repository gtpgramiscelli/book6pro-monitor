import { APP_VERSION, RELEASES_PAGE_URL, REPO_URL, TARGET_SKU, compareSemver } from "./format.js";

const CLOUD_RAW_BASE =
  "https://raw.githubusercontent.com/gtpgramiscelli/book6pro-monitor/main/data";
const RELEASES_API =
  "https://api.github.com/repos/gtpgramiscelli/book6pro-monitor/releases/latest";

const CACHE_KEY = "book6pro_mobile_cloud_cache_v2";
const SETTINGS_KEY = "book6pro_mobile_settings_v2";

const DEFAULT_SETTINGS = {
  theme: "system", // "system" | "light" | "dark"
  notify_buy_zone: true,
  sync_interval_minutes: 60, // 0 | 30 | 60 | 120
};

let reqSeq = 0;
const pendingAsync = new Map();

// Callback hooks invoked from Android Kotlin via WebView.evaluateJavascript
window.__book6Resolve = (id, jsonPayload) => {
  const entry = pendingAsync.get(id);
  if (!entry) return;
  pendingAsync.delete(id);
  try {
    const parsed = typeof jsonPayload === "string" ? JSON.parse(jsonPayload) : jsonPayload;
    entry.resolve(parsed);
  } catch (err) {
    entry.reject(err);
  }
};

window.__book6Reject = (id, message) => {
  const entry = pendingAsync.get(id);
  if (!entry) return;
  pendingAsync.delete(id);
  entry.reject(new Error(String(message || "Erro nativo desconhecido")));
};

function androidBridge() {
  return typeof window !== "undefined" && window.Book6Android ? window.Book6Android : null;
}

export function isAndroidNative() {
  return Boolean(androidBridge());
}

export function isIosDevice() {
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isAndroidBrowser() {
  if (isAndroidNative()) return false;
  return /Android/i.test(navigator.userAgent || "");
}

export function isStandalonePwa() {
  if (isAndroidNative()) return true;
  return Boolean(
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator?.standalone === true
  );
}

function callAndroidAsync(methodName, ...args) {
  return new Promise((resolve, reject) => {
    const bridge = androidBridge();
    if (!bridge || typeof bridge[methodName] !== "function") {
      reject(new Error(`Método nativo ${methodName} indisponível.`));
      return;
    }
    const id = `req_${++reqSeq}_${Date.now()}`;
    const timer = setTimeout(() => {
      if (pendingAsync.has(id)) {
        pendingAsync.delete(id);
        reject(new Error("Tempo limite excedido na operação nativa."));
      }
    }, 35000);
    pendingAsync.set(id, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
    try {
      bridge[methodName](id, ...args);
    } catch (err) {
      clearTimeout(timer);
      pendingAsync.delete(id);
      reject(err);
    }
  });
}

function loadLocalCloudCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocalCloudCache(bundle) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(bundle));
  } catch {
    // ignore quota errors
  }
}

async function fetchJsonWithFallback(filename) {
  const ts = Date.now();
  const isLocalDev =
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "localhost";

  // When previewing locally on localhost, try ../data/ first if online fetch is skipped/offline
  const urls = isLocalDev
    ? [`../data/${filename}?t=${ts}`, `${CLOUD_RAW_BASE}/${filename}?t=${ts}`]
    : [`${CLOUD_RAW_BASE}/${filename}?t=${ts}`];

  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        return { data: await res.json(), fromLocal: url.startsWith("../data/") };
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  return { data: null, error: lastErr?.message || "Falha de rede" };
}

export async function fetchCloudData() {
  if (isAndroidNative()) {
    return callAndroidAsync("fetchCloudDataAsync");
  }

  const cached = loadLocalCloudCache();
  const [lsRes, phRes, wsRes] = await Promise.all([
    fetchJsonWithFallback("latest_status.json"),
    fetchJsonWithFallback("price_history.json"),
    fetchJsonWithFallback("weekly_summary.json"),
  ]);

  const warnings = [];
  let cloudHits = 0;
  let cacheHits = 0;

  const pick = (res, key, label) => {
    if (res.data) {
      cloudHits += 1;
      return res.data;
    }
    if (cached && cached[key]) {
      cacheHits += 1;
      warnings.push(`${label}: usando cópia offline (${res.error || "sem conexão"}).`);
      return cached[key];
    }
    warnings.push(`${label}: indisponível (${res.error || "sem conexão"}).`);
    return null;
  };

  const latest_status = pick(lsRes, "latest_status", "Status atual");
  const price_history = pick(phRes, "price_history", "Histórico");
  const weekly_summary = pick(wsRes, "weekly_summary", "Resumo semanal");

  let source_mode = "empty";
  if (cloudHits === 3) {
    source_mode = "cloud";
  } else if (cloudHits > 0) {
    source_mode = "partial";
  } else if (cacheHits > 0) {
    source_mode = "cache";
  }

  const bundle = {
    latest_status,
    price_history,
    weekly_summary,
    source_mode,
    synced_at_iso:
      cloudHits > 0 ? new Date().toISOString() : cached?.synced_at_iso || new Date().toISOString(),
    warnings,
  };

  if (cloudHits > 0) {
    saveLocalCloudCache(bundle);
  }
  return bundle;
}

export async function runLiveCheck(targetCeilingBrl, historicalLowBrl) {
  if (!isAndroidNative()) {
    throw new Error("A checagem direta sem CORS está disponível no App Android (.apk).");
  }
  const ceil = targetCeilingBrl != null ? Number(targetCeilingBrl) : -1;
  const low = historicalLowBrl != null ? Number(historicalLowBrl) : -1;
  return callAndroidAsync("runLiveCheckAsync", ceil, low);
}

export async function getLastLiveCheck() {
  if (isAndroidNative()) {
    try {
      const raw = androidBridge().getLastLiveCheckJson();
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function getSettings() {
  if (isAndroidNative()) {
    try {
      const raw = androidBridge().getSettingsJson();
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      // fall through
    }
  }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(next) {
  const sanitized = {
    ...DEFAULT_SETTINGS,
    ...next,
  };
  if (isAndroidNative()) {
    try {
      androidBridge().saveSettingsJson(JSON.stringify(sanitized));
    } catch {
      // ignore
    }
  }
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore
  }
  return sanitized;
}

export function syncNativeTheme(effectiveTheme) {
  if (isAndroidNative() && typeof androidBridge().setSystemBarsTheme === "function") {
    try {
      androidBridge().setSystemBarsTheme(effectiveTheme);
    } catch {
      // ignore
    }
  }
}

export async function copyToClipboard(text) {
  if (!text) return false;
  if (isAndroidNative() && typeof androidBridge().copyToClipboard === "function") {
    try {
      androidBridge().copyToClipboard(String(text));
      return true;
    } catch {
      // fallback
    }
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(String(text));
      navigator.vibrate?.(12);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = String(text);
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (ok) navigator.vibrate?.(12);
    return ok;
  } catch {
    return false;
  }
}

export function openExternalUrl(url) {
  if (!url || !/^https?:\/\//i.test(String(url))) return;
  if (isAndroidNative() && typeof androidBridge().openExternalUrl === "function") {
    try {
      androidBridge().openExternalUrl(String(url));
      return;
    } catch {
      // fallback
    }
  }
  window.open(String(url), "_blank", "noopener,noreferrer");
}

export function triggerNativeTestNotification() {
  if (isAndroidNative() && typeof androidBridge().sendTestNotification === "function") {
    return androidBridge().sendTestNotification();
  }
  return "unavailable";
}

export function requestNativeNotificationPermission() {
  if (isAndroidNative() && typeof androidBridge().requestNotificationPermission === "function") {
    androidBridge().requestNotificationPermission();
  }
}

export function getNativeNotificationStatus() {
  if (isAndroidNative() && typeof androidBridge().getNotificationPermissionStatus === "function") {
    try {
      return androidBridge().getNotificationPermissionStatus();
    } catch {
      return "unknown";
    }
  }
  return "web";
}

export function getAppInfo() {
  if (isAndroidNative() && typeof androidBridge().getAppInfoJson === "function") {
    try {
      return JSON.parse(androidBridge().getAppInfoJson());
    } catch {
      // fallback
    }
  }
  return {
    version: APP_VERSION,
    platform: isAndroidNative() ? "android" : isIosDevice() ? "ios-pwa" : "web-pwa",
    sku: TARGET_SKU,
    repo_url: REPO_URL,
    releases_url: RELEASES_PAGE_URL,
  };
}

export async function checkAppUpdate() {
  if (isAndroidNative()) {
    return callAndroidAsync("checkAppUpdateAsync");
  }
  try {
    const res = await fetch(RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const tag = String(data.tag_name || "").replace(/^v/i, "");
    const apkAsset = (data.assets || []).find((a) =>
      String(a.name || "").toLowerCase().endsWith(".apk")
    );
    const hasUpdate = Boolean(tag && compareSemver(tag, APP_VERSION) > 0);
    return {
      current_version: APP_VERSION,
      latest_version: tag || null,
      update_available: hasUpdate,
      release_url: data.html_url || RELEASES_PAGE_URL,
      apk_url: apkAsset?.browser_download_url || null,
      release_name: data.name || null,
      message: hasUpdate && apkAsset
        ? `Versão v${tag} disponível com APK oficial.`
        : hasUpdate
          ? `Nova release v${tag} publicada no GitHub.`
          : `Você já está na versão mais recente (v${APP_VERSION}).`,
    };
  } catch (err) {
    return {
      current_version: APP_VERSION,
      latest_version: null,
      update_available: false,
      release_url: RELEASES_PAGE_URL,
      apk_url: null,
      message: `Não foi possível consultar Releases agora (${err?.message || "offline"}).`,
    };
  }
}

export function notifyAndroidPullRefreshDone() {
  if (isAndroidNative() && typeof androidBridge().onPullRefreshComplete === "function") {
    try {
      androidBridge().onPullRefreshComplete();
    } catch {
      // ignore
    }
  }
}

export function setNativePullRefreshEnabled(enabled) {
  if (isAndroidNative() && typeof androidBridge().setPullRefreshEnabled === "function") {
    try {
      androidBridge().setPullRefreshEnabled(Boolean(enabled));
    } catch {
      // ignore
    }
  }
}
