pub mod monitor;

use monitor::{
    build_buy_zone_notification, build_live_buy_zone_notification, compare_semver,
    extract_thresholds_from_bundle, format_tray_tooltip, now_brt_iso, run_live_check,
    select_best_price_and_store, AppSettings, CloudBundle, LiveCheckReport, UpdateCheckResult,
    APP_VERSION, CLOUD_RAW_BASE, RELEASES_LATEST_API, RELEASES_PAGE_URL, REPO_URL, TARGET_SKU,
};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

const TRAY_ID: &str = "main-tray";
const CHROME_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

pub struct AppState {
    pub http: reqwest::Client,
    pub settings: Mutex<AppSettings>,
    pub last_bundle: Mutex<Option<CloudBundle>>,
    pub last_live_report: Mutex<Option<LiveCheckReport>>,
    pub last_sync_instant: Mutex<Instant>,
}

fn app_data_root(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Não foi possível localizar app_data_dir: {}", e))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Erro ao criar diretório de dados: {}", e))?;
    Ok(dir)
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_root(app)?.join("settings.json"))
}

fn cache_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app_data_root(app)?.join("cache");
    fs::create_dir_all(&dir).map_err(|e| format!("Erro ao criar diretório de cache: {}", e))?;
    Ok(dir)
}

/// Writes a file atomically via a temporary sibling file + rename.
fn write_file_atomic(path: &Path, content: &str) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, content)?;
    if let Err(err) = fs::rename(&tmp, path) {
        // On Windows, fs::rename may fail if target exists; remove target & retry cleanly.
        let _ = fs::remove_file(path);
        fs::rename(&tmp, path).map_err(|_| err)?;
    }
    Ok(())
}

fn load_settings_from_disk(app: &AppHandle) -> AppSettings {
    if let Ok(path) = settings_path(app) {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<AppSettings>(&raw) {
                return parsed.sanitized();
            }
        }
    }
    AppSettings::default()
}

fn persist_settings_to_disk(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let path = settings_path(app)?;
    let serialized = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Erro ao serializar configurações: {}", e))?;
    write_file_atomic(&path, &serialized)
        .map_err(|e| format!("Erro ao salvar configurações: {}", e))
}

fn write_cache_file(app: &AppHandle, filename: &str, value: &Value) {
    if let Ok(dir) = cache_dir(app) {
        if let Ok(json) = serde_json::to_string_pretty(value) {
            let _ = write_file_atomic(&dir.join(filename), &json);
        }
    }
}

fn read_cache_file(app: &AppHandle, filename: &str) -> Option<Value> {
    let dir = cache_dir(app).ok()?;
    let raw = fs::read_to_string(dir.join(filename)).ok()?;
    serde_json::from_str(&raw).ok()
}

fn persist_last_live_report(app: &AppHandle, report: &LiveCheckReport) {
    if let Ok(dir) = cache_dir(app) {
        if let Ok(json) = serde_json::to_string_pretty(report) {
            let _ = write_file_atomic(&dir.join("last_live_check.json"), &json);
        }
    }
}

fn load_last_live_report(app: &AppHandle) -> Option<LiveCheckReport> {
    let dir = cache_dir(app).ok()?;
    let raw = fs::read_to_string(dir.join("last_live_check.json")).ok()?;
    serde_json::from_str(&raw).ok()
}

fn maybe_dispatch_buy_zone_notification(
    app: &AppHandle,
    state: &AppState,
    dedup_key: String,
    title: String,
    body: String,
) {
    let should_notify = {
        if let Ok(mut s_guard) = state.settings.lock() {
            if s_guard.notify_buy_zone
                && s_guard.last_notified_key.as_deref() != Some(dedup_key.as_str())
            {
                s_guard.last_notified_key = Some(dedup_key);
                let _ = persist_settings_to_disk(app, &s_guard);
                true
            } else {
                false
            }
        } else {
            false
        }
    };

    if should_notify {
        let _ = app.notification().builder().title(title).body(body).show();
    }
}

fn update_tray_tooltip_text(app: &AppHandle, tooltip: &str) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

fn update_tray_from_bundle(app: &AppHandle, bundle: &CloudBundle) {
    let (ceiling, _) = extract_thresholds_from_bundle(bundle);
    if let Some(ls) = &bundle.latest_status {
        let eff = ls.get("best_effective_brl").and_then(|v| v.as_f64());
        let inst = ls.get("best_installment_brl").and_then(|v| v.as_f64());
        let eff_store = ls.get("best_store").and_then(|v| v.as_str());
        let inst_store = ls.get("best_installment_store").and_then(|v| v.as_str());
        let (best, store) = select_best_price_and_store(eff, eff_store, inst, inst_store);
        let in_zone = ls
            .get("in_buy_zone")
            .and_then(|v| v.as_bool())
            .unwrap_or_else(|| best.is_some_and(|p| p <= ceiling + 1e-6));
        let text = format_tray_tooltip(best, store, ceiling, in_zone, false);
        update_tray_tooltip_text(app, &text);
    }
}

fn update_tray_from_live_report(app: &AppHandle, report: &LiveCheckReport) {
    let eff_store = report
        .best_effective_store
        .as_deref()
        .or(report.best_cash_store.as_deref());
    let (best, store) = select_best_price_and_store(
        report.best_effective_brl.or(report.best_cash_brl),
        eff_store,
        report.best_installment_brl,
        report.best_installment_store.as_deref(),
    );
    let text = format_tray_tooltip(
        best,
        store,
        report.target_ceiling_brl,
        report.in_buy_zone,
        true,
    );
    update_tray_tooltip_text(app, &text);
}

async fn fetch_single_cloud_json(
    client: &reqwest::Client,
    filename: &str,
    epoch: u64,
) -> Result<Value, String> {
    let url = format!("{}/{}?t={}", CLOUD_RAW_BASE, filename, epoch);
    let resp = tokio::time::timeout(
        Duration::from_secs(12),
        client
            .get(&url)
            .header("Cache-Control", "no-cache")
            .send(),
    )
    .await
    .map_err(|_| format!("Timeout ao baixar {}", filename))?
    .map_err(|e| format!("Erro de rede em {}: {}", filename, e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "{} retornou HTTP {}",
            filename,
            resp.status().as_u16()
        ));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("JSON inválido em {}: {}", filename, e))
}

async fn perform_cloud_sync(
    app: &AppHandle,
    client: &reqwest::Client,
    allow_notification: bool,
) -> CloudBundle {
    let epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let (ph_res, ws_res, ls_res) = tokio::join!(
        fetch_single_cloud_json(client, "price_history.json", epoch),
        fetch_single_cloud_json(client, "weekly_summary.json", epoch),
        fetch_single_cloud_json(client, "latest_status.json", epoch),
    );

    let mut warnings = Vec::new();
    let mut cloud_hits = 0usize;
    let mut cache_hits = 0usize;

    let price_history = match ph_res {
        Ok(v) => {
            cloud_hits += 1;
            write_cache_file(app, "price_history.json", &v);
            Some(v)
        }
        Err(e) => {
            warnings.push(e);
            match read_cache_file(app, "price_history.json") {
                Some(cached) => {
                    cache_hits += 1;
                    Some(cached)
                }
                None => None,
            }
        }
    };

    let weekly_summary = match ws_res {
        Ok(v) => {
            cloud_hits += 1;
            write_cache_file(app, "weekly_summary.json", &v);
            Some(v)
        }
        Err(e) => {
            warnings.push(e);
            match read_cache_file(app, "weekly_summary.json") {
                Some(cached) => {
                    cache_hits += 1;
                    Some(cached)
                }
                None => None,
            }
        }
    };

    let latest_status = match ls_res {
        Ok(v) => {
            cloud_hits += 1;
            write_cache_file(app, "latest_status.json", &v);
            Some(v)
        }
        Err(e) => {
            warnings.push(e);
            match read_cache_file(app, "latest_status.json") {
                Some(cached) => {
                    cache_hits += 1;
                    Some(cached)
                }
                None => None,
            }
        }
    };

    let source_mode = if cloud_hits == 3 {
        "cloud".to_string()
    } else if cloud_hits > 0 {
        "partial".to_string()
    } else if cache_hits > 0 {
        "cache".to_string()
    } else {
        "empty".to_string()
    };

    let bundle = CloudBundle {
        price_history,
        weekly_summary,
        latest_status,
        source_mode,
        synced_at_iso: now_brt_iso(),
        warnings,
    };

    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut guard) = state.last_bundle.lock() {
            *guard = Some(bundle.clone());
        }
        if let Ok(mut ts_guard) = state.last_sync_instant.lock() {
            *ts_guard = Instant::now();
        }

        update_tray_from_bundle(app, &bundle);

        if allow_notification {
            if let Some(ls) = &bundle.latest_status {
                if let Some((dedup_key, title, body)) = build_buy_zone_notification(ls) {
                    maybe_dispatch_buy_zone_notification(app, &state, dedup_key, title, body);
                }
            }
        }
    }

    bundle
}

async fn check_app_update_inner(client: &reqwest::Client) -> Result<UpdateCheckResult, String> {
    let resp = tokio::time::timeout(
        Duration::from_secs(12),
        client
            .get(RELEASES_LATEST_API)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", format!("Book6ProMonitor/{}", APP_VERSION))
            .send(),
    )
    .await
    .map_err(|_| "Tempo limite excedido ao verificar atualizações no GitHub.".to_string())?
    .map_err(|e| format!("Falha de conexão com o GitHub: {}", e))?;

    if resp.status().as_u16() == 404 {
        return Ok(UpdateCheckResult {
            current_version: APP_VERSION.to_string(),
            latest_version: Some(APP_VERSION.to_string()),
            update_available: false,
            release_url: RELEASES_PAGE_URL.to_string(),
            installer_url: None,
            release_name: None,
            published_at: None,
            message: "Nenhuma release publicada ainda — você está na versão mais recente."
                .to_string(),
        });
    }

    if !resp.status().is_success() {
        return Err(format!(
            "GitHub Releases retornou HTTP {}",
            resp.status().as_u16()
        ));
    }

    let json: Value = resp
        .json()
        .await
        .map_err(|e| format!("JSON inválido do GitHub Releases: {}", e))?;

    let tag = json
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or(APP_VERSION)
        .to_string();
    let clean_latest = tag.trim_start_matches(['v', 'V']).to_string();
    let html_url = json
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or(RELEASES_PAGE_URL)
        .to_string();
    let release_name = json
        .get("name")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let published_at = json
        .get("published_at")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    // Prefer NSIS `-setup.exe`, then any `.exe`, then `.msi`
    let installer_url = json
        .get("assets")
        .and_then(|v| v.as_array())
        .and_then(|assets| {
            let find_suffix = |suffix: &str| {
                assets.iter().find(|a| {
                    a.get("name")
                        .and_then(|n| n.as_str())
                        .map(|n| n.to_lowercase().ends_with(suffix))
                        .unwrap_or(false)
                })
            };
            find_suffix("-setup.exe")
                .or_else(|| find_suffix(".exe"))
                .or_else(|| find_suffix(".msi"))
                .and_then(|a| a.get("browser_download_url").and_then(|u| u.as_str()))
                .map(|s| s.to_string())
        });

    let update_available = compare_semver(APP_VERSION, &clean_latest);
    let message = if update_available {
        format!(
            "Nova versão {} disponível (instalada: v{}).",
            tag, APP_VERSION
        )
    } else {
        format!("Você já está na versão mais recente (v{}).", APP_VERSION)
    };

    Ok(UpdateCheckResult {
        current_version: APP_VERSION.to_string(),
        latest_version: Some(clean_latest),
        update_available,
        release_url: html_url,
        installer_url,
        release_name,
        published_at,
        message,
    })
}

fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
async fn fetch_cloud_data(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<CloudBundle, String> {
    let client = state.http.clone();
    Ok(perform_cloud_sync(&app, &client, true).await)
}

#[tauri::command]
async fn sync_cloud_data(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<CloudBundle, String> {
    let client = state.http.clone();
    Ok(perform_cloud_sync(&app, &client, true).await)
}

#[tauri::command]
async fn get_initial_data(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<CloudBundle, String> {
    if let Ok(guard) = state.last_bundle.lock() {
        if let Some(bundle) = guard.as_ref() {
            return Ok(bundle.clone());
        }
    }
    let client = state.http.clone();
    Ok(perform_cloud_sync(&app, &client, true).await)
}

#[tauri::command]
async fn check_live_now(
    app: AppHandle,
    state: State<'_, AppState>,
    target_ceiling_brl: Option<f64>,
    historical_low_brl: Option<f64>,
) -> Result<LiveCheckReport, String> {
    let (default_ceiling, default_low) = {
        let guard = state
            .last_bundle
            .lock()
            .map_err(|_| "Estado interno indisponível".to_string())?;
        match guard.as_ref() {
            Some(bundle) => extract_thresholds_from_bundle(bundle),
            None => (
                monitor::DEFAULT_TARGET_CEILING_BRL,
                monitor::DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL,
            ),
        }
    };

    let ceiling = target_ceiling_brl
        .filter(|v| *v > 0.0)
        .unwrap_or(default_ceiling);
    let low = historical_low_brl
        .filter(|v| *v > 0.0)
        .unwrap_or(default_low);
    let client = state.http.clone();

    let report = run_live_check(&client, ceiling, low).await;

    // Persist cache, refresh tray tooltip, and notify if Live Check hits Buy Zone
    if let Ok(mut guard) = state.last_live_report.lock() {
        *guard = Some(report.clone());
    }
    persist_last_live_report(&app, &report);
    update_tray_from_live_report(&app, &report);

    if let Some((dedup_key, title, body)) = build_live_buy_zone_notification(&report) {
        maybe_dispatch_buy_zone_notification(&app, &state, dedup_key, title, body);
    }

    Ok(report)
}

#[tauri::command]
fn get_last_live_check(state: State<'_, AppState>) -> Result<Option<LiveCheckReport>, String> {
    state
        .last_live_report
        .lock()
        .map(|r| r.clone())
        .map_err(|_| "Erro ao ler última checagem ao vivo".to_string())
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state
        .settings
        .lock()
        .map(|s| s.clone())
        .map_err(|_| "Erro ao ler configurações".to_string())
}

#[tauri::command]
fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let mut guard = state
        .settings
        .lock()
        .map_err(|_| "Erro ao atualizar configurações".to_string())?;
    let mut cleaned = settings.sanitized();
    // Preserve last_notified_key unless explicitly supplied
    if cleaned.last_notified_key.is_none() {
        cleaned.last_notified_key = guard.last_notified_key.clone();
    }
    let interval_changed = cleaned.sync_interval_minutes != guard.sync_interval_minutes;
    persist_settings_to_disk(&app, &cleaned)?;
    *guard = cleaned.clone();
    drop(guard);

    if interval_changed {
        if let Ok(mut ts_guard) = state.last_sync_instant.lock() {
            *ts_guard = Instant::now();
        }
    }
    Ok(cleaned)
}

#[tauri::command]
fn test_notification(app: AppHandle) -> Result<String, String> {
    app.notification()
        .builder()
        .title("Book6 Pro 16\" Monitor — Teste de Alerta")
        .body("As notificações nativas do Windows estão ativas para alertas da Zona de Compra (≤ +10%).")
        .show()
        .map_err(|e| format!("Não foi possível exibir a notificação do sistema: {}", e))?;
    Ok("Notificação enviada ao Windows.".to_string())
}

#[tauri::command]
async fn check_app_update(state: State<'_, AppState>) -> Result<UpdateCheckResult, String> {
    let client = state.http.clone();
    check_app_update_inner(&client).await
}

#[tauri::command]
async fn check_app_updates(state: State<'_, AppState>) -> Result<UpdateCheckResult, String> {
    let client = state.http.clone();
    check_app_update_inner(&client).await
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return Err("Apenas links HTTPS são permitidos.".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| format!("Não foi possível abrir o navegador: {}", e))
}

#[tauri::command]
fn get_app_info() -> Value {
    serde_json::json!({
        "version": APP_VERSION,
        "sku": TARGET_SKU,
        "repo_url": REPO_URL,
        "releases_url": RELEASES_PAGE_URL
    })
}

fn spawn_background_sync_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(60));
        ticker.tick().await; // skip immediate first tick (frontend triggers initial sync)

        loop {
            ticker.tick().await;
            let (interval_mins, elapsed, client) = match app.try_state::<AppState>() {
                Some(state) => {
                    let mins = state
                        .settings
                        .lock()
                        .map(|s| s.sync_interval_minutes)
                        .unwrap_or(60);
                    let elapsed = state
                        .last_sync_instant
                        .lock()
                        .map(|t| t.elapsed())
                        .unwrap_or(Duration::ZERO);
                    (mins, elapsed, state.http.clone())
                }
                None => continue,
            };

            if interval_mins == 0 {
                continue;
            }

            if elapsed >= Duration::from_secs(interval_mins * 60) {
                let bundle = perform_cloud_sync(&app, &client, true).await;
                let _ = app.emit("cloud-data-updated", bundle);
            }
        }
    });
}

fn spawn_startup_update_check(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(4)).await;
        let client = match app.try_state::<AppState>() {
            Some(state) => state.http.clone(),
            None => return,
        };
        if let Ok(result) = check_app_update_inner(&client).await {
            if result.update_available {
                let _ = app.emit("app-update-available", result);
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http = reqwest::Client::builder()
        .user_agent(CHROME_USER_AGENT)
        .timeout(Duration::from_secs(15))
        .build()
        .expect("failed to build HTTP client");

    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        show_and_focus_main_window(app);
    }));

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .manage(AppState {
            http,
            settings: Mutex::new(AppSettings::default()),
            last_bundle: Mutex::new(None),
            last_live_report: Mutex::new(None),
            last_sync_instant: Mutex::new(Instant::now()),
        })
        .setup(|app| {
            let handle = app.handle().clone();

            // Load persisted user settings & cached last live check
            let loaded = load_settings_from_disk(&handle);
            let cached_live = load_last_live_report(&handle);
            if let Some(state) = app.try_state::<AppState>() {
                if let Ok(mut guard) = state.settings.lock() {
                    *guard = loaded;
                }
                if let Ok(mut live_guard) = state.last_live_report.lock() {
                    *live_guard = cached_live;
                }
            }

            // Build native system tray menu
            let item_open = MenuItem::with_id(app, "open", "Abrir Monitor", true, None::<&str>)?;
            let item_sync =
                MenuItem::with_id(app, "sync", "Sincronizar Nuvem", true, None::<&str>)?;
            let item_live =
                MenuItem::with_id(app, "live", "Checar ao Vivo", true, None::<&str>)?;
            let item_quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&item_open, &item_sync, &item_live, &item_quit])?;

            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
                .menu(&menu)
                .tooltip("Book6 Pro 16\" Monitor")
                .show_menu_on_left_click(false)
                .on_menu_event(|app_handle, event| match event.id.as_ref() {
                    "open" => show_and_focus_main_window(app_handle),
                    "sync" => {
                        let h = app_handle.clone();
                        tauri::async_runtime::spawn(async move {
                            if let Some(state) = h.try_state::<AppState>() {
                                let client = state.http.clone();
                                let bundle = perform_cloud_sync(&h, &client, true).await;
                                let _ = h.emit("cloud-data-updated", bundle);
                            }
                        });
                    }
                    "live" => {
                        show_and_focus_main_window(app_handle);
                        let _ = app_handle.emit("tray-check-live", ());
                    }
                    "quit" => {
                        app_handle.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_and_focus_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            // Start silent background cloud sync timer & startup update check
            spawn_background_sync_loop(handle.clone());
            spawn_startup_update_check(handle);

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let minimize = window
                    .app_handle()
                    .try_state::<AppState>()
                    .and_then(|s| s.settings.lock().ok().map(|cfg| cfg.minimize_to_tray))
                    .unwrap_or(true);
                if minimize {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            fetch_cloud_data,
            sync_cloud_data,
            get_initial_data,
            check_live_now,
            get_last_live_check,
            get_settings,
            save_settings,
            test_notification,
            check_app_update,
            check_app_updates,
            open_external_url,
            get_app_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running Book6 Pro 16 Monitor");
}
