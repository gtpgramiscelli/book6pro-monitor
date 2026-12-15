import {
  checkAppUpdate,
  checkLiveNow,
  fetchCloudData,
  getAppInfo,
  getLastLiveCheck,
  getSettings,
  listenEvent,
  openExternalUrl,
  saveSettings,
  testNotification,
} from "./api.js";
import {
  renderOverviewChart,
  renderSinceLaunchChart,
  renderWeeklyDailyChart,
} from "./charts.js";
import {
  DEFAULT_CEILING,
  DEFAULT_HISTORICAL_LOW,
  DEFAULT_HISTORICAL_LOW_DIRECT,
  STORE_QUICK_LINKS,
  auditBadgeInfo,
  copyTextToClipboard,
  escapeHtml,
  extractCashbackFromText,
  extractCouponFromText,
  extractCouponInfo,
  formatBRL,
  formatDateOnly,
  formatDateTimeBRT,
  formatDynamicWindowRange,
  formatHourOnlyBRT,
  formatPct,
  formatRelativeAgePT,
  formatSignedBRL,
  formatSignedPct,
  formatTimeShortBRT,
  liveStatusBadgeInfo,
  provenanceBadgeInfo,
  shortenSourceName,
  summarizeHistoricalLowBadge,
} from "./format.js";

const CLIPBOARD_SVG = `
  <svg class="coupon-chip-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
    <rect x="5" y="5" width="8.5" height="9" rx="1.5" />
    <path d="M3.5 11H3a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 3 2h5.5A1.5 1.5 0 0 1 10 3.5V4" />
  </svg>
`;

const CHECK_SVG = `
  <svg class="coupon-chip-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <path d="M3.2 8.4l3.1 3.1 6.5-6.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
`;

const state = {
  activeView: "overview",
  bundle: null,
  settings: {
    minimize_to_tray: true,
    notify_buy_zone: true,
    sync_interval_minutes: 60,
    theme: "system",
    last_notified_key: null,
  },
  appInfo: {
    version: "2.0.0",
    sku: "NP960XJG-LG1BR",
    repo_url: "https://github.com/gtpgramiscelli/book6pro-monitor",
    releases_url: "https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest",
  },
  syncing: false,
  overviewSeries: "all",
  launchSearch: "",
  launchProvenanceFilter: "all",
  liveChecking: false,
  liveReport: null,
  liveTableMode: "effective", // "effective" | "installment" | "raw"
  updateChecking: false,
  updateResult: null,
  dismissedBannerKey: null,
};

const mediaDark = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme(choice) {
  const effective =
    choice === "dark" ? "dark" : choice === "light" ? "light" : mediaDark.matches ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", effective);
  document.querySelectorAll(".theme-btn").forEach((btn) => {
    const active = btn.getAttribute("data-theme-choice") === choice;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function showToast(message, kind = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3600);
}

async function safeOpenUrl(url) {
  try {
    await openExternalUrl(url);
  } catch (err) {
    showToast(`Erro ao abrir link: ${err?.message || err}`, "error");
  }
}

async function handleCopyCoupon(code, btnEl) {
  const cleanCode = String(code || "").trim();
  if (!cleanCode) return;
  const ok = await copyTextToClipboard(cleanCode);
  if (!ok) {
    showToast(`Não foi possível copiar o cupom ${cleanCode}.`, "error");
    return;
  }
  showToast(`Cupom ${cleanCode} copiado!`, "success");
  if (btnEl && btnEl.isConnected) {
    if (btnEl._copyTimer) clearTimeout(btnEl._copyTimer);
    if (!btnEl.dataset.origHtml) {
      btnEl.dataset.origHtml = btnEl.innerHTML;
    }
    btnEl.classList.add("copied");
    btnEl.innerHTML = `${CHECK_SVG}<span>Copiado!</span>`;
    btnEl._copyTimer = setTimeout(() => {
      if (btnEl.isConnected) {
        btnEl.classList.remove("copied");
        if (btnEl.dataset.origHtml) {
          btnEl.innerHTML = btnEl.dataset.origHtml;
        }
      }
    }, 1800);
  }
}

function renderCouponChipHtml(rawCoupon) {
  const info = extractCouponInfo(rawCoupon);
  if (!info) return "";
  if (!info.copyable) {
    return `<span class="promo-pill" title="${escapeHtml(rawCoupon)}">${escapeHtml(info.code)}${info.note ? ` · ${escapeHtml(info.note)}` : ""}</span>`;
  }
  return `
    <span class="inline-tags">
      <button type="button" class="coupon-chip btn-copy-coupon" data-coupon="${escapeHtml(info.code)}" title="Clique para copiar o cupom ${escapeHtml(info.code)}">
        <span>${escapeHtml(info.code)}</span>
        ${CLIPBOARD_SVG}
      </button>
      ${info.note ? `<span class="cell-sub" style="margin-top:0">(${escapeHtml(info.note)})</span>` : ""}
    </span>
  `;
}

function renderCashbackPillHtml(cashbackPct, cashbackBrl) {
  const pct = Number(cashbackPct);
  if (!Number.isFinite(pct) || pct <= 0) return "";
  const brl = Number(cashbackBrl);
  const brlPart = Number.isFinite(brl) && brl > 0 ? ` (-${formatBRL(brl)})` : "";
  const cls = pct >= 10 ? "cashback-pill cashback-pill-high" : "cashback-pill";
  return `<span class="${cls}">${escapeHtml(formatPct(pct))}${escapeHtml(brlPart)}</span>`;
}

function renderBuyZoneGaugeHtml({ currentPrice, ceiling, histLow }) {
  if (currentPrice == null || !Number.isFinite(Number(currentPrice))) {
    return `<div class="kpi-sub-muted">Teto ${escapeHtml(formatBRL(ceiling))} · Piso ${escapeHtml(formatBRL(histLow))}</div>`;
  }
  const cur = Number(currentPrice);
  const ceil = Number(ceiling) || DEFAULT_CEILING;
  const low = Number(histLow) || DEFAULT_HISTORICAL_LOW;

  const minVal = Math.min(low, cur) * 0.985;
  const maxVal = Math.max(ceil * 1.24, cur * 1.03);
  const span = Math.max(maxVal - minVal, 500);
  const ceilPct = Math.max(14, Math.min(78, ((ceil - minVal) / span) * 100));
  const curPct = Math.max(3, Math.min(97, ((cur - minVal) / span) * 100));
  const inZone = cur <= ceil + 0.01;

  return `
    <div class="zone-gauge" title="Piso histórico ${escapeHtml(formatBRL(low))} · Teto +10% ${escapeHtml(formatBRL(ceil))} · Atual ${escapeHtml(formatBRL(cur))}">
      <div class="zone-gauge-track">
        <div class="zone-gauge-buyband" style="width:${ceilPct.toFixed(1)}%"></div>
        <div class="zone-gauge-marker ${inZone ? "marker-buy" : "marker-above"}" style="left:${curPct.toFixed(1)}%"></div>
      </div>
      <div class="zone-gauge-labels">
        <span>Piso ${escapeHtml(formatBRL(low))}</span>
        <span>Teto ${escapeHtml(formatBRL(ceil))}</span>
      </div>
    </div>
  `;
}

function renderStoreUtilityStripHtml() {
  return `
    <section class="card card-compact">
      <div class="store-utility">
        <span class="store-utility-label">Acesso rápido (7 lojas &amp; agregadores)</span>
        <div class="store-bar">
          ${STORE_QUICK_LINKS.map(
            (s) => `
            <button type="button" class="store-chip btn-open-url" data-url="${escapeHtml(s.url)}" title="Abrir ${escapeHtml(s.name)}">
              <span>${escapeHtml(s.short)}</span>
              <span aria-hidden="true">↗</span>
            </button>
          `
          ).join("")}
        </div>
      </div>
    </section>
  `;
}

function getMetadata() {
  const ls = state.bundle?.latest_status || {};
  const phMeta = state.bundle?.price_history?.metadata || {};
  const ws = state.bundle?.weekly_summary || {};
  const histLow =
    Number(ls.historical_low_effective_brl) ||
    Number(phMeta.historical_low_effective_brl) ||
    Number(ws.historical_low_effective_brl) ||
    DEFAULT_HISTORICAL_LOW;
  const histDirect =
    Number(ls.historical_low_direct_brl) ||
    Number(phMeta.historical_low_direct_brl) ||
    Number(ws.historical_low_direct_brl) ||
    DEFAULT_HISTORICAL_LOW_DIRECT;
  const ceiling =
    Number(ls.target_ceiling_brl) ||
    Number(phMeta.target_ceiling_brl) ||
    Number(ws.target_ceiling_brl) ||
    DEFAULT_CEILING;
  return {
    historical_low_effective_brl: histLow,
    historical_low_effective_note:
      ls.historical_low_effective_note || phMeta.historical_low_effective_note || "",
    historical_low_direct_brl: histDirect,
    historical_low_direct_note:
      ls.historical_low_direct_note || phMeta.historical_low_direct_note || "",
    target_ceiling_brl: ceiling,
    margin_pct: Number(ls.margin_pct ?? phMeta.margin_pct ?? 0.1),
  };
}

function getViewMeta(viewName) {
  const ws = state.bundle?.weekly_summary;
  switch (viewName) {
    case "weekly": {
      const range = formatDynamicWindowRange(ws?.last_7_days, ws?.window);
      return {
        title: "Semana (7 Dias)",
        subtitle: `Janela móvel (${range}) · parcelamento sem juros e auditoria diária`,
      };
    }
    case "launch":
      return {
        title: "Desde o Lançamento",
        subtitle: "Evolução semanal completa desde 26/08/2026 com proveniência transparente por semana",
      };
    case "live":
      return {
        title: "Checagem Ao Vivo",
        subtitle: "5 fontes em paralelo pelo seu IP residencial · QNC, Bench, Samsung VTEX, Inter Shop e Boletando",
      };
    case "settings":
      return {
        title: "Configurações",
        subtitle: "Bandeja do sistema Windows, notificações nativas, sincronização silenciosa e atualizações",
      };
    case "overview":
    default:
      return {
        title: "Visão Geral",
        subtitle: 'Samsung Galaxy Book6 Pro 16" · Core Ultra X7 358H · 32 GB · 1 TB · SKU NP960XJG-LG1BR',
      };
  }
}

function getCloudBestForZone(ls, lastEntry, ceiling) {
  const bestEff = ls?.best_effective_brl ?? lastEntry?.best_effective_brl ?? null;
  const bestInst = ls?.best_installment_brl ?? lastEntry?.best_installment_brl ?? null;
  const candidates = [bestEff, bestInst].filter((v) => v != null && Number.isFinite(Number(v)));
  const minVal = candidates.length ? Math.min(...candidates.map(Number)) : null;
  const inZone = ls?.in_buy_zone ?? (minVal != null && minVal <= ceiling + 0.01);
  const gapBrl = ls?.gap_to_ceiling_brl ?? (minVal != null ? minVal - ceiling : null);
  const gapPct =
    ls?.gap_to_ceiling_pct ?? (minVal != null ? ((minVal - ceiling) / ceiling) * 100 : null);
  const triggeredByInstallment =
    inZone && bestInst != null && (bestEff == null || Number(bestInst) < Number(bestEff));
  return { bestEff, bestInst, minVal, inZone, gapBrl, gapPct, triggeredByInstallment };
}

function updateChrome() {
  const meta = getViewMeta(state.activeView);
  const titleEl = document.getElementById("view-title");
  const subtitleEl = document.getElementById("view-subtitle");
  if (titleEl) titleEl.textContent = meta.title;
  if (subtitleEl) subtitleEl.textContent = meta.subtitle;

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-view") === state.activeView);
  });

  // Update indicator dot on Settings nav item
  const updateDot = document.getElementById("nav-update-dot");
  if (updateDot) {
    updateDot.hidden = !state.updateResult?.update_available;
    if (state.updateResult?.latest_version) {
      updateDot.title = `Nova versão v${state.updateResult.latest_version} disponível`;
    }
  }

  // Hydrated Live Check indicator pill in sidebar
  const liveNavPill = document.getElementById("nav-live-pill");
  if (liveNavPill) {
    if (state.liveReport) {
      liveNavPill.hidden = false;
      liveNavPill.textContent = state.liveReport.in_buy_zone
        ? "Zona"
        : `${state.liveReport.sources_ok}/${state.liveReport.sources_total}`;
    } else {
      liveNavPill.hidden = true;
    }
  }

  // Sidebar compact cloud status
  const auditEl = document.getElementById("sidebar-audit-badge");
  const modeEl = document.getElementById("sidebar-source-mode");
  const syncEl = document.getElementById("sidebar-last-sync");
  const syncBtn = document.getElementById("btn-sidebar-sync");
  const buyPill = document.getElementById("topbar-buyzone-pill");
  const topbarLiveBtn = document.getElementById("btn-topbar-live");
  const bannerArea = document.getElementById("banner-area");

  if (syncBtn) {
    syncBtn.disabled = state.syncing;
    syncBtn.innerHTML = state.syncing
      ? '<span class="spinner"></span> Sincronizando...'
      : "Sincronizar Nuvem";
  }

  // Hide redundant topbar Live CTA when already on Live Check view; disable while running
  if (topbarLiveBtn) {
    topbarLiveBtn.hidden = state.activeView === "live";
    topbarLiveBtn.disabled = state.liveChecking;
    topbarLiveBtn.innerHTML = state.liveChecking
      ? '<span class="spinner"></span><span>Consultando...</span>'
      : `<svg class="btn-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
           <circle cx="8" cy="8" r="1.8" fill="currentColor" stroke="none" />
           <path d="M5 5a4.2 4.2 0 0 0 0 6M11 5a4.2 4.2 0 0 1 0 6" stroke-linecap="round" />
           <path d="M3 3a7 7 0 0 0 0 10M13 3a7 7 0 0 1 0 10" stroke-linecap="round" />
         </svg><span>Checar ao vivo</span>`;
  }

  const ls = state.bundle?.latest_status;
  const phEntries = state.bundle?.price_history?.entries || [];
  const lastEntry = phEntries.length ? phEntries[phEntries.length - 1] : null;
  const auditStatus = ls?.latest_audit_status || lastEntry?.audit?.status || null;
  const badge = state.syncing
    ? { short: "SYNC", cls: "badge-info" }
    : auditBadgeInfo(auditStatus);

  if (auditEl) {
    auditEl.className = `badge ${badge.cls}`;
    auditEl.textContent = badge.short || badge.label;
    auditEl.title = `Auditoria: ${badge.label || badge.short}`;
  }

  const mode = state.bundle?.source_mode;
  if (modeEl) {
    modeEl.className =
      mode === "partial" || mode === "cache"
        ? "source-mode-pill mode-warn"
        : "source-mode-pill";
    modeEl.textContent =
      mode === "cloud"
        ? "Nuvem"
        : mode === "partial"
          ? "Parcial"
          : mode === "cache"
            ? "Cache"
            : "Offline";
  }

  if (syncEl) {
    syncEl.textContent = state.bundle?.synced_at_iso
      ? formatTimeShortBRT(state.bundle.synced_at_iso)
      : "—";
  }

  // Topbar status pill with explicit provenance + age disambiguation
  const thresholds = getMetadata();
  const cloudStats = getCloudBestForZone(ls, lastEntry, thresholds.target_ceiling_brl);

  if (buyPill) {
    if (state.activeView === "live" && state.liveReport) {
      const r = state.liveReport;
      const age = formatRelativeAgePT(r.checked_at_iso) || "agora";
      const liveBest = r.best_effective_brl ?? r.best_cash_brl;
      if (liveBest == null && r.best_installment_brl == null) {
        buyPill.className = "status-pill status-pill-neutral";
        buyPill.innerHTML = `<span class="status-dot dot-neutral"></span><span>Ao vivo ${escapeHtml(age)} · Sem ofertas</span>`;
      } else if (r.in_buy_zone) {
        buyPill.className = "status-pill status-pill-buy";
        buyPill.innerHTML = `<span class="status-dot dot-ok"></span><span>Ao vivo ${escapeHtml(age)} · Zona de Compra</span>`;
      } else {
        buyPill.className = "status-pill status-pill-warn";
        buyPill.innerHTML = `<span class="status-dot dot-warn"></span><span>Ao vivo ${escapeHtml(age)} · ${escapeHtml(formatSignedPct(r.gap_to_ceiling_pct))}</span>`;
      }
      buyPill.title = `Checagem ao vivo em ${formatDateTimeBRT(r.checked_at_iso)} · Teto ${formatBRL(r.target_ceiling_brl)}`;
    } else if (cloudStats.minVal == null) {
      buyPill.className = "status-pill status-pill-neutral";
      buyPill.innerHTML = `<span class="status-dot dot-neutral"></span><span>Aguardando nuvem</span>`;
      buyPill.title = "Sincronizando dados da nuvem";
    } else {
      const cloudTs = ls?.offers_timestamp || ls?.latest_timestamp || lastEntry?.timestamp;
      const ageLabel = formatHourOnlyBRT(cloudTs) || formatRelativeAgePT(cloudTs) || "";
      const ageSuffix = ageLabel ? ` ${ageLabel}` : "";
      if (cloudStats.inZone) {
        buyPill.className = "status-pill status-pill-buy";
        buyPill.innerHTML = `<span class="status-dot dot-ok"></span><span>Nuvem${escapeHtml(ageSuffix)} · Zona de Compra</span>`;
      } else {
        buyPill.className = "status-pill status-pill-warn";
        buyPill.innerHTML = `<span class="status-dot dot-warn"></span><span>Nuvem${escapeHtml(ageSuffix)} · ${escapeHtml(formatSignedPct(cloudStats.gapPct))}</span>`;
      }
      buyPill.title = `Coleta nuvem: ${formatDateTimeBRT(cloudTs)} · Melhor efetivo ${formatBRL(cloudStats.bestEff)} · Teto ${formatBRL(thresholds.target_ceiling_brl)}`;
    }
  }

  // Subtle, dismissible context banners
  renderContextBanner(bannerArea, ls, lastEntry, thresholds, cloudStats);
}

function renderContextBanner(bannerArea, ls, lastEntry, thresholds, cloudStats) {
  if (!bannerArea) return;
  if (!state.bundle) {
    bannerArea.innerHTML = "";
    return;
  }

  const mode = state.bundle.source_mode;
  const warnings = Array.isArray(state.bundle.warnings) ? state.bundle.warnings.filter(Boolean) : [];
  const warningText = warnings.length ? warnings.slice(0, 2).join(" · ") : "";

  let bannerKey = null;
  let bannerHtml = "";

  if (mode === "partial") {
    bannerKey = `partial:${state.bundle.synced_at_iso}`;
    bannerHtml = `
      <div class="banner banner-warn">
        <div class="banner-body">
          <strong>Sincronização parcial:</strong> parte dos arquivos foi servida do cache local.
          ${warningText ? `<div class="banner-warnings">${escapeHtml(warningText)}</div>` : ""}
        </div>
        <div class="banner-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="btn-banner-retry">Tentar novamente</button>
          <button type="button" class="banner-dismiss" id="btn-banner-dismiss" aria-label="Dispensar aviso" title="Dispensar">×</button>
        </div>
      </div>
    `;
  } else if (mode === "cache") {
    bannerKey = `cache:${state.bundle.synced_at_iso}`;
    bannerHtml = `
      <div class="banner banner-warn">
        <div class="banner-body">
          <strong>Modo cache offline:</strong> exibindo os últimos dados salvos localmente.
          ${warningText ? `<div class="banner-warnings">${escapeHtml(warningText)}</div>` : ""}
        </div>
        <div class="banner-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="btn-banner-retry">Tentar novamente</button>
          <button type="button" class="banner-dismiss" id="btn-banner-dismiss" aria-label="Dispensar aviso" title="Dispensar">×</button>
        </div>
      </div>
    `;
  } else if (mode === "empty") {
    bannerKey = `empty:${state.bundle.synced_at_iso}`;
    bannerHtml = `
      <div class="banner banner-warn">
        <div class="banner-body">
          <strong>Sem dados na nuvem ou cache local:</strong> você pode consultar as 5 lojas diretamente com a <strong>Checagem Ao Vivo</strong>.
        </div>
        <div class="banner-actions">
          <button type="button" class="btn btn-primary btn-xs" id="btn-banner-live">Ir para Ao Vivo</button>
          <button type="button" class="banner-dismiss" id="btn-banner-dismiss" aria-label="Dispensar aviso" title="Dispensar">×</button>
        </div>
      </div>
    `;
  } else if (ls?.is_stale_snapshot) {
    bannerKey = `stale:${ls.latest_timestamp || ls.offers_timestamp}`;
    bannerHtml = `
      <div class="banner banner-warn">
        <div class="banner-body">
          <strong>Última coleta agendada falhou:</strong> exibindo preços válidos da coleta anterior (${escapeHtml(formatDateTimeBRT(ls.offers_timestamp || ls.latest_timestamp))}).
        </div>
        <div class="banner-actions">
          <button type="button" class="btn btn-secondary btn-xs" id="btn-banner-live">Verificar ao vivo</button>
          <button type="button" class="banner-dismiss" id="btn-banner-dismiss" aria-label="Dispensar aviso" title="Dispensar">×</button>
        </div>
      </div>
    `;
  } else if (cloudStats.inZone && cloudStats.minVal != null) {
    bannerKey = `buyzone:${ls?.latest_timestamp || lastEntry?.timestamp}:${cloudStats.minVal}`;
    const triggerStore = cloudStats.triggeredByInstallment
      ? ls?.best_installment_store || lastEntry?.best_installment_offer?.store || "loja verificada"
      : ls?.best_store || lastEntry?.best_offer?.store || "loja verificada";
    const triggerMode = cloudStats.triggeredByInstallment ? " (parcelado s/ juros)" : "";
    bannerHtml = `
      <div class="banner banner-success">
        <div class="banner-body">
          <strong>Zona de Compra ativa${triggerMode}:</strong> ${escapeHtml(formatBRL(cloudStats.minVal))} em <strong>${escapeHtml(triggerStore)}</strong> (teto +10%: ${escapeHtml(formatBRL(thresholds.target_ceiling_brl))}).
        </div>
        <div class="banner-actions">
          <button type="button" class="btn btn-emerald btn-xs" id="btn-banner-live-confirm">Confirmar ao vivo</button>
          <button type="button" class="banner-dismiss" id="btn-banner-dismiss" aria-label="Dispensar aviso" title="Dispensar">×</button>
        </div>
      </div>
    `;
  }

  if (!bannerKey || state.dismissedBannerKey === bannerKey) {
    bannerArea.innerHTML = "";
    return;
  }

  bannerArea.innerHTML = bannerHtml;
  document.getElementById("btn-banner-retry")?.addEventListener("click", () => syncCloud(true));
  document.getElementById("btn-banner-live")?.addEventListener("click", () => setView("live"));
  document.getElementById("btn-banner-live-confirm")?.addEventListener("click", () => {
    setView("live");
    runLiveCheckAction();
  });
  document.getElementById("btn-banner-dismiss")?.addEventListener("click", () => {
    state.dismissedBannerKey = bannerKey;
    bannerArea.innerHTML = "";
  });
}

function renderOverviewView(root) {
  const ls = state.bundle?.latest_status;
  const ph = state.bundle?.price_history;
  const entries = ph?.entries || [];
  const lastEntry = entries.length ? entries[entries.length - 1] : null;
  const thresholds = getMetadata();
  const stats = getCloudBestForZone(ls, lastEntry, thresholds.target_ceiling_brl);

  const bestStore = ls?.best_store ?? lastEntry?.best_offer?.store ?? "—";
  const bestInstStore =
    ls?.best_installment_store ?? lastEntry?.best_installment_offer?.store ?? "—";
  const bestInstDetail =
    ls?.best_installment_detail ??
    (lastEntry?.best_installment_offer?.installments_max
      ? `${lastEntry.best_installment_offer.installments_max}x sem juros`
      : lastEntry?.best_installment_offer?.payment_method || "Cartão s/ juros");

  const offers = ls?.offers?.length ? ls.offers : lastEntry?.offers || [];
  const auditLogs = ls?.recent_audit_log || [];
  const latestOfferMatch =
    offers.find((o) => Number(o.price_effective_brl ?? o.price_direct_brl) === Number(stats.bestEff)) ||
    lastEntry?.best_offer ||
    offers[0] ||
    null;

  // Dynamic metadata note for Historical Low KPI (NEVER hardcoded "Base 11/11")
  const histBadge = summarizeHistoricalLowBadge(thresholds.historical_low_effective_note);
  const histSubNote =
    thresholds.historical_low_effective_note || "Piso efetivo auditado";

  // Audit counts disambiguation: Lojas válidas vs Fontes consultadas
  const latestAudit = auditLogs.length ? auditLogs[0] : null;
  const latestAuditStatus = ls?.latest_audit_status || latestAudit?.audit_status || lastEntry?.audit?.status;
  const auditBadge = auditBadgeInfo(latestAuditStatus);
  const storesValidCount =
    ls?.stores_valid_count ??
    (Array.isArray(ls?.stores_valid) ? ls.stores_valid.length : null) ??
    new Set(offers.map((o) => String(o.store || "").trim()).filter(Boolean)).size;
  const sourcesValidCount = Array.isArray(ls?.sources_valid)
    ? ls.sources_valid.length
    : ls?.sources_valid_count ?? (Array.isArray(latestAudit?.sources_valid) ? latestAudit.sources_valid.length : null);
  const sourcesCheckedCount = Array.isArray(ls?.sources_checked)
    ? ls.sources_checked.length
    : ls?.sources_checked_count ?? (Array.isArray(latestAudit?.sources_checked) ? latestAudit.sources_checked.length : null);
  const aggHours = ls?.aggregator_last_updated_hours;

  // Determine winning prices among current cloud offers for row badges
  const minOfferEff = offers.reduce((acc, o) => {
    const v = Number(o.price_effective_brl ?? o.price_direct_brl);
    return Number.isFinite(v) && v > 0 ? Math.min(acc, v) : acc;
  }, Infinity);
  const minOfferInst = offers.reduce((acc, o) => {
    const v = Number(o.price_installment_brl);
    return Number.isFinite(v) && v > 0 ? Math.min(acc, v) : acc;
  }, Infinity);

  const offersTs = ls?.offers_timestamp || ls?.latest_timestamp || lastEntry?.timestamp;

  const ovZoneBadgeText =
    stats.minVal == null
      ? "SEM DADOS"
      : stats.inZone
        ? stats.gapPct != null
          ? `ZONA ${formatSignedPct(stats.gapPct)}`
          : "NA ZONA"
        : stats.gapPct != null
          ? formatSignedPct(stats.gapPct)
          : "ACIMA";
  const ovZoneBadgeCls =
    stats.minVal == null ? "badge-neutral" : stats.inZone ? "badge-ok" : "badge-warn";

  root.innerHTML = `
    <section class="kpi-grid">
      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Melhor Efetivo</span>
          <span class="badge ${stats.inZone ? "badge-ok" : "badge-neutral"}">${stats.inZone ? "Na Zona" : "Atual"}</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(stats.bestEff))}</div>
        </div>
        <div class="kpi-sub-row">
          <span title="${escapeHtml(bestStore)}">${escapeHtml(bestStore)}</span>
          ${latestOfferMatch?.coupon ? renderCouponChipHtml(latestOfferMatch.coupon) : ""}
          ${renderCashbackPillHtml(latestOfferMatch?.cashback_pct, latestOfferMatch?.cashback_brl)}
        </div>
      </article>

      <article class="kpi-card kpi-pref">
        <div class="kpi-head">
          <span class="kpi-label">Parcelado s/ Juros</span>
          <span class="badge badge-pref">Preferido</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(stats.bestInst))}</div>
        </div>
        <div class="kpi-sub" title="${escapeHtml(`${bestInstStore} · ${bestInstDetail}`)}">${escapeHtml(bestInstStore)}</div>
        <div class="kpi-sub-muted">${escapeHtml(bestInstDetail)}</div>
      </article>

      <article class="kpi-card ${stats.inZone ? "kpi-buyzone" : ""}">
        <div class="kpi-head">
          <span class="kpi-label">Distância ao Teto</span>
          <span class="badge ${ovZoneBadgeCls}">${escapeHtml(ovZoneBadgeText)}</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value ${stats.inZone ? "kpi-value-emerald" : ""}">${escapeHtml(formatSignedBRL(stats.gapBrl))}</div>
        </div>
        ${renderBuyZoneGaugeHtml({
          currentPrice: stats.minVal,
          ceiling: thresholds.target_ceiling_brl,
          histLow: thresholds.historical_low_effective_brl,
        })}
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Menor Histórico</span>
          <span class="badge badge-info" title="${escapeHtml(histSubNote)}">${escapeHtml(histBadge)}</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(thresholds.historical_low_effective_brl))}</div>
        </div>
        <div class="kpi-sub" title="${escapeHtml(histSubNote)}">${escapeHtml(histSubNote)}</div>
        <div class="kpi-sub-muted" title="${escapeHtml(thresholds.historical_low_direct_note || "")}">Direto s/ cashback: ${escapeHtml(formatBRL(thresholds.historical_low_direct_brl))}</div>
      </article>
    </section>

    <section class="card">
      <div class="card-header card-header-tight">
        <div>
          <h2 class="card-title">Histórico de Preços Auditados</h2>
          <p class="card-subtitle">Passe o cursor ou use ← → para inspecionar loja, parcelamento e cupom</p>
        </div>
        <div class="segmented" role="tablist" aria-label="Filtrar séries do gráfico">
          <button class="seg-btn ${state.overviewSeries === "all" ? "active" : ""}" data-series="all" type="button">Todas</button>
          <button class="seg-btn ${state.overviewSeries === "effective" ? "active" : ""}" data-series="effective" type="button">Efetivo</button>
          <button class="seg-btn ${state.overviewSeries === "installment" ? "active" : ""}" data-series="installment" type="button">Parcelado</button>
          <button class="seg-btn ${state.overviewSeries === "direct" ? "active" : ""}" data-series="direct" type="button">Direto</button>
        </div>
      </div>
      <div id="overview-chart-host"></div>
    </section>

    <section class="card">
      <div class="card-header card-header-tight">
        <div>
          <h2 class="card-title">Ofertas Atuais por Loja</h2>
          <p class="card-subtitle">Coleta auditada em ${escapeHtml(formatDateTimeBRT(offersTs))}</p>
        </div>
        <div class="card-header-right">
          <span class="badge badge-neutral">${storesValidCount} loja(s) válida(s)</span>
          <span class="badge badge-neutral">${ls?.valid_offer_count ?? offers.length} oferta(s)</span>
        </div>
      </div>
      ${
        offers.length === 0
          ? `<div class="empty-state">Nenhuma oferta na última coleta sincronizada.</div>`
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Loja / Fonte</th>
                <th class="col-num">Efetivo c/ Cashback</th>
                <th class="col-num">Parcelado s/ Juros</th>
                <th>Cashback</th>
                <th>Cupom / Condição</th>
                <th class="col-num">Ação</th>
              </tr>
            </thead>
            <tbody>
              ${offers
                .map((o) => {
                  const eff = Number(o.price_effective_brl ?? o.price_direct_brl);
                  const inst = o.price_installment_brl != null ? Number(o.price_installment_brl) : null;
                  const rowInZone =
                    (Number.isFinite(eff) && eff <= thresholds.target_ceiling_brl + 0.01) ||
                    (inst != null && Number.isFinite(inst) && inst <= thresholds.target_ceiling_brl + 0.01);
                  const isBestEff = Number.isFinite(eff) && Math.abs(eff - minOfferEff) < 0.02;
                  const isBestInst = inst != null && Number.isFinite(inst) && Math.abs(inst - minOfferInst) < 0.02;
                  const cbPill = renderCashbackPillHtml(o.cashback_pct, o.cashback_brl);
                  const couponHtml = renderCouponChipHtml(o.coupon);
                  return `
                  <tr class="${rowInZone ? "row-buyzone" : ""}">
                    <td>
                      <div class="cell-main">${escapeHtml(o.store || "—")}</div>
                      <div class="store-badges-row">
                        <span class="corrob-pill">${escapeHtml(o.source || "Fonte auditada")}</span>
                        ${isBestEff ? '<span class="badge badge-ok">Menor Efetivo</span>' : ""}
                        ${isBestInst ? '<span class="badge badge-pref">Melhor Parcelado</span>' : ""}
                        ${rowInZone ? '<span class="badge badge-ok">Zona</span>' : ""}
                      </div>
                    </td>
                    <td class="col-num">
                      <strong>${escapeHtml(formatBRL(o.price_effective_brl ?? o.price_direct_brl))}</strong>
                      ${
                        o.price_direct_brl != null && Number(o.price_direct_brl) > eff + 0.5
                          ? `<div class="price-strike">${escapeHtml(formatBRL(o.price_direct_brl))}</div>`
                          : ""
                      }
                    </td>
                    <td class="col-num">
                      <strong>${escapeHtml(formatBRL(o.price_installment_brl))}</strong>
                      ${o.installments_max ? `<div class="cell-sub">${escapeHtml(o.installments_max)}x s/ juros</div>` : ""}
                    </td>
                    <td>${cbPill || '<span class="cell-sub" style="margin-top:0">—</span>'}</td>
                    <td>
                      ${couponHtml ? `<div>${couponHtml}</div>` : ""}
                      <div class="cell-sub" style="${couponHtml ? "" : "margin-top:0;color:var(--text-secondary)"}">${escapeHtml(o.payment_method || "—")}</div>
                    </td>
                    <td class="col-num">
                      ${
                        o.url
                          ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(o.url)}">Abrir loja ↗</button>`
                          : "—"
                      }
                    </td>
                  </tr>
                `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `
      }
    </section>

    ${renderStoreUtilityStripHtml()}

    <details class="card audit-details">
      <summary class="audit-summary">
        <div class="audit-summary-left">
          <svg class="audit-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M6 3.5L10.5 8 6 12.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <div>
            <div class="card-title">Trilha de Auditoria Recente</div>
            <div class="card-subtitle">Validação de SKU NP960XJG-LG1BR, faixa R$ 5.500–R$ 18.000 e cobertura de lojas/fontes</div>
          </div>
        </div>
        <div class="audit-summary-meta">
          <span class="badge ${auditBadge.cls}">${escapeHtml(auditBadge.label)}</span>
          <span class="badge badge-neutral">${storesValidCount} lojas válidas</span>
          ${
            sourcesValidCount != null && sourcesCheckedCount != null
              ? `<span class="badge badge-neutral">${escapeHtml(sourcesValidCount)}/${escapeHtml(sourcesCheckedCount)} fontes consultadas</span>`
              : ""
          }
          ${
            aggHours != null && Number.isFinite(Number(aggHours))
              ? `<span class="badge badge-neutral">Agregador ~${escapeHtml(Number(aggHours).toFixed(1).replace(".", ","))}h</span>`
              : ""
          }
        </div>
      </summary>
      <div class="audit-body">
        ${
          auditLogs.length === 0
            ? `<div class="empty-state">Sem registros de auditoria sincronizados ainda.</div>`
            : `
          <div class="table-wrap" style="margin-top:8px">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Data / Hora</th>
                  <th>Status</th>
                  <th class="col-num">Lojas Válidas</th>
                  <th class="col-num">Fontes Consultadas</th>
                  <th class="col-num">Melhor Efetivo</th>
                  <th class="col-num">Melhor Parcelado</th>
                  <th>Decisão / Notas</th>
                </tr>
              </thead>
              <tbody>
                ${auditLogs
                  .slice(0, 12)
                  .map((log) => {
                    const ab = auditBadgeInfo(log.audit_status || log.status);
                    const storesCnt =
                      log.stores_valid_count ??
                      (Array.isArray(log.stores_valid) ? log.stores_valid.length : null) ??
                      log.valid_offer_count ??
                      "—";
                    const srcValid = Array.isArray(log.sources_valid)
                      ? log.sources_valid.length
                      : log.sources_valid_count ?? "—";
                    const srcChecked = Array.isArray(log.sources_checked)
                      ? log.sources_checked.length
                      : log.sources_checked_count ?? "—";
                    return `
                    <tr>
                      <td class="num">${escapeHtml(formatDateTimeBRT(log.timestamp))}</td>
                      <td><span class="badge ${ab.cls}">${escapeHtml(ab.label)}</span></td>
                      <td class="col-num">${escapeHtml(storesCnt)}</td>
                      <td class="col-num">${escapeHtml(srcValid)} / ${escapeHtml(srcChecked)}</td>
                      <td class="col-num">${escapeHtml(formatBRL(log.best_effective_brl))}</td>
                      <td class="col-num">${escapeHtml(formatBRL(log.best_installment_brl))}</td>
                      <td>
                        <div class="cell-main" style="font-weight:500">${escapeHtml(log.decision || "—")}</div>
                        <div class="cell-sub">${escapeHtml(log.notes || "")}</div>
                      </td>
                    </tr>
                  `;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        `
        }
      </div>
    </details>
  `;

  const chartHost = document.getElementById("overview-chart-host");
  if (chartHost) {
    renderOverviewChart(
      chartHost,
      entries,
      thresholds,
      state.overviewSeries,
      null,
      safeOpenUrl,
      handleCopyCoupon
    );
  }

  root.querySelectorAll("[data-series]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextSeries = btn.getAttribute("data-series");
      if (nextSeries === state.overviewSeries) return;
      state.overviewSeries = nextSeries;
      root.querySelectorAll("[data-series]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-series") === nextSeries);
      });
      if (chartHost) {
        renderOverviewChart(
          chartHost,
          entries,
          thresholds,
          state.overviewSeries,
          null,
          safeOpenUrl,
          handleCopyCoupon
        );
      }
    });
  });

  bindInteractiveButtons(root);
}

function renderTextWithCouponsAndCashback(text) {
  if (!text) return '<span class="cell-sub" style="margin-top:0">—</span>';
  const coupon = extractCouponFromText(text);
  const cb = extractCashbackFromText(text);
  const chips = [];
  if (coupon) chips.push(renderCouponChipHtml(coupon.code));
  if (cb) chips.push(renderCashbackPillHtml(cb.pct, cb.brl));
  if (chips.length) {
    return `<div class="inline-tags">${chips.join("")}</div><div class="cell-sub">${escapeHtml(text)}</div>`;
  }
  return `<div class="cell-sub" style="margin-top:0;color:var(--text-secondary)">${escapeHtml(text)}</div>`;
}

function renderWeeklyView(root) {
  const ws = state.bundle?.weekly_summary;
  const thresholds = getMetadata();

  if (!ws) {
    root.innerHTML = `<div class="card"><div class="empty-state">Resumo semanal (<code>weekly_summary.json</code>) ainda não sincronizado.</div></div>`;
    return;
  }

  const ex = ws.executive_summary || {};
  const days = ws.last_7_days || [];
  const winLabel = ws.window?.label || formatDynamicWindowRange(days, ws.window);
  const dynamicRange = formatDynamicWindowRange(days, ws.window);

  const okCnt = Number(ex.audit_ok_count ?? 0);
  const degCnt = Number(ex.audit_degraded_count ?? 0);
  const failCnt = Number(ex.audit_failed_count ?? 0);
  const totalCnt = Number(ex.audit_checks_total ?? 0);

  const weeklyAuditBadge =
    failCnt > 0 && okCnt === 0
      ? { label: "FALHAS", cls: "badge-fail" }
      : failCnt > 0 || degCnt > 0
        ? { label: "ATENÇÃO", cls: "badge-warn" }
        : { label: "SAUDÁVEL", cls: "badge-ok" };

  const deltaPrev = ex.delta_vs_prev_week_pct;
  const deltaBadgeCls =
    deltaPrev != null && Number(deltaPrev) <= 0 ? "badge-ok" : "badge-warn";

  root.innerHTML = `
    <section class="kpi-grid">
      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Menor Efetivo</span>
          <span class="badge ${ex.in_buy_zone ? "badge-ok" : "badge-neutral"}" title="${escapeHtml(winLabel)}">${ex.in_buy_zone ? "Na Zona" : "7 dias"}</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(ex.week_min_effective_brl))}</div>
        </div>
        <div class="kpi-sub">${escapeHtml(ex.week_min_effective_store || "Sem coleta na janela")}</div>
        <div class="kpi-sub-muted">${ex.week_min_effective_date ? `Registrado em ${escapeHtml(formatDateOnly(ex.week_min_effective_date))}` : "—"}</div>
      </article>

      <article class="kpi-card kpi-pref">
        <div class="kpi-head">
          <span class="kpi-label">Parcelado s/ Juros</span>
          <span class="badge badge-pref">Preferido</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(ex.week_min_installment_brl))}</div>
        </div>
        <div class="kpi-sub">${escapeHtml(ex.week_min_installment_store || "—")}</div>
        <div class="kpi-sub-muted">${escapeHtml(ex.week_min_installment_detail || "—")}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Média Semanal</span>
          ${
            deltaPrev != null
              ? `<span class="badge ${deltaBadgeCls}" title="Variação vs semana anterior">${escapeHtml(formatSignedPct(deltaPrev))}</span>`
              : `<span class="badge badge-info">${escapeHtml(ex.days_with_data ?? 0)}/7 dias</span>`
          }
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(ex.week_avg_effective_brl))}</div>
        </div>
        <div class="kpi-sub">${escapeHtml(ex.days_with_data ?? 0)}/7 dias · Máx ${escapeHtml(formatBRL(ex.week_max_effective_brl))}</div>
        <div class="kpi-sub-muted">Semana anterior: ${escapeHtml(formatBRL(ex.prev_week_min_effective_brl))}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Auditoria</span>
          <span class="badge ${weeklyAuditBadge.cls}">${escapeHtml(weeklyAuditBadge.label)}</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(okCnt)} / ${escapeHtml(totalCnt)} OK</div>
        </div>
        <div class="kpi-sub">${escapeHtml(degCnt)} degradada(s) · ${escapeHtml(failCnt)} falha(s)</div>
        <div class="kpi-sub-muted num">Distância ao teto: ${escapeHtml(formatSignedPct(ex.gap_to_ceiling_pct))} (${escapeHtml(formatSignedBRL(ex.gap_to_ceiling_brl))})</div>
      </article>
    </section>

    <section class="card">
      <div class="card-header card-header-tight">
        <div>
          <h2 class="card-title">Evolução Diária — ${escapeHtml(dynamicRange)}</h2>
          <p class="card-subtitle">Dias sem coleta são marcados de forma transparente na linha de base (sem interpolação)</p>
        </div>
      </div>
      <div id="weekly-chart-host"></div>
    </section>

    <section class="card">
      <div class="card-header card-header-tight">
        <div>
          <h2 class="card-title">Detalhamento Dia a Dia (${escapeHtml(dynamicRange)})</h2>
          <p class="card-subtitle">Resumo atualizado em ${escapeHtml(formatDateTimeBRT(ws.generated_at))}</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Dia</th>
              <th class="col-num">Menor Efetivo</th>
              <th class="col-num">Melhor Parcelado s/ Juros</th>
              <th>Loja</th>
              <th>Cupom / Cashback</th>
              <th>Proveniência</th>
              <th class="col-num">Link</th>
            </tr>
          </thead>
          <tbody>
            ${days
              .map((d) => {
                const hasData = d.min_effective_brl != null;
                const prov = provenanceBadgeInfo(d.provenance);
                return `
                <tr class="${d.in_buy_zone ? "row-buyzone" : !hasData ? "row-muted" : ""}">
                  <td>
                    <div class="cell-main">${escapeHtml(d.weekday_short || "—")} · ${escapeHtml(d.date_label || d.date)}</div>
                    <div class="cell-sub">${d.checks_count ? `${d.checks_count} coleta(s)` : "Histórico / sem check"}</div>
                  </td>
                  <td class="col-num"><strong>${escapeHtml(formatBRL(d.min_effective_brl))}</strong></td>
                  <td class="col-num">
                    <strong>${escapeHtml(formatBRL(d.min_installment_brl))}</strong>
                    ${d.installment_detail ? `<div class="cell-sub">${escapeHtml(d.installment_detail)}</div>` : ""}
                  </td>
                  <td><div class="cell-main" style="font-weight:500">${escapeHtml(d.best_store || "—")}</div></td>
                  <td>${renderTextWithCouponsAndCashback(d.coupon_cashback)}</td>
                  <td><span class="badge ${prov.cls}">${escapeHtml(prov.label)}</span></td>
                  <td class="col-num">
                    ${
                      d.url
                        ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(d.url)}">Ver ↗</button>`
                        : "—"
                    }
                  </td>
                </tr>
              `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;

  const chartHost = document.getElementById("weekly-chart-host");
  if (chartHost) {
    renderWeeklyDailyChart(chartHost, days, thresholds, safeOpenUrl, handleCopyCoupon);
  }
  bindInteractiveButtons(root);
}

function buildLaunchRowsHtml(weeks) {
  const q = state.launchSearch.trim().toLowerCase();
  const filteredWeeks = weeks.filter((w) => {
    if (state.launchProvenanceFilter !== "all") {
      const p = String(w.provenance || "").toLowerCase();
      if (state.launchProvenanceFilter === "coleta" && !p.includes("coleta") && !p.includes("misto")) {
        return false;
      }
      if (state.launchProvenanceFilter === "historico" && !p.includes("histórico")) return false;
      if (state.launchProvenanceFilter === "sem" && !p.includes("sem")) return false;
    }
    if (!q) return true;
    const hay = [
      `s${w.week_number}`,
      w.week_label,
      w.week_start,
      w.week_end,
      w.best_store,
      w.coupon_cashback,
      w.provenance,
      w.notes,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const tbodyHtml =
    filteredWeeks.length === 0
      ? `<tr><td colspan="7" class="empty-state">Nenhuma semana corresponde ao filtro atual.</td></tr>`
      : filteredWeeks
          .slice()
          .reverse()
          .map((w) => {
            const prov = provenanceBadgeInfo(w.provenance);
            const hasData = w.min_effective_brl != null;
            return `
            <tr class="${w.in_buy_zone ? "row-buyzone" : !hasData ? "row-muted" : ""}">
              <td>
                <div class="cell-main">S${escapeHtml(w.week_number)} · ${escapeHtml(w.week_label || "")}</div>
                <div class="cell-sub">${escapeHtml(formatDateOnly(w.week_start))} – ${escapeHtml(formatDateOnly(w.week_end))}</div>
              </td>
              <td class="col-num">
                <strong>${escapeHtml(formatBRL(w.min_effective_brl))}</strong>
                ${w.in_buy_zone ? '<div><span class="badge badge-ok">Zona</span></div>' : ""}
              </td>
              <td class="col-num">
                <strong>${escapeHtml(formatBRL(w.min_installment_brl))}</strong>
                ${w.installment_detail ? `<div class="cell-sub">${escapeHtml(w.installment_detail)}</div>` : ""}
              </td>
              <td>
                <div class="cell-main" style="font-weight:500">${escapeHtml(w.best_store || "—")}</div>
                <div style="margin-top:3px">${renderTextWithCouponsAndCashback(w.coupon_cashback)}</div>
              </td>
              <td><span class="badge ${prov.cls}">${escapeHtml(prov.label)}</span></td>
              <td><div class="cell-sub" style="margin-top:0;color:var(--text-secondary)">${escapeHtml(w.notes || "—")}</div></td>
              <td class="col-num">
                ${
                  w.url
                    ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(w.url)}">Ver ↗</button>`
                    : "—"
                }
              </td>
            </tr>
          `;
          })
          .join("");

  return { count: filteredWeeks.length, tbodyHtml };
}

function renderLaunchView(root) {
  const ws = state.bundle?.weekly_summary;
  const thresholds = getMetadata();

  if (!ws || !Array.isArray(ws.weeks_since_launch)) {
    root.innerHTML = `<div class="card"><div class="empty-state">Histórico semanal desde o lançamento (<code>weeks_since_launch</code>) ainda não sincronizado.</div></div>`;
    return;
  }

  const weeks = ws.weeks_since_launch;
  const withDataCount = weeks.filter((w) => w.min_effective_brl != null).length;
  const buyZoneWeeks = weeks.filter((w) => w.in_buy_zone).length;
  const latestWeek = weeks[weeks.length - 1] || {};
  const initialRows = buildLaunchRowsHtml(weeks);

  root.innerHTML = `
    <section class="kpi-grid">
      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Semanas</span>
          <span class="badge badge-info">Desde 26/08</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${weeks.length} semanas</div>
        </div>
        <div class="kpi-sub">${withDataCount} com registro · ${weeks.length - withDataCount} sem registro</div>
      </article>

      <article class="kpi-card kpi-buyzone">
        <div class="kpi-head">
          <span class="kpi-label">Zona de Compra</span>
          <span class="badge badge-ok" title="Teto +10%: ${escapeHtml(formatBRL(thresholds.target_ceiling_brl))}">Teto +10%</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value kpi-value-emerald">${buyZoneWeeks} semana(s)</div>
        </div>
        <div class="kpi-sub">Teto ${escapeHtml(formatBRL(thresholds.target_ceiling_brl))} · Piso ${escapeHtml(formatBRL(thresholds.historical_low_effective_brl))}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Lançamento (S1)</span>
          <span class="badge badge-neutral">26/08/26</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(weeks[0]?.min_effective_brl))}</div>
        </div>
        <div class="kpi-sub">Parcelado S1: ${escapeHtml(formatBRL(weeks[0]?.min_installment_brl))}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Atual (S${escapeHtml(latestWeek.week_number ?? "—")})</span>
          <span class="badge badge-neutral">${escapeHtml(latestWeek.week_label || "")}</span>
        </div>
        <div class="kpi-value-row">
          <div class="kpi-value">${escapeHtml(formatBRL(latestWeek.min_effective_brl))}</div>
        </div>
        <div class="kpi-sub">${escapeHtml(latestWeek.best_store || "Sem registro")}</div>
      </article>
    </section>

    <section class="card">
      <div class="card-header card-header-tight">
        <div>
          <h2 class="card-title">Curva Semanal Completa Desde o Lançamento</h2>
          <p class="card-subtitle">Cada semana de segunda a domingo desde S1 (24/08–30/08/2026) até hoje</p>
        </div>
      </div>
      <div id="launch-chart-host"></div>
    </section>

    <section class="card">
      <div class="card-header card-header-tight">
        <div>
          <h2 class="card-title">Tabela Completa de Semanas</h2>
          <p id="launch-count-subtitle" class="card-subtitle">Exibindo ${initialRows.count} de ${weeks.length} semanas</p>
        </div>
      </div>
      <div class="toolbar">
        <input
          id="launch-search-input"
          class="input search-input"
          type="search"
          placeholder="Filtrar por semana, loja, cupom ou nota..."
          value="${escapeHtml(state.launchSearch)}"
          aria-label="Filtrar semanas"
        />
        <select id="launch-prov-filter" class="select" aria-label="Filtrar por proveniência">
          <option value="all" ${state.launchProvenanceFilter === "all" ? "selected" : ""}>Todas as proveniências</option>
          <option value="coleta" ${state.launchProvenanceFilter === "coleta" ? "selected" : ""}>Coleta própria</option>
          <option value="historico" ${state.launchProvenanceFilter === "historico" ? "selected" : ""}>Histórico verificado</option>
          <option value="sem" ${state.launchProvenanceFilter === "sem" ? "selected" : ""}>Sem registro público</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Semana</th>
              <th class="col-num">Menor Efetivo</th>
              <th class="col-num">Melhor Parcelado s/ Juros</th>
              <th>Loja / Cupom</th>
              <th>Proveniência</th>
              <th>Notas</th>
              <th class="col-num">Ref.</th>
            </tr>
          </thead>
          <tbody id="launch-table-tbody">
            ${initialRows.tbodyHtml}
          </tbody>
        </table>
      </div>
    </section>
  `;

  const chartHost = document.getElementById("launch-chart-host");
  if (chartHost) {
    renderSinceLaunchChart(chartHost, weeks, thresholds, safeOpenUrl, handleCopyCoupon);
  }

  // Zero-flicker filter: mutate ONLY <tbody> and counter subtitle (never rebuild chart!)
  const updateLaunchTableOnly = () => {
    const tbody = document.getElementById("launch-table-tbody");
    const countSub = document.getElementById("launch-count-subtitle");
    const next = buildLaunchRowsHtml(weeks);
    if (tbody) {
      tbody.innerHTML = next.tbodyHtml;
      bindInteractiveButtons(tbody);
    }
    if (countSub) {
      countSub.textContent = `Exibindo ${next.count} de ${weeks.length} semanas`;
    }
  };

  document.getElementById("launch-search-input")?.addEventListener("input", (ev) => {
    state.launchSearch = ev.target.value;
    updateLaunchTableOnly();
  });

  document.getElementById("launch-prov-filter")?.addEventListener("change", (ev) => {
    state.launchProvenanceFilter = ev.target.value;
    updateLaunchTableOnly();
  });

  bindInteractiveButtons(root);
}

function renderLiveLoadingSkeletonHtml() {
  return `
    <section class="kpi-grid" aria-label="Carregando métricas ao vivo">
      ${[0, 1, 2, 3]
        .map(
          () => `
        <article class="kpi-card">
          <div class="skeleton-line" style="width:55%"></div>
          <div class="skeleton-line skeleton-val"></div>
          <div class="skeleton-line" style="width:78%"></div>
        </article>
      `
        )
        .join("")}
    </section>

    <section class="card telemetry-card">
      <div class="telemetry-header">
        <span class="card-title">Telemetria das 5 Fontes</span>
        <span class="badge badge-info">Consultando em paralelo...</span>
      </div>
      <div class="telemetry-strip">
        ${["Qual Notebook", "Bench Promos", "Samsung VTEX", "Inter Shop", "Boletando"]
          .map(
            (name) => `
          <div class="telemetry-item">
            <div class="telemetry-name-wrap">
              <span class="spinner" style="width:10px;height:10px;color:var(--accent)"></span>
              <span class="telemetry-name">${escapeHtml(name)}</span>
            </div>
            <div class="skeleton-line" style="width:65%;height:10px;margin-top:4px"></div>
            <div class="skeleton-line" style="width:85%;height:10px;margin-top:2px"></div>
          </div>
        `
          )
          .join("")}
      </div>
    </section>

    <section class="card">
      <div class="card-header card-header-tight">
        <div>
          <h2 class="card-title">Comparativo Consolidado por Loja</h2>
          <p class="card-subtitle">Aguardando resposta das 5 fontes simultâneas...</p>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;padding:6px 0">
        ${[0, 1, 2, 3]
          .map(() => `<div class="skeleton-line" style="height:28px;width:100%"></div>`)
          .join("")}
      </div>
    </section>
  `;
}

function getEffectivePrice(offer) {
  const eff = offer?.price_effective_brl ?? offer?.price_cash_brl;
  return eff != null && Number.isFinite(Number(eff)) ? Number(eff) : null;
}

function buildLiveOffersTableHtml(report, mode) {
  const consolidated =
    Array.isArray(report.consolidated_offers) && report.consolidated_offers.length
      ? report.consolidated_offers
      : report.all_offers || [];
  const rawList = Array.isArray(report.all_offers) ? report.all_offers : consolidated;

  const isRaw = mode === "raw";
  const list = (isRaw ? rawList : consolidated).slice();

  if (!isRaw) {
    list.sort((a, b) => {
      // In-stock always first
      const stockDiff = (b.in_stock ? 1 : 0) - (a.in_stock ? 1 : 0);
      if (stockDiff !== 0) return stockDiff;

      if (mode === "installment") {
        const ai = a.price_installment_brl != null ? Number(a.price_installment_brl) : Infinity;
        const bi = b.price_installment_brl != null ? Number(b.price_installment_brl) : Infinity;
        if (ai !== bi) return ai - bi;
        const ae = getEffectivePrice(a) ?? Infinity;
        const be = getEffectivePrice(b) ?? Infinity;
        return ae - be;
      }

      const ae = getEffectivePrice(a) ?? Infinity;
      const be = getEffectivePrice(b) ?? Infinity;
      if (ae !== be) return ae - be;
      const ai = a.price_installment_brl != null ? Number(a.price_installment_brl) : Infinity;
      const bi = b.price_installment_brl != null ? Number(b.price_installment_brl) : Infinity;
      return ai - bi;
    });
  }

  if (list.length === 0) {
    return `<div class="empty-state">Nenhuma oferta válida retornada nesta rodada. Use os atalhos de lojas abaixo para conferência direta.</div>`;
  }

  const inStockList = list.filter((o) => o.in_stock);
  const minEff = inStockList.reduce((acc, o) => {
    const v = getEffectivePrice(o);
    return v != null ? Math.min(acc, v) : acc;
  }, Infinity);
  const minInst = inStockList.reduce((acc, o) => {
    const v = o.price_installment_brl != null ? Number(o.price_installment_brl) : null;
    return v != null && Number.isFinite(v) ? Math.min(acc, v) : acc;
  }, Infinity);

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>${isRaw ? "Loja / Fonte Bruta" : "Loja / Fontes"}</th>
            <th class="col-num" title="Menor preço efetivo com cashback">Efetivo</th>
            <th class="col-num" title="Melhor parcelamento sem juros">Parcelado</th>
            <th>Cashback</th>
            <th>Cupom / Condição</th>
            <th class="col-num">Ação</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map((o) => {
              const eff = getEffectivePrice(o);
              const cash = o.price_cash_brl != null ? Number(o.price_cash_brl) : null;
              const inst = o.price_installment_brl != null ? Number(o.price_installment_brl) : null;
              const isBestEff = o.in_stock && eff != null && Math.abs(eff - minEff) < 0.02;
              const isBestInst = o.in_stock && inst != null && Math.abs(inst - minInst) < 0.02;
              const corrob = Array.isArray(o.corroborated_by) && o.corroborated_by.length
                ? o.corroborated_by
                : [o.source].filter(Boolean);
              const corrobShortNames = corrob.map((c) => shortenSourceName(c));
              const corrobLabel = isRaw
                ? shortenSourceName(o.source || "Fonte")
                : corrob.length > 1
                  ? `${corrob.length} fontes`
                  : corrobShortNames[0] || "Fonte";
              const corrobTitle = corrob.length > 1
                ? `Confirmado por ${corrob.length} fontes: ${corrobShortNames.join(" · ")}`
                : `Fonte: ${corrob[0] || o.source || "Fonte"}`;

              const cbPill = renderCashbackPillHtml(o.cashback_pct, o.cashback_brl);
              const couponHtml = renderCouponChipHtml(o.coupon);

              return `
              <tr class="${o.in_buy_zone && o.in_stock ? "row-buyzone" : !o.in_stock ? "row-muted" : ""}">
                <td>
                  <div class="cell-main">
                    <span class="store-name-line">
                      <span class="status-dot ${o.in_stock ? "dot-ok" : "dot-fail"}" title="${o.in_stock ? "Em estoque" : "Indisponível"}"></span>
                      <span>${escapeHtml(o.store || "—")}</span>
                    </span>
                  </div>
                  <div class="store-badges-row">
                    <span class="corrob-pill" title="${escapeHtml(corrobTitle)}">${escapeHtml(corrobLabel)}</span>
                    ${!o.in_stock ? '<span class="badge badge-fail">Indisponível</span>' : ""}
                    ${!isRaw && isBestEff ? '<span class="badge badge-ok">Menor Efetivo</span>' : ""}
                    ${!isRaw && isBestInst ? '<span class="badge badge-pref">Melhor Parcelado</span>' : ""}
                    ${o.in_buy_zone && o.in_stock ? '<span class="badge badge-ok">Zona</span>' : ""}
                  </div>
                </td>
                <td class="col-num">
                  <strong>${escapeHtml(formatBRL(eff))}</strong>
                  ${
                    cash != null && eff != null && cash > eff + 0.5
                      ? `<div class="price-strike">${escapeHtml(formatBRL(cash))}</div>`
                      : o.price_list_brl != null && eff != null && Number(o.price_list_brl) > eff + 10
                        ? `<div class="cell-sub">Lista ${escapeHtml(formatBRL(o.price_list_brl))}</div>`
                        : ""
                  }
                </td>
                <td class="col-num">
                  <strong>${escapeHtml(formatBRL(inst))}</strong>
                  ${
                    o.installment_detail
                      ? `<div class="cell-sub">${escapeHtml(o.installment_detail)}</div>`
                      : o.installments_max
                        ? `<div class="cell-sub">${escapeHtml(o.installments_max)}x s/ juros</div>`
                        : ""
                  }
                </td>
                <td>${cbPill || '<span class="cell-sub" style="margin-top:0">—</span>'}</td>
                <td>
                  ${couponHtml ? `<div>${couponHtml}</div>` : ""}
                  <div class="cell-sub" style="${couponHtml ? "" : "margin-top:0;color:var(--text-secondary)"}">${escapeHtml(o.payment_summary || "—")}</div>
                </td>
                <td class="col-num">
                  ${
                    o.url
                      ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(o.url)}">Abrir ↗</button>`
                      : "—"
                  }
                </td>
              </tr>
            `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderLiveView(root) {
  const thresholds = getMetadata();
  const r = state.liveReport;
  const consolidated = r
    ? Array.isArray(r.consolidated_offers) && r.consolidated_offers.length
      ? r.consolidated_offers
      : r.all_offers || []
    : [];
  const rawCount = r?.all_offers?.length ?? consolidated.length;

  const bestEff = r ? r.best_effective_brl ?? r.best_cash_brl : null;
  const bestEffStore = r ? r.best_effective_store ?? r.best_cash_store ?? "Nenhuma oferta válida" : "—";
  const liveCandidates = r
    ? [bestEff, r.best_installment_brl].filter((v) => v != null && Number.isFinite(Number(v)))
    : [];
  const bestForZone = liveCandidates.length ? Math.min(...liveCandidates.map(Number)) : null;

  const zoneBadgeText =
    bestForZone == null
      ? "SEM DADOS"
      : r?.in_buy_zone
        ? r.buy_zone_trigger === "installment"
          ? "ZONA · PARC."
          : r.gap_to_ceiling_pct != null
            ? `ZONA ${formatSignedPct(r.gap_to_ceiling_pct)}`
            : "NA ZONA"
        : r?.gap_to_ceiling_pct != null
          ? formatSignedPct(r.gap_to_ceiling_pct)
          : "ACIMA";
  const zoneBadgeCls =
    bestForZone == null ? "badge-neutral" : r?.in_buy_zone ? "badge-ok" : "badge-warn";

  const bestEffCashbackBrl = r
    ? consolidated.find((o) => o.in_stock && o.store === bestEffStore && Number(o.cashback_pct) > 0)?.cashback_brl ?? null
    : null;
  const storesCount = r ? r.stores_count ?? consolidated.length : 0;

  root.innerHTML = `
    <section class="card card-compact">
      <div class="live-action-bar">
        <div class="live-action-copy">
          <h2 class="card-title">Verificação Direta em Tempo Real (5 Fontes em Paralelo)</h2>
          <p class="card-subtitle">
            Consulta simultânea pelo seu IP residencial em Qual Notebook, Bench Promos, Samsung VTEX, Inter Shop e Boletando · SKU <strong>NP960XJG-LG1BR</strong>
          </p>
        </div>
        <div class="live-action-cta">
          <button id="btn-run-live-now" class="btn btn-primary btn-md" type="button" ${state.liveChecking ? "disabled" : ""}>
            ${state.liveChecking ? '<span class="spinner"></span><span>Consultando 5 fontes...</span>' : "Checar ao vivo agora"}
          </button>
        </div>
      </div>
      ${state.liveChecking ? '<div class="skeleton-progress-bar" aria-label="Consultando fontes"></div>' : ""}
    </section>

    ${
      state.liveChecking && !r
        ? renderLiveLoadingSkeletonHtml()
        : r
          ? `
        <div style="${state.liveChecking ? "opacity:0.58;pointer-events:none;transition:opacity 0.15s ease" : ""}">
          <section class="kpi-grid">
            <article class="kpi-card">
              <div class="kpi-head">
                <span class="kpi-label">Melhor Efetivo</span>
                <span class="badge badge-info">${escapeHtml(r.sources_ok)}/${escapeHtml(r.sources_total)} fontes</span>
              </div>
              <div class="kpi-value-row">
                <div class="kpi-value">${escapeHtml(formatBRL(bestEff))}</div>
              </div>
              <div class="kpi-sub-row">
                <span>${escapeHtml(bestEffStore)}</span>
                ${r.best_effective_coupon ? renderCouponChipHtml(r.best_effective_coupon) : ""}
                ${renderCashbackPillHtml(r.best_effective_cashback_pct, bestEffCashbackBrl)}
              </div>
            </article>

            <article class="kpi-card kpi-pref">
              <div class="kpi-head">
                <span class="kpi-label">Parcelado s/ Juros</span>
                <span class="badge badge-pref">Preferido</span>
              </div>
              <div class="kpi-value-row">
                <div class="kpi-value">${escapeHtml(formatBRL(r.best_installment_brl))}</div>
              </div>
              <div class="kpi-sub">${escapeHtml(r.best_installment_store || "—")}</div>
              <div class="kpi-sub-muted">${escapeHtml(r.best_installment_detail || "Cartão s/ juros")}</div>
            </article>

            <article class="kpi-card ${r.in_buy_zone ? "kpi-buyzone" : ""}">
              <div class="kpi-head">
                <span class="kpi-label">Distância ao Teto</span>
                <span class="badge ${zoneBadgeCls}">${escapeHtml(zoneBadgeText)}</span>
              </div>
              <div class="kpi-value-row">
                <div class="kpi-value ${r.in_buy_zone ? "kpi-value-emerald" : ""}">${escapeHtml(formatSignedBRL(r.gap_to_ceiling_brl))}</div>
              </div>
              ${renderBuyZoneGaugeHtml({
                currentPrice: bestForZone,
                ceiling: r.target_ceiling_brl || thresholds.target_ceiling_brl,
                histLow: r.historical_low_effective_brl || thresholds.historical_low_effective_brl,
              })}
            </article>

            <article class="kpi-card">
              <div class="kpi-head">
                <span class="kpi-label">Cobertura</span>
                <span class="badge badge-neutral">IP Local</span>
              </div>
              <div class="kpi-value-row">
                <div class="kpi-value">${escapeHtml(storesCount)} ${storesCount === 1 ? "loja" : "lojas"}</div>
              </div>
              <div class="kpi-sub">${escapeHtml(formatTimeShortBRT(r.checked_at_iso))} (${escapeHtml(formatRelativeAgePT(r.checked_at_iso) || "agora")})</div>
              <div class="kpi-sub-muted">${escapeHtml(rawCount)} coleta(s) bruta(s) em ${escapeHtml(r.sources_ok)}/${escapeHtml(r.sources_total)} fontes</div>
            </article>
          </section>

          <section class="card telemetry-card" style="margin-top:14px">
            <div class="telemetry-header">
              <div>
                <h2 class="card-title">Telemetria das ${escapeHtml(r.sources?.length ?? 5)} Fontes</h2>
              </div>
              <span class="badge ${r.sources_ok === r.sources_total ? "badge-ok" : r.sources_ok > 0 ? "badge-warn" : "badge-fail"}">
                ${escapeHtml(r.sources_ok)} / ${escapeHtml(r.sources_total)} OK
              </span>
            </div>
            <div class="telemetry-strip">
              ${(r.sources || [])
                .map((src) => {
                  const sb = liveStatusBadgeInfo(src.status);
                  const shortName = shortenSourceName(src.source_name, src.source_id);
                  const offerCnt = Array.isArray(src.offers) ? src.offers.length : 0;
                  const metaParts = [`${src.elapsed_ms ?? 0} ms`];
                  if (src.http_status) metaParts.push(`HTTP ${src.http_status}`);
                  metaParts.push(`${offerCnt} of.`);
                  const freshness = src.last_updated_text
                    ? `Atualiz. ${src.last_updated_text}`
                    : src.message || sb.label;
                  return `
                  <div class="telemetry-item" title="${escapeHtml(`${src.source_name} — ${src.message || sb.label}`)}">
                    <div class="telemetry-top">
                      <div class="telemetry-name-wrap">
                        <span class="status-dot ${sb.dot}" aria-hidden="true"></span>
                        <span class="telemetry-name">${escapeHtml(shortName)}</span>
                      </div>
                      ${
                        src.source_url
                          ? `<button type="button" class="telemetry-link btn-open-url" data-url="${escapeHtml(src.source_url)}" title="Abrir ${escapeHtml(src.source_name)}">↗</button>`
                          : ""
                      }
                    </div>
                    <div class="telemetry-stats">${escapeHtml(metaParts.join(" · "))}</div>
                    <div class="telemetry-msg">${escapeHtml(freshness)}</div>
                  </div>
                `;
                })
                .join("")}
            </div>
          </section>

          <section class="card" style="margin-top:14px">
            <div class="card-header card-header-tight">
              <div>
                <h2 class="card-title">Ofertas Encontradas Ao Vivo</h2>
                <p id="live-table-subtitle" class="card-subtitle">
                  ${
                    state.liveTableMode === "raw"
                      ? `Exibindo ${rawCount} coleta(s) bruta(s) sem consolidação`
                      : `Consolidado por loja (${consolidated.length} loja(s) de ${rawCount} coletas)`
                  }
                </p>
              </div>
              <div class="segmented" role="tablist" aria-label="Ordenação e modo da tabela ao vivo">
                <button class="seg-btn ${state.liveTableMode === "effective" ? "active" : ""}" data-live-mode="effective" type="button">Melhor Efetivo</button>
                <button class="seg-btn ${state.liveTableMode === "installment" ? "active" : ""}" data-live-mode="installment" type="button">Parcelado s/ Juros</button>
                <button class="seg-btn ${state.liveTableMode === "raw" ? "active" : ""}" data-live-mode="raw" type="button">Todas as coletas brutas (${rawCount})</button>
              </div>
            </div>
            <div id="live-offers-host">
              ${buildLiveOffersTableHtml(r, state.liveTableMode)}
            </div>
          </section>
        </div>
      `
          : `
        <section class="card">
          <div class="empty-state">
            Clique em <strong>"Checar ao vivo agora"</strong> para consultar as 5 fontes em paralelo (incluindo cashback do Inter Shop e parcelamento sem juros) e comparar instantaneamente com o teto de compra (<strong>${escapeHtml(formatBRL(thresholds.target_ceiling_brl))}</strong>).
          </div>
        </section>
      `
    }

    ${renderStoreUtilityStripHtml()}
  `;

  document.getElementById("btn-run-live-now")?.addEventListener("click", runLiveCheckAction);

  root.querySelectorAll("[data-live-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.getAttribute("data-live-mode");
      if (!nextMode || nextMode === state.liveTableMode || !r) return;
      state.liveTableMode = nextMode;
      root.querySelectorAll("[data-live-mode]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-live-mode") === nextMode);
      });
      const host = document.getElementById("live-offers-host");
      const sub = document.getElementById("live-table-subtitle");
      if (host) {
        host.innerHTML = buildLiveOffersTableHtml(r, nextMode);
        bindInteractiveButtons(host);
      }
      if (sub) {
        sub.textContent =
          nextMode === "raw"
            ? `Exibindo ${rawCount} coleta(s) bruta(s) sem consolidação`
            : `Consolidado por loja (${consolidated.length} loja(s) de ${rawCount} coletas)`;
      }
    });
  });

  bindInteractiveButtons(root);
}

function renderSettingsView(root) {
  const s = state.settings;
  const upd = state.updateResult;

  root.innerHTML = `
    <div class="settings-stack">
      <section class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="card-title">Comportamento no Windows</h2>
            <p class="card-subtitle">Preferências persistidas localmente na pasta do usuário</p>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">Minimizar na bandeja do sistema (System Tray) ao fechar a janela</div>
            <div class="setting-desc">Mantém o monitor ativo em segundo plano ao clicar no "X". Para encerrar totalmente, use "Sair" no menu do ícone da bandeja.</div>
          </div>
          <label class="switch">
            <input id="set-minimize-tray" type="checkbox" ${s.minimize_to_tray ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">Notificação nativa do Windows quando entrar na Zona de Compra (≤ +10%)</div>
            <div class="setting-desc">Dispara alerta nativo sem duplicatas tanto para menor preço efetivo quanto para parcelado sem juros dentro do teto.</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">
            <button id="btn-test-notif" type="button" class="btn btn-secondary btn-sm">Testar alerta</button>
            <label class="switch">
              <input id="set-notify-buyzone" type="checkbox" ${s.notify_buy_zone ? "checked" : ""} />
              <span class="slider"></span>
            </label>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">Intervalo de sincronização silenciosa com a nuvem</div>
            <div class="setting-desc">Busca atualizações publicadas no GitHub em segundo plano sem abrir janelas.</div>
          </div>
          <select id="set-sync-interval" class="select" aria-label="Intervalo de sincronização">
            <option value="0" ${Number(s.sync_interval_minutes) === 0 ? "selected" : ""}>Desativado</option>
            <option value="30" ${Number(s.sync_interval_minutes) === 30 ? "selected" : ""}>30 minutos</option>
            <option value="60" ${Number(s.sync_interval_minutes) === 60 ? "selected" : ""}>60 minutos</option>
          </select>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">Aparência do aplicativo</div>
            <div class="setting-desc">Alterna entre o tema do Windows, Claro ou Graphite Dark (também disponível na barra lateral).</div>
          </div>
          <div class="segmented" role="group" aria-label="Tema nas configurações">
            <button class="seg-btn ${s.theme === "system" ? "active" : ""}" data-settings-theme="system" type="button">Sistema</button>
            <button class="seg-btn ${s.theme === "light" ? "active" : ""}" data-settings-theme="light" type="button">Claro</button>
            <button class="seg-btn ${s.theme === "dark" ? "active" : ""}" data-settings-theme="dark" type="button">Escuro</button>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header card-header-tight">
          <div>
            <h2 class="card-title">Versão &amp; Atualizações</h2>
            <p class="card-subtitle">Monitor nativo Tauri v2 + WebView2 · Sem dados pessoais ou credenciais no aplicativo</p>
          </div>
          <div class="card-header-right">
            ${upd?.update_available ? `<span class="badge badge-ok">v${escapeHtml(upd.latest_version)} disponível</span>` : ""}
            <span class="badge badge-info">v${escapeHtml(state.appInfo.version)}</span>
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">Book6 Pro 16" Monitor (SKU ${escapeHtml(state.appInfo.sku)})</div>
            <div class="setting-desc">
              ${
                upd
                  ? escapeHtml(upd.message)
                  : "Verifica automaticamente novas releases Windows (.exe / .msi) no GitHub Releases."
              }
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex-shrink:0">
            <button id="btn-check-update" type="button" class="btn btn-primary btn-sm" ${state.updateChecking ? "disabled" : ""}>
              ${state.updateChecking ? '<span class="spinner"></span> Verificando...' : "Verificar atualizações"}
            </button>
            ${
              upd?.update_available
                ? `<button type="button" class="btn btn-emerald btn-sm btn-open-url" data-url="${escapeHtml(upd.installer_url || upd.release_url)}">Baixar v${escapeHtml(upd.latest_version)} ↗</button>`
                : `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(state.appInfo.releases_url)}">Releases ↗</button>`
            }
          </div>
        </div>
      </section>
    </div>
  `;

  const persistPartial = async (patch) => {
    const next = { ...state.settings, ...patch };
    try {
      state.settings = await saveSettings(next);
      showToast("Configurações salvas.", "success");
    } catch (err) {
      showToast(`Erro ao salvar configurações: ${err?.message || err}`, "error");
    }
  };

  document.getElementById("set-minimize-tray")?.addEventListener("change", (ev) => {
    persistPartial({ minimize_to_tray: ev.target.checked });
  });

  document.getElementById("set-notify-buyzone")?.addEventListener("change", (ev) => {
    persistPartial({ notify_buy_zone: ev.target.checked });
  });

  document.getElementById("set-sync-interval")?.addEventListener("change", (ev) => {
    persistPartial({ sync_interval_minutes: Number(ev.target.value) });
  });

  root.querySelectorAll("[data-settings-theme]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const choice = btn.getAttribute("data-settings-theme") || "system";
      applyTheme(choice);
      root.querySelectorAll("[data-settings-theme]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-settings-theme") === choice);
      });
      await persistPartial({ theme: choice });
    });
  });

  document.getElementById("btn-test-notif")?.addEventListener("click", async () => {
    try {
      const msg = await testNotification();
      showToast(msg || "Notificação enviada ao Windows.", "success");
    } catch (err) {
      showToast(`${err?.message || err}`, "error");
    }
  });

  document.getElementById("btn-check-update")?.addEventListener("click", async () => {
    state.updateChecking = true;
    renderCurrentView();
    try {
      state.updateResult = await checkAppUpdate();
      showToast(state.updateResult.message, state.updateResult.update_available ? "success" : "info");
    } catch (err) {
      showToast(`Erro ao checar atualizações: ${err?.message || err}`, "error");
    } finally {
      state.updateChecking = false;
      renderCurrentView();
    }
  });

  bindInteractiveButtons(root);
}

function bindInteractiveButtons(root) {
  root.querySelectorAll(".btn-open-url").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = btn.getAttribute("data-url");
      if (url) safeOpenUrl(url);
    });
  });
  root.querySelectorAll(".btn-copy-coupon").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-coupon");
      if (code) handleCopyCoupon(code, btn);
    });
  });
}

function renderCurrentView() {
  updateChrome();
  const root = document.getElementById("main-content");
  if (!root) return;
  switch (state.activeView) {
    case "weekly":
      renderWeeklyView(root);
      break;
    case "launch":
      renderLaunchView(root);
      break;
    case "live":
      renderLiveView(root);
      break;
    case "settings":
      renderSettingsView(root);
      break;
    case "overview":
    default:
      renderOverviewView(root);
      break;
  }
}

function setView(viewName) {
  if (!["overview", "weekly", "launch", "live", "settings"].includes(viewName)) return;
  state.activeView = viewName;
  renderCurrentView();
  const main = document.getElementById("main-content");
  if (main) main.scrollTop = 0;
}

async function syncCloud(manual = false) {
  if (state.syncing) return;
  state.syncing = true;
  updateChrome();
  try {
    state.bundle = await fetchCloudData();
    state.dismissedBannerKey = null;
    if (manual) {
      if (state.bundle.source_mode === "cloud") {
        showToast("Dados sincronizados com a nuvem.", "success");
      } else if (state.bundle.source_mode === "partial") {
        showToast("Sincronização parcial — alguns arquivos vieram do cache local.", "info");
      } else if (state.bundle.source_mode === "cache") {
        showToast("Nuvem indisponível — carregado do cache offline.", "info");
      } else {
        showToast("Nenhum dado disponível na nuvem ou no cache local ainda.", "info");
      }
    }
  } catch (err) {
    showToast(`Falha na sincronização: ${err?.message || err}`, "error");
  } finally {
    state.syncing = false;
    renderCurrentView();
  }
}

async function runLiveCheckAction() {
  if (state.liveChecking) return;
  state.liveChecking = true;
  renderCurrentView();
  const thresholds = getMetadata();
  try {
    state.liveReport = await checkLiveNow(
      thresholds.target_ceiling_brl,
      thresholds.historical_low_effective_brl
    );
    const stores = state.liveReport.stores_count ?? state.liveReport.consolidated_offers?.length ?? 0;
    showToast(
      `Checagem ao vivo concluída (${state.liveReport.sources_ok}/${state.liveReport.sources_total} fontes · ${stores} lojas).`,
      state.liveReport.in_buy_zone ? "success" : "info"
    );
  } catch (err) {
    showToast(`Erro na checagem ao vivo: ${err?.message || err}`, "error");
  } finally {
    state.liveChecking = false;
    renderCurrentView();
  }
}

async function bootstrap() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.getAttribute("data-view")));
  });

  document.getElementById("btn-sidebar-sync")?.addEventListener("click", () => syncCloud(true));
  document.getElementById("btn-topbar-live")?.addEventListener("click", () => {
    setView("live");
    runLiveCheckAction();
  });

  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const choice = btn.getAttribute("data-theme-choice") || "system";
      applyTheme(choice);
      try {
        state.settings = await saveSettings({ ...state.settings, theme: choice });
      } catch {
        state.settings.theme = choice;
      }
      if (state.activeView === "settings") {
        renderCurrentView();
      }
    });
  });

  mediaDark.addEventListener("change", () => {
    if (state.settings.theme === "system") {
      applyTheme("system");
    }
  });

  // Load persisted settings, app info, and last live check cache in parallel
  try {
    const [loadedSettings, info, lastLive] = await Promise.all([
      getSettings(),
      getAppInfo(),
      getLastLiveCheck(),
    ]);
    if (loadedSettings) state.settings = { ...state.settings, ...loadedSettings };
    if (info) state.appInfo = { ...state.appInfo, ...info };
    if (lastLive) state.liveReport = lastLive;
  } catch {
    // defaults already initialized
  }

  applyTheme(state.settings.theme || "system");
  renderCurrentView();

  // Subscribe to native Tauri tray, background sync, and silent update events
  await Promise.all([
    listenEvent("cloud-data-updated", (bundle) => {
      if (bundle) {
        state.bundle = bundle;
        state.dismissedBannerKey = null;
        renderCurrentView();
        showToast("Sincronização em segundo plano atualizada.", "info");
      }
    }),
    listenEvent("tray-check-live", () => {
      setView("live");
      runLiveCheckAction();
    }),
    listenEvent("app-update-available", (updateRes) => {
      if (updateRes && updateRes.update_available) {
        state.updateResult = updateRes;
        updateChrome();
        if (state.activeView === "settings") {
          renderCurrentView();
        }
        showToast(`Nova versão v${updateRes.latest_version} disponível em Configurações.`, "info");
      }
    }),
  ]);

  // Initial cloud sync
  await syncCloud(false);
}

bootstrap();
