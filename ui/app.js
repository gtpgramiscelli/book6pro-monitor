import {
  checkAppUpdate,
  checkLiveNow,
  fetchCloudData,
  getAppInfo,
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
  STORE_QUICK_LINKS,
  auditBadgeInfo,
  describeOfferCouponCashback,
  escapeHtml,
  formatBRL,
  formatDateOnly,
  formatDateTimeBRT,
  formatSignedBRL,
  formatSignedPct,
  formatTimeShortBRT,
  liveStatusBadgeInfo,
  provenanceBadgeInfo,
} from "./format.js";

const VIEW_META = {
  overview: {
    title: "Visão Geral",
    subtitle: 'Samsung Galaxy Book6 Pro 16" · Core Ultra X7 358H · 32 GB · 1 TB · SKU NP960XJG-LG1BR',
  },
  weekly: {
    title: "Semana (7 Dias)",
    subtitle: "Janela móvel de 7 dias (Sáb–Sex) com foco em parcelamento sem juros e auditoria diária",
  },
  launch: {
    title: "Desde o Lançamento",
    subtitle: "Evolução semanal completa desde 26/08/2026 com proveniência transparente por semana",
  },
  live: {
    title: "Checagem Ao Vivo (Manual)",
    subtitle: "Consulta direta pelo seu IP residencial em Qual Notebook Comprar, Bench Promos e Samsung VTEX",
  },
  settings: {
    title: "Configurações",
    subtitle: "Bandeja do sistema Windows, notificações nativas, sincronização silenciosa e atualizações",
  },
};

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
    version: "1.0.0",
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
  updateChecking: false,
  updateResult: null,
};

const mediaDark = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme(choice) {
  const effective =
    choice === "dark" ? "dark" : choice === "light" ? "light" : mediaDark.matches ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", effective);
  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-theme-choice") === choice);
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
  }, 4200);
}

async function safeOpenUrl(url) {
  try {
    await openExternalUrl(url);
  } catch (err) {
    showToast(`Erro ao abrir link: ${err?.message || err}`, "error");
  }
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
  const ceiling =
    Number(ls.target_ceiling_brl) ||
    Number(phMeta.target_ceiling_brl) ||
    Number(ws.target_ceiling_brl) ||
    DEFAULT_CEILING;
  return {
    historical_low_effective_brl: histLow,
    historical_low_direct_brl:
      Number(ls.historical_low_direct_brl) || Number(phMeta.historical_low_direct_brl) || 8800,
    target_ceiling_brl: ceiling,
    margin_pct: Number(ls.margin_pct ?? phMeta.margin_pct ?? 0.1),
  };
}

function updateChrome() {
  const meta = VIEW_META[state.activeView] || VIEW_META.overview;
  document.getElementById("view-title").textContent = meta.title;
  document.getElementById("view-subtitle").textContent = meta.subtitle;

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-view") === state.activeView);
  });

  // Sidebar cloud status
  const auditEl = document.getElementById("sidebar-audit-badge");
  const modeEl = document.getElementById("sidebar-source-mode");
  const syncEl = document.getElementById("sidebar-last-sync");
  const syncBtn = document.getElementById("btn-sidebar-sync");
  const buyPill = document.getElementById("topbar-buyzone-pill");
  const bannerArea = document.getElementById("banner-area");

  if (syncBtn) {
    syncBtn.disabled = state.syncing;
    syncBtn.innerHTML = state.syncing
      ? '<span class="spinner"></span> Sincronizando...'
      : "Sincronizar Nuvem";
  }

  const ls = state.bundle?.latest_status;
  const phEntries = state.bundle?.price_history?.entries || [];
  const lastEntry = phEntries.length ? phEntries[phEntries.length - 1] : null;
  const auditStatus = ls?.latest_audit_status || lastEntry?.audit?.status || null;
  const badge = state.syncing
    ? { label: "SINCRONIZANDO", cls: "badge-info" }
    : auditBadgeInfo(auditStatus);

  auditEl.className = `badge ${badge.cls}`;
  auditEl.textContent = badge.label;

  const mode = state.bundle?.source_mode;
  modeEl.textContent =
    mode === "cloud" ? "Nuvem" : mode === "cache" ? "Cache offline" : "Sem cache";

  syncEl.textContent = state.bundle?.synced_at_iso
    ? formatTimeShortBRT(state.bundle.synced_at_iso)
    : "—";

  // Topbar Buy Zone status pill
  const thresholds = getMetadata();
  const bestEff = ls?.best_effective_brl ?? lastEntry?.best_effective_brl ?? null;
  const inZone =
    ls?.in_buy_zone ??
    (bestEff != null && Number(bestEff) <= thresholds.target_ceiling_brl);

  if (bestEff == null) {
    buyPill.className = "status-pill status-pill-neutral";
    buyPill.textContent = "Aguardando sincronização";
  } else if (inZone) {
    buyPill.className = "status-pill status-pill-buy";
    buyPill.textContent = `Zona de Compra ativa · ${formatBRL(bestEff)}`;
  } else {
    const gapPct =
      ls?.gap_to_ceiling_pct ??
      ((Number(bestEff) - thresholds.target_ceiling_brl) / thresholds.target_ceiling_brl) * 100;
    buyPill.className = "status-pill status-pill-warn";
    buyPill.textContent = `Acima do teto (${formatSignedPct(gapPct)})`;
  }

  // Context banners (offline cache fallback or empty cloud)
  if (!state.bundle) {
    bannerArea.innerHTML = "";
  } else if (state.bundle.source_mode === "cache") {
    bannerArea.innerHTML = `
      <div class="banner banner-warn">
        <span><strong>Modo offline/cache:</strong> exibindo últimos dados salvos localmente. A nuvem não respondeu agora.</span>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-banner-retry">Tentar novamente</button>
      </div>
    `;
    document.getElementById("btn-banner-retry")?.addEventListener("click", () => syncCloud(true));
  } else if (state.bundle.source_mode === "empty") {
    bannerArea.innerHTML = `
      <div class="banner banner-warn">
        <span>Os dados da nuvem ainda não foram publicados no repositório ou você está offline. Você ainda pode usar a <strong>Checagem Ao Vivo</strong> agora mesmo.</span>
        <button type="button" class="btn btn-primary btn-sm" id="btn-banner-live">Ir para Checagem Ao Vivo</button>
      </div>
    `;
    document.getElementById("btn-banner-live")?.addEventListener("click", () => setView("live"));
  } else if (inZone && bestEff != null) {
    bannerArea.innerHTML = `
      <div class="banner banner-success">
        <span><strong>Oportunidade na Zona de Compra:</strong> ${escapeHtml(formatBRL(bestEff))} (teto +10%: ${escapeHtml(formatBRL(thresholds.target_ceiling_brl))}) em <strong>${escapeHtml(ls?.best_store || lastEntry?.best_offer?.store || "loja verificada")}</strong>.</span>
        <button type="button" class="btn btn-emerald btn-sm" id="btn-banner-live-confirm">Confirmar ao vivo</button>
      </div>
    `;
    document.getElementById("btn-banner-live-confirm")?.addEventListener("click", () => {
      setView("live");
      runLiveCheckAction();
    });
  } else {
    bannerArea.innerHTML = "";
  }
}

function renderOverviewView(root) {
  const ls = state.bundle?.latest_status;
  const ph = state.bundle?.price_history;
  const entries = ph?.entries || [];
  const lastEntry = entries.length ? entries[entries.length - 1] : null;
  const thresholds = getMetadata();

  const bestEff = ls?.best_effective_brl ?? lastEntry?.best_effective_brl ?? null;
  const bestStore = ls?.best_store ?? lastEntry?.best_offer?.store ?? "—";
  const bestInst = ls?.best_installment_brl ?? lastEntry?.best_installment_brl ?? null;
  const bestInstStore =
    ls?.best_installment_store ?? lastEntry?.best_installment_offer?.store ?? "—";
  const bestInstDetail =
    ls?.best_installment_detail ??
    (lastEntry?.best_installment_offer?.installments_max
      ? `${lastEntry.best_installment_offer.installments_max}x sem juros`
      : lastEntry?.best_installment_offer?.payment_method || "Cartão de crédito s/ juros");

  const gapBrl =
    ls?.gap_to_ceiling_brl ??
    (bestEff != null ? Number(bestEff) - thresholds.target_ceiling_brl : null);
  const gapPct =
    ls?.gap_to_ceiling_pct ??
    (bestEff != null
      ? ((Number(bestEff) - thresholds.target_ceiling_brl) / thresholds.target_ceiling_brl) * 100
      : null);
  const inZone =
    ls?.in_buy_zone ??
    (bestEff != null && Number(bestEff) <= thresholds.target_ceiling_brl);

  const offers = ls?.offers?.length ? ls.offers : lastEntry?.offers || [];
  const auditLogs = ls?.recent_audit_log || [];

  root.innerHTML = `
    <section class="kpi-grid">
      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Menor Preço Atual (Efetivo)</span>
          <span class="badge ${inZone ? "badge-ok" : "badge-neutral"}">${inZone ? "Na Zona" : "Monitorando"}</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(bestEff))}</div>
        <div class="kpi-sub">${escapeHtml(bestStore)} · ${escapeHtml(formatDateTimeBRT(ls?.latest_timestamp || lastEntry?.timestamp))}</div>
      </article>

      <article class="kpi-card kpi-pref">
        <div class="kpi-head">
          <span class="kpi-label">Melhor Parcelado sem Juros</span>
          <span class="badge badge-pref">Preferência</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(bestInst))}</div>
        <div class="kpi-sub">${escapeHtml(bestInstStore)} · ${escapeHtml(bestInstDetail)}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Menor Histórico</span>
          <span class="badge badge-info">Base 11/11</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(thresholds.historical_low_effective_brl))}</div>
        <div class="kpi-sub">Direto s/ cashback: ${escapeHtml(formatBRL(thresholds.historical_low_direct_brl))}</div>
      </article>

      <article class="kpi-card ${inZone ? "kpi-buyzone" : ""}">
        <div class="kpi-head">
          <span class="kpi-label">Teto de Compra (+10%)</span>
          <span class="badge ${inZone ? "badge-ok" : "badge-warn"}">${inZone ? "DENTRO" : "FORA"}</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(thresholds.target_ceiling_brl))}</div>
        <div class="kpi-sub num">
          ${
            gapBrl != null
              ? `Distância: <strong>${escapeHtml(formatSignedBRL(gapBrl))}</strong> (${escapeHtml(formatSignedPct(gapPct))})`
              : "Aguardando observação"
          }
        </div>
      </article>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Histórico de Preços Auditados</h2>
          <p class="card-subtitle">Passe o mouse ou clique em qualquer ponto para inspecionar loja, parcelamento e cupom</p>
        </div>
        <div class="segmented" role="tablist" aria-label="Filtrar séries do gráfico">
          <button class="seg-btn ${state.overviewSeries === "all" ? "active" : ""}" data-series="all" type="button">Todas</button>
          <button class="seg-btn ${state.overviewSeries === "effective" ? "active" : ""}" data-series="effective" type="button">Efetivo c/ cashback</button>
          <button class="seg-btn ${state.overviewSeries === "installment" ? "active" : ""}" data-series="installment" type="button">Parcelado s/ juros</button>
          <button class="seg-btn ${state.overviewSeries === "direct" ? "active" : ""}" data-series="direct" type="button">Direto s/ cashback</button>
        </div>
      </div>
      <div id="overview-chart-host"></div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Acesso Rápido às 7 Lojas &amp; Agregadores</h2>
          <p class="card-subtitle">Abre diretamente a página do SKU NP960XJG-LG1BR no seu navegador padrão</p>
        </div>
      </div>
      <div class="store-bar">
        ${STORE_QUICK_LINKS.map(
          (s) => `
          <button type="button" class="store-chip btn-open-url" data-url="${escapeHtml(s.url)}">
            <span>${escapeHtml(s.name)}</span>
            <span aria-hidden="true">↗</span>
          </button>
        `
        ).join("")}
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Ofertas Atuais por Loja</h2>
          <p class="card-subtitle">Última coleta auditada na nuvem (${escapeHtml(formatDateTimeBRT(ls?.latest_timestamp || lastEntry?.timestamp))})</p>
        </div>
        <span class="badge badge-neutral">${offers.length} oferta(s) válida(s)</span>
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
                <th class="col-num">Efetivo c/ cashback</th>
                <th class="col-num">Parcelado s/ juros</th>
                <th class="col-num">Direto à vista</th>
                <th>Cupom / Condição</th>
                <th class="col-num">Ação</th>
              </tr>
            </thead>
            <tbody>
              ${offers
                .map((o) => {
                  const eff = o.price_effective_brl ?? o.price_direct_brl;
                  const rowInZone =
                    (eff != null && Number(eff) <= thresholds.target_ceiling_brl) ||
                    (o.price_installment_brl != null &&
                      Number(o.price_installment_brl) <= thresholds.target_ceiling_brl);
                  return `
                  <tr class="${rowInZone ? "row-buyzone" : ""}">
                    <td>
                      <div class="cell-main">${escapeHtml(o.store || "—")}</div>
                      <div class="cell-sub">${escapeHtml(o.source || "")}</div>
                    </td>
                    <td class="col-num">
                      <strong>${escapeHtml(formatBRL(eff))}</strong>
                      ${rowInZone ? '<div><span class="badge badge-ok">Zona</span></div>' : ""}
                    </td>
                    <td class="col-num">
                      <strong>${escapeHtml(formatBRL(o.price_installment_brl))}</strong>
                      ${o.installments_max ? `<div class="cell-sub">${escapeHtml(o.installments_max)}x s/ juros</div>` : ""}
                    </td>
                    <td class="col-num">${escapeHtml(formatBRL(o.price_direct_brl))}</td>
                    <td>
                      <div class="cell-main" style="font-weight:500">${escapeHtml(describeOfferCouponCashback(o))}</div>
                      <div class="cell-sub">${escapeHtml(o.payment_method || "")}</div>
                    </td>
                    <td class="col-num">
                      ${
                        o.url
                          ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(o.url)}">Ver oferta ↗</button>`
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

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Trilha de Auditoria Recente</h2>
          <p class="card-subtitle">Validação automática de SKU, faixa de sanidade (R$ 5.500–R$ 18.000) e fontes independentes</p>
        </div>
      </div>
      ${
        auditLogs.length === 0
          ? `<div class="empty-state">Sem registros de auditoria sincronizados ainda.</div>`
          : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Data / Hora</th>
                <th>Status</th>
                <th class="col-num">Fontes Válidas</th>
                <th class="col-num">Melhor Efetivo</th>
                <th class="col-num">Melhor Parcelado</th>
                <th>Decisão / Notas</th>
              </tr>
            </thead>
            <tbody>
              ${auditLogs
                .slice()
                .reverse()
                .slice(0, 12)
                .map((log) => {
                  const ab = auditBadgeInfo(log.audit_status || log.status);
                  const validCnt = Array.isArray(log.sources_valid)
                    ? log.sources_valid.length
                    : log.sources_valid_count ?? "—";
                  const checkedCnt = Array.isArray(log.sources_checked)
                    ? log.sources_checked.length
                    : log.sources_checked_count ?? "—";
                  return `
                  <tr>
                    <td class="num">${escapeHtml(formatDateTimeBRT(log.timestamp))}</td>
                    <td><span class="badge ${ab.cls}">${escapeHtml(ab.label)}</span></td>
                    <td class="col-num">${escapeHtml(validCnt)} / ${escapeHtml(checkedCnt)}</td>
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
    </section>
  `;

  const chartHost = document.getElementById("overview-chart-host");
  if (chartHost) {
    renderOverviewChart(chartHost, entries, thresholds, state.overviewSeries, null, safeOpenUrl);
  }

  root.querySelectorAll("[data-series]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.overviewSeries = btn.getAttribute("data-series");
      renderCurrentView();
    });
  });

  bindUrlButtons(root);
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
  const winLabel = ws.window?.label || `${formatDateOnly(ws.window?.start_date)} a ${formatDateOnly(ws.window?.end_date)}`;

  root.innerHTML = `
    <section class="kpi-grid">
      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Menor Efetivo (7 Dias)</span>
          <span class="badge ${ex.in_buy_zone ? "badge-ok" : "badge-neutral"}">${escapeHtml(winLabel)}</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(ex.week_min_effective_brl))}</div>
        <div class="kpi-sub">${escapeHtml(ex.week_min_effective_store || "Sem coleta na janela")}${ex.week_min_effective_date ? ` · ${escapeHtml(formatDateOnly(ex.week_min_effective_date))}` : ""}</div>
      </article>

      <article class="kpi-card kpi-pref">
        <div class="kpi-head">
          <span class="kpi-label">Melhor Parcelado (7 Dias)</span>
          <span class="badge badge-pref">Preferência</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(ex.week_min_installment_brl))}</div>
        <div class="kpi-sub">${escapeHtml(ex.week_min_installment_store || "—")} · ${escapeHtml(ex.week_min_installment_detail || "—")}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Média / Máxima Semanal</span>
          <span class="badge badge-info">${escapeHtml(ex.days_with_data ?? 0)}/7 dias</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(ex.week_avg_effective_brl))}</div>
        <div class="kpi-sub">Máxima: ${escapeHtml(formatBRL(ex.week_max_effective_brl))}${ex.delta_vs_prev_week_pct != null ? ` · vs sem. ant.: ${escapeHtml(formatSignedPct(ex.delta_vs_prev_week_pct))}` : ""}</div>
      </article>

      <article class="kpi-card ${ex.in_buy_zone ? "kpi-buyzone" : ""}">
        <div class="kpi-head">
          <span class="kpi-label">Auditoria na Semana</span>
          <span class="badge ${(ex.audit_failed_count || 0) > 0 ? "badge-fail" : (ex.audit_degraded_count || 0) > 0 ? "badge-warn" : "badge-ok"}">${escapeHtml(ex.audit_ok_count ?? 0)} OK / ${escapeHtml(ex.audit_checks_total ?? 0)}</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatSignedPct(ex.gap_to_ceiling_pct))}</div>
        <div class="kpi-sub">Distância ao teto: ${escapeHtml(formatSignedBRL(ex.gap_to_ceiling_brl))} (teto ${escapeHtml(formatBRL(thresholds.target_ceiling_brl))})</div>
      </article>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Evolução Diária — Janela ${escapeHtml(winLabel)}</h2>
          <p class="card-subtitle">Dias sem coleta são exibidos de forma transparente na linha de base (nunca interpolados)</p>
        </div>
      </div>
      <div id="weekly-chart-host"></div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Detalhamento Dia a Dia (Sáb–Sex)</h2>
          <p class="card-subtitle">Atualizado em ${escapeHtml(formatDateTimeBRT(ws.generated_at))}</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Dia</th>
              <th class="col-num">Menor Efetivo</th>
              <th class="col-num">Melhor Parcelado s/ Juros</th>
              <th>Loja / Cupom</th>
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
                    <div class="cell-sub">${d.checks_count ? `${d.checks_count} coleta(s)` : "Sem checagens"}</div>
                  </td>
                  <td class="col-num"><strong>${escapeHtml(formatBRL(d.min_effective_brl))}</strong></td>
                  <td class="col-num">
                    <strong>${escapeHtml(formatBRL(d.min_installment_brl))}</strong>
                    ${d.installment_detail ? `<div class="cell-sub">${escapeHtml(d.installment_detail)}</div>` : ""}
                  </td>
                  <td>
                    <div class="cell-main" style="font-weight:500">${escapeHtml(d.best_store || "—")}</div>
                    <div class="cell-sub">${escapeHtml(d.coupon_cashback || "")}</div>
                  </td>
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
    renderWeeklyDailyChart(chartHost, days, thresholds, safeOpenUrl);
  }
  bindUrlButtons(root);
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

  const q = state.launchSearch.trim().toLowerCase();
  const filteredWeeks = weeks.filter((w) => {
    if (state.launchProvenanceFilter !== "all") {
      const p = String(w.provenance || "").toLowerCase();
      if (state.launchProvenanceFilter === "coleta" && !p.includes("coleta")) return false;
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

  root.innerHTML = `
    <section class="kpi-grid">
      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Semanas Desde o Lançamento</span>
          <span class="badge badge-info">Desde 26/08/2026</span>
        </div>
        <div class="kpi-value">${weeks.length} semanas</div>
        <div class="kpi-sub">${withDataCount} com registro verificado · ${weeks.length - withDataCount} sem registro público</div>
      </article>

      <article class="kpi-card kpi-buyzone">
        <div class="kpi-head">
          <span class="kpi-label">Semanas na Zona de Compra</span>
          <span class="badge badge-ok">≤ ${escapeHtml(formatBRL(thresholds.target_ceiling_brl))}</span>
        </div>
        <div class="kpi-value">${buyZoneWeeks} semana(s)</div>
        <div class="kpi-sub">Piso histórico efetivo: ${escapeHtml(formatBRL(thresholds.historical_low_effective_brl))}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Preço de Lançamento (S1)</span>
          <span class="badge badge-neutral">26/08/2026</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(weeks[0]?.min_effective_brl))}</div>
        <div class="kpi-sub">Parcelado lançamento: ${escapeHtml(formatBRL(weeks[0]?.min_installment_brl))}</div>
      </article>

      <article class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">Semana Mais Recente (S${escapeHtml(weeks[weeks.length - 1]?.week_number)})</span>
          <span class="badge badge-neutral">${escapeHtml(weeks[weeks.length - 1]?.week_label || "")}</span>
        </div>
        <div class="kpi-value">${escapeHtml(formatBRL(weeks[weeks.length - 1]?.min_effective_brl))}</div>
        <div class="kpi-sub">${escapeHtml(weeks[weeks.length - 1]?.best_store || "Sem registro")}</div>
      </article>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Curva Semanal Completa Desde o Lançamento</h2>
          <p class="card-subtitle">Cada semana de segunda a domingo desde S1 (24/08–30/08/2026) até hoje</p>
        </div>
      </div>
      <div id="launch-chart-host"></div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Tabela Completa de Semanas</h2>
          <p class="card-subtitle">Exibindo ${filteredWeeks.length} de ${weeks.length} semanas</p>
        </div>
      </div>
      <div class="toolbar">
        <input
          id="launch-search-input"
          class="input search-input"
          type="search"
          placeholder="Filtrar por semana, loja, cupom ou nota..."
          value="${escapeHtml(state.launchSearch)}"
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
          <tbody>
            ${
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
                          <div class="cell-sub">${escapeHtml(w.coupon_cashback || "")}</div>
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
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </section>
  `;

  const chartHost = document.getElementById("launch-chart-host");
  if (chartHost) {
    renderSinceLaunchChart(chartHost, weeks, thresholds, safeOpenUrl);
  }

  document.getElementById("launch-search-input")?.addEventListener("input", (ev) => {
    state.launchSearch = ev.target.value;
    renderCurrentView();
    const inp = document.getElementById("launch-search-input");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  document.getElementById("launch-prov-filter")?.addEventListener("change", (ev) => {
    state.launchProvenanceFilter = ev.target.value;
    renderCurrentView();
  });

  bindUrlButtons(root);
}

function renderLiveView(root) {
  const thresholds = getMetadata();
  const r = state.liveReport;

  root.innerHTML = `
    <section class="card">
      <div class="live-hero">
        <div>
          <h2 class="card-title">Verificação Direta em Tempo Real</h2>
          <p class="card-subtitle">
            Consulta simultânea (timeout 12s/fonte) usando seu IP residencial em Qual Notebook Comprar, Bench Promos e API VTEX da Samsung Shop Brasil, com filtro estrito para o SKU <strong>NP960XJG-LG1BR</strong> (faixa R$ 5.500–R$ 18.000).
          </p>
        </div>
        <button id="btn-run-live-now" class="btn btn-primary btn-lg" type="button" ${state.liveChecking ? "disabled" : ""}>
          ${state.liveChecking ? '<span class="spinner"></span> Consultando 3 fontes...' : "Checar ao vivo agora"}
        </button>
      </div>
    </section>

    ${
      r
        ? `
      <section class="kpi-grid">
        <article class="kpi-card">
          <div class="kpi-head">
            <span class="kpi-label">Menor Preço à Vista (Ao Vivo)</span>
            <span class="badge badge-info">${r.sources_ok}/${r.sources_total} fontes OK</span>
          </div>
          <div class="kpi-value">${escapeHtml(formatBRL(r.best_cash_brl))}</div>
          <div class="kpi-sub">${escapeHtml(r.best_cash_store || "Nenhuma oferta válida")}</div>
        </article>

        <article class="kpi-card kpi-pref">
          <div class="kpi-head">
            <span class="kpi-label">Melhor Parcelado s/ Juros</span>
            <span class="badge badge-pref">Preferência</span>
          </div>
          <div class="kpi-value">${escapeHtml(formatBRL(r.best_installment_brl))}</div>
          <div class="kpi-sub">${escapeHtml(r.best_installment_store || "—")}${r.best_installment_detail ? ` · ${escapeHtml(r.best_installment_detail)}` : ""}</div>
        </article>

        <article class="kpi-card ${r.in_buy_zone ? "kpi-buyzone" : ""}">
          <div class="kpi-head">
            <span class="kpi-label">Comparação vs Teto (+10%)</span>
            <span class="badge ${r.in_buy_zone ? "badge-ok" : "badge-warn"}">${r.in_buy_zone ? "NA ZONA DE COMPRA" : "ACIMA DO TETO"}</span>
          </div>
          <div class="kpi-value">${escapeHtml(formatBRL(r.target_ceiling_brl))}</div>
          <div class="kpi-sub num">${
            r.gap_to_ceiling_brl != null
              ? `${escapeHtml(formatSignedBRL(r.gap_to_ceiling_brl))} (${escapeHtml(formatSignedPct(r.gap_to_ceiling_pct))})`
              : "Sem preço válido para comparar"
          }</div>
        </article>

        <article class="kpi-card">
          <div class="kpi-head">
            <span class="kpi-label">Executado em</span>
            <span class="badge badge-neutral">IP Local</span>
          </div>
          <div class="kpi-value" style="font-size:18px">${escapeHtml(formatTimeShortBRT(r.checked_at_iso))}</div>
          <div class="kpi-sub">${escapeHtml(formatDateTimeBRT(r.checked_at_iso))}</div>
        </article>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Status por Fonte</h2>
            <p class="card-subtitle">Diagnóstico individual de conectividade, latência e ofertas extraídas</p>
          </div>
        </div>
        <div class="source-grid">
          ${r.sources
            .map((src) => {
              const sb = liveStatusBadgeInfo(src.status);
              return `
              <article class="source-card">
                <div class="source-card-head">
                  <span class="source-name">${escapeHtml(src.source_name)}</span>
                  <span class="badge ${sb.cls}">${escapeHtml(sb.label)}</span>
                </div>
                <div class="source-meta">${escapeHtml(src.message)}</div>
                <div class="source-meta num">
                  Latência: ${escapeHtml(src.elapsed_ms)} ms${src.http_status ? ` · HTTP ${src.http_status}` : ""}${src.last_updated_text ? ` · Atualizado: ${escapeHtml(src.last_updated_text)}` : ""}
                </div>
                <div style="margin-top:auto;padding-top:6px">
                  <button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(src.source_url)}">Abrir fonte ↗</button>
                </div>
              </article>
            `;
            })
            .join("")}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Ofertas Encontradas Ao Vivo</h2>
            <p class="card-subtitle">Validadas contra SKU NP960XJG-LG1BR e faixa de auditoria</p>
          </div>
          <span class="badge badge-neutral">${r.all_offers.length} resultado(s)</span>
        </div>
        ${
          r.all_offers.length === 0
            ? `<div class="empty-state">Nenhuma oferta válida retornada nesta rodada. Você pode abrir as lojas diretamente abaixo.</div>`
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Loja / Fonte</th>
                  <th class="col-num">À Vista / Pix</th>
                  <th class="col-num">Parcelado s/ Juros</th>
                  <th>Cupom / Condição</th>
                  <th>Estoque</th>
                  <th class="col-num">Ação</th>
                </tr>
              </thead>
              <tbody>
                ${r.all_offers
                  .map(
                    (o) => `
                  <tr class="${o.in_buy_zone ? "row-buyzone" : ""}">
                    <td>
                      <div class="cell-main">${escapeHtml(o.store)}</div>
                      <div class="cell-sub">${escapeHtml(o.source)}</div>
                    </td>
                    <td class="col-num">
                      <strong>${escapeHtml(formatBRL(o.price_cash_brl))}</strong>
                      ${o.in_buy_zone ? '<div><span class="badge badge-ok">Zona</span></div>' : ""}
                    </td>
                    <td class="col-num">
                      <strong>${escapeHtml(formatBRL(o.price_installment_brl))}</strong>
                      ${o.installment_detail ? `<div class="cell-sub">${escapeHtml(o.installment_detail)}</div>` : ""}
                    </td>
                    <td>
                      <div class="cell-main" style="font-weight:500">${o.coupon ? `Cupom ${escapeHtml(o.coupon)}` : "—"}</div>
                      <div class="cell-sub">${escapeHtml(o.payment_summary)}</div>
                    </td>
                    <td><span class="badge ${o.in_stock ? "badge-ok" : "badge-fail"}">${o.in_stock ? "Em estoque" : "Indisponível"}</span></td>
                    <td class="col-num">
                      <button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(o.url)}">Ver loja ↗</button>
                    </td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `
        }
      </section>
    `
        : `
      <section class="card">
        <div class="empty-state">
          Clique em <strong>"Checar ao vivo agora"</strong> para consultar as 3 fontes em paralelo e comparar instantaneamente com o teto de compra (${escapeHtml(formatBRL(thresholds.target_ceiling_brl))}).
        </div>
      </section>
    `
    }

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Abrir Lojas Diretamente no Navegador</h2>
          <p class="card-subtitle">Atalhos diretos para conferência manual e cupons no carrinho</p>
        </div>
      </div>
      <div class="store-bar">
        ${STORE_QUICK_LINKS.map(
          (s) => `
          <button type="button" class="store-chip btn-open-url" data-url="${escapeHtml(s.url)}">
            <span>${escapeHtml(s.name)}</span>
            <span aria-hidden="true">↗</span>
          </button>
        `
        ).join("")}
      </div>
    </section>
  `;

  document.getElementById("btn-run-live-now")?.addEventListener("click", runLiveCheckAction);
  bindUrlButtons(root);
}

function renderSettingsView(root) {
  const s = state.settings;
  const upd = state.updateResult;

  root.innerHTML = `
    <div class="settings-stack">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Comportamento no Windows</h2>
            <p class="card-subtitle">Preferências salvas localmente na pasta do usuário</p>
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
            <div class="setting-desc">Dispara um alerta nativo sem duplicatas quando a sincronização silenciosa detectar oferta dentro do teto.</div>
          </div>
          <div style="display:flex;align-items:center;gap:12px">
            <button id="btn-test-notif" type="button" class="btn btn-secondary btn-sm">Testar notificação do Windows</button>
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
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Versão &amp; Atualizações</h2>
            <p class="card-subtitle">Monitor nativo Tauri v2 + WebView2 · Sem dados pessoais ou credenciais no aplicativo</p>
          </div>
          <span class="badge badge-info">v${escapeHtml(state.appInfo.version)}</span>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-title">Book6 Pro 16" Monitor (SKU ${escapeHtml(state.appInfo.sku)})</div>
            <div class="setting-desc">
              ${
                upd
                  ? escapeHtml(upd.message)
                  : "Verifica automaticamente novas releases Windows (.exe / .msi) no GitHub."
              }
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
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

  bindUrlButtons(root);
}

function bindUrlButtons(root) {
  root.querySelectorAll(".btn-open-url").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = btn.getAttribute("data-url");
      if (url) safeOpenUrl(url);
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
  if (!VIEW_META[viewName]) return;
  state.activeView = viewName;
  renderCurrentView();
}

async function syncCloud(manual = false) {
  if (state.syncing) return;
  state.syncing = true;
  updateChrome();
  try {
    state.bundle = await fetchCloudData();
    if (manual) {
      if (state.bundle.source_mode === "cloud") {
        showToast("Dados sincronizados com a nuvem.", "success");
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
    showToast(
      `Checagem ao vivo concluída (${state.liveReport.sources_ok}/${state.liveReport.sources_total} fontes OK).`,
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
  // Navigation handlers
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
    });
  });

  mediaDark.addEventListener("change", () => {
    if (state.settings.theme === "system") {
      applyTheme("system");
    }
  });

  // Load persisted settings & app metadata
  try {
    const [loadedSettings, info] = await Promise.all([getSettings(), getAppInfo()]);
    state.settings = { ...state.settings, ...loadedSettings };
    state.appInfo = { ...state.appInfo, ...info };
  } catch {
    // defaults already initialized
  }

  applyTheme(state.settings.theme || "system");
  renderCurrentView();

  // Subscribe to native Tauri tray/background events
  await listenEvent("cloud-data-updated", (bundle) => {
    if (bundle) {
      state.bundle = bundle;
      renderCurrentView();
      showToast("Sincronização em segundo plano atualizada.", "info");
    }
  });

  await listenEvent("tray-check-live", () => {
    setView("live");
    runLiveCheckAction();
  });

  // Initial cloud sync
  await syncCloud(false);
}

bootstrap();
