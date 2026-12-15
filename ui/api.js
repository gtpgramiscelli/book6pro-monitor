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
    if (typeof window.__BOOK6_PREVIEW_FETCH_CLOUD__ === "function") {
      return window.__BOOK6_PREVIEW_FETCH_CLOUD__();
    }
    const warnings = [];
    let okCount = 0;
    const load = async (name) => {
      try {
        const res = await fetch(`../data/${name}?t=${Date.now()}`);
        if (!res.ok) {
          warnings.push(`${name} retornou HTTP ${res.status}`);
          return null;
        }
        okCount += 1;
        return await res.json();
      } catch (err) {
        warnings.push(`Falha ao carregar ${name}: ${err?.message || err}`);
        return null;
      }
    };
    const [price_history, weekly_summary, latest_status] = await Promise.all([
      load("price_history.json"),
      load("weekly_summary.json"),
      load("latest_status.json"),
    ]);
    const source_mode = okCount === 3 ? "cloud" : okCount > 0 ? "partial" : "empty";
    return {
      price_history,
      weekly_summary,
      latest_status,
      source_mode,
      synced_at_iso: new Date().toISOString(),
      warnings,
    };
  }
  return invokeCmd("fetch_cloud_data");
}

export async function getLastLiveCheck() {
  if (!isTauriRuntime()) {
    if (window.__BOOK6_PREVIEW_LIVE_REPORT__) {
      return window.__BOOK6_PREVIEW_LIVE_REPORT__;
    }
    try {
      const raw = localStorage.getItem("book6pro_last_live_check");
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore storage errors
    }
    return null;
  }
  try {
    return await invokeCmd("get_last_live_check");
  } catch {
    return null;
  }
}

export async function checkLiveNow(targetCeilingBrl, historicalLowBrl) {
  if (!isTauriRuntime()) {
    if (typeof window.__BOOK6_PREVIEW_LIVE_CHECK__ === "function") {
      const rep = await window.__BOOK6_PREVIEW_LIVE_CHECK__(targetCeilingBrl, historicalLowBrl);
      try {
        localStorage.setItem("book6pro_last_live_check", JSON.stringify(rep));
      } catch {
        // ignore
      }
      return rep;
    }
    throw new Error("Execute no aplicativo desktop Windows (Tauri) para rodar a checagem ao vivo.");
  }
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
  if (!isTauriRuntime()) {
    return "Modo pré-visualização: notificação nativa disponível no app Windows.";
  }
  return invokeCmd("test_notification");
}

export async function checkAppUpdate() {
  if (!isTauriRuntime()) {
    if (typeof window.__BOOK6_PREVIEW_CHECK_UPDATE__ === "function") {
      return window.__BOOK6_PREVIEW_CHECK_UPDATE__();
    }
    return {
      current_version: "2.0.0",
      latest_version: "2.0.0",
      update_available: false,
      release_url: "https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest",
      installer_url: null,
      release_name: "v2.0.0",
      published_at: null,
      message: "Você já está na versão mais recente (v2.0.0).",
    };
  }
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
      version: "2.0.0",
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
