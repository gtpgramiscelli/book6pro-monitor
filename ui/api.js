function tauriCore() {
  return window.__TAURI__?.core ?? null;
}

function tauriEvent() {
  return window.__TAURI__?.event ?? null;
}

export function isTauriRuntime() {
  return Boolean(tauriCore()?.invoke);
}

async function invokeCmd(cmd, args = {}) {
  const core = tauriCore();
  if (!core?.invoke) {
    throw new Error("Execute no aplicativo desktop Windows (Tauri) para usar esta função.");
  }
  return core.invoke(cmd, args);
}

export async function fetchCloudData() {
  if (!isTauriRuntime()) {
    // Graceful browser preview fallback (tries local ../data/*.json if served over HTTP)
    const load = async (name) => {
      try {
        const res = await fetch(`../data/${name}?t=${Date.now()}`);
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    };
    const [price_history, weekly_summary, latest_status] = await Promise.all([
      load("price_history.json"),
      load("weekly_summary.json"),
      load("latest_status.json"),
    ]);
    return {
      price_history,
      weekly_summary,
      latest_status,
      source_mode: price_history || latest_status ? "cache" : "empty",
      synced_at_iso: new Date().toISOString(),
      warnings: ["Modo pré-visualização no navegador (sem backend nativo Tauri)."],
    };
  }
  return invokeCmd("fetch_cloud_data");
}

export async function checkLiveNow(targetCeilingBrl, historicalLowBrl) {
  return invokeCmd("check_live_now", {
    targetCeilingBrl: targetCeilingBrl ?? null,
    historicalLowBrl: historicalLowBrl ?? null,
  });
}

export async function getSettings() {
  if (!isTauriRuntime()) {
    try {
      const raw = localStorage.getItem("book6pro_settings");
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore storage errors
    }
    return {
      minimize_to_tray: true,
      notify_buy_zone: true,
      sync_interval_minutes: 60,
      theme: "system",
      last_notified_key: null,
    };
  }
  return invokeCmd("get_settings");
}

export async function saveSettings(settings) {
  if (!isTauriRuntime()) {
    try {
      localStorage.setItem("book6pro_settings", JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
    return settings;
  }
  return invokeCmd("save_settings", { settings });
}

export async function testNotification() {
  return invokeCmd("test_notification");
}

export async function checkAppUpdate() {
  return invokeCmd("check_app_update");
}

export async function openExternalUrl(url) {
  if (!url || !String(url).startsWith("https://")) {
    return;
  }
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  return invokeCmd("open_external_url", { url });
}

export async function getAppInfo() {
  if (!isTauriRuntime()) {
    return {
      version: "1.0.0",
      sku: "NP960XJG-LG1BR",
      repo_url: "https://github.com/gtpgramiscelli/book6pro-monitor",
      releases_url: "https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest",
    };
  }
  return invokeCmd("get_app_info");
}

export async function listenEvent(eventName, handler) {
  const ev = tauriEvent();
  if (!ev?.listen) return () => {};
  return ev.listen(eventName, (event) => handler(event.payload));
}
