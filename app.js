import {
  checkAppUpdate,
  copyToClipboard,
  fetchCloudData,
  getAppInfo,
  getLastLiveCheck,
  getNativeNotificationStatus,
  getSettings,
  isAndroidBrowser,
  isAndroidNative,
  isIosDevice,
  isStandalonePwa,
  notifyAndroidPullRefreshDone,
  openExternalUrl,
  requestNativeNotificationPermission,
  runLiveCheck,
  saveSettings,
  setNativePullRefreshEnabled,
  syncNativeTheme,
  triggerNativeTestNotification,
} from "./bridge.js";
import { renderLaunchMobileChart, renderWeeklyMobileChart } from "./charts.js";
import {
  APP_VERSION,
  DEFAULT_CEILING,
  DEFAULT_HISTORICAL_LOW,
  DEFAULT_HISTORICAL_LOW_DIRECT,
  RELEASES_PAGE_URL,
  REPO_URL,
  STORE_QUICK_LINKS,
  auditBadgeInfo,
  computeGaugePercent,
  escapeHtml,
  extractCopyableCoupon,
  formatBRL,
  formatDateTimeBRT,
  formatRelativeAge,
  formatSignedBRL,
  formatSignedPct,
  formatTimeShortBRT,
  isCouponCodeInteractive,
  liveStatusBadgeInfo,
  provenanceBadgeInfo,
} from "./format.js";

const VALID_TABS = new Set(["hoje", "semana", "historico", "aovivo"]);

const state = {
  activeTab: "hoje",
  bundle: null,
  settings: getSettings(),
  appInfo: getAppInfo(),
  syncing: false,
  liveChecking: false,
  liveReport: null,
  liveSort: "effective", // "effective" | "installment" | "raw"
  launchSeries: "all", // "all" | "effective" | "installment" | "direct"
  launchFilter: "all", // "all" | "buyzone" | "own"
  settingsOpen: false,
  updateChecking: false,
  updateResult: null,
  deferredInstallPrompt: null,
  dismissedInstallTip: false,
  dismissedBanner: false,
};

try {
  state.dismissedInstallTip = localStorage.getItem("book6pro_dismiss_install_tip") === "1";
} catch {
  // ignore
}

const mediaDark = window.matchMedia("(prefers-color-scheme: dark)");

function getEffectiveTheme(choice) {
  if (choice === "dark") return "dark";
  if (choice === "light") return "light";
  return mediaDark.matches ? "dark" : "light";
}

function applyTheme(choice) {
  const effective = getEffectiveTheme(choice);
  document.documentElement.setAttribute("data-theme", effective);
  const metaTheme = document.getElementById("meta-theme-color");
  if (metaTheme) {
    metaTheme.setAttribute("content", effective === "dark" ? "#090C11" : "#F5F6F8");
  }
  const sun = document.getElementById("icon-theme-sun");
  const moon = document.getElementById("icon-theme-moon");
  if (sun && moon) {
    sun.style.display = effective === "dark" ? "block" : "none";
    moon.style.display = effective === "dark" ? "none" : "block";
  }
  syncNativeTheme(effective);
}

function showToast(message, kind = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function getMetadata() {
  const ls = state.bundle?.latest_status || {};
  const phMeta = state.bundle?.price_history?.metadata || {};
  const ws = state.bundle?.weekly_summary || {};
  return {
    historical_low_effective_brl:
      Number(ls.historical_low_effective_brl) ||
      Number(phMeta.historical_low_effective_brl) ||
      Number(ws.historical_low_effective_brl) ||
      DEFAULT_HISTORICAL_LOW,
    historical_low_direct_brl:
      Number(ls.historical_low_direct_brl) ||
      Number(phMeta.historical_low_direct_brl) ||
      Number(ws.historical_low_direct_brl) ||
      DEFAULT_HISTORICAL_LOW_DIRECT,
    historical_low_effective_note:
      ls.historical_low_effective_note ||
      phMeta.historical_low_effective_note ||
      "Inter Shop 21% cashback (11/11 e Black Friday)",
    target_ceiling_brl:
      Number(ls.target_ceiling_brl) ||
      Number(phMeta.target_ceiling_brl) ||
      Number(ws.target_ceiling_brl) ||
      DEFAULT_CEILING,
    margin_pct: Number(ls.margin_pct ?? phMeta.margin_pct ?? 0.1),
  };
}

function updateHeaderStatus() {
  const dot = document.getElementById("header-sync-dot");
  const refreshBtn = document.getElementById("btn-header-refresh");
  if (refreshBtn) {
    refreshBtn.classList.toggle("spinning", state.syncing);
    refreshBtn.disabled = state.syncing;
  }
  if (!dot) return;
  if (state.syncing) {
    dot.className = "sync-dot syncing";
    dot.title = "Sincronizando dados...";
    return;
  }
  const mode = state.bundle?.source_mode;
  const audit = state.bundle?.latest_status?.latest_audit_status;
  if (mode === "cloud" && audit === "OK") {
    dot.className = "sync-dot ok";
    dot.title = "Nuvem sincronizada · Auditoria OK";
  } else if (mode === "partial" || mode === "cache" || audit === "DEGRADED") {
    dot.className = "sync-dot warn";
    dot.title = "Modo parcial/offline ou auditoria degradada";
  } else {
    dot.className = "sync-dot";
    dot.title = "Aguardando sincronização";
  }
}

function renderBanner() {
  const slot = document.getElementById("banner-slot");
  if (!slot) return;
  if (state.dismissedBanner || !state.bundle) {
    slot.innerHTML = "";
    return;
  }

  const mode = state.bundle.source_mode;
  if (mode === "cache" || mode === "partial") {
    const msg =
      mode === "cache"
        ? "Modo offline: exibindo última cópia salva no aparelho."
        : "Sincronização parcial: parte dos dados veio do cache local.";
    slot.innerHTML = `
      <div class="banner banner-warn">
        <span>${escapeHtml(msg)}</span>
        <div class="banner-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-banner-retry">Atualizar</button>
        </div>
      </div>
    `;
    document.getElementById("btn-banner-retry")?.addEventListener("click", () => syncCloud(true));
    return;
  }

  if (mode === "empty") {
    slot.innerHTML = `
      <div class="banner banner-warn">
        <span>Sem conexão para baixar os dados da nuvem.</span>
        <div class="banner-actions">
          <button type="button" class="btn btn-primary btn-sm" id="btn-banner-retry">Tentar</button>
        </div>
      </div>
    `;
    document.getElementById("btn-banner-retry")?.addEventListener("click", () => syncCloud(true));
    return;
  }

  if (state.bundle.latest_status?.is_stale_snapshot) {
    slot.innerHTML = `
      <div class="banner banner-warn">
        <span>Última checagem agendada teve falha; exibindo o último snapshot válido.</span>
      </div>
    `;
    return;
  }

  // Helpful, non-intrusive install hint for iOS Safari users (once)
  if (!isAndroidNative() && !isStandalonePwa() && !state.dismissedInstallTip && isIosDevice()) {
    slot.innerHTML = `
      <div class="banner banner-info">
        <span><strong>Instale no iPhone:</strong> toque em Compartilhar ↑ → <em>Adicionar à Tela de Início</em>.</span>
        <div class="banner-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-dismiss-tip">OK</button>
        </div>
      </div>
    `;
    document.getElementById("btn-dismiss-tip")?.addEventListener("click", () => {
      state.dismissedInstallTip = true;
      try {
        localStorage.setItem("book6pro_dismiss_install_tip", "1");
      } catch {
        // ignore
      }
      renderBanner();
    });
    return;
  }

  slot.innerHTML = "";
}

function couponChipHtml(couponStr) {
  if (!couponStr) return "";
  const copyVal = extractCopyableCoupon(couponStr);
  if (isCouponCodeInteractive(couponStr) && copyVal) {
    return `
      <button type="button" class="coupon-pill" data-copy-coupon="${escapeHtml(copyVal)}" aria-label="Copiar cupom ${escapeHtml(copyVal)}">
        <span>${escapeHtml(copyVal)}</span>
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 5.5V3.8A1.3 1.3 0 0 0 9.2 2.5H3.8A1.3 1.3 0 0 0 2.5 3.8v5.4a1.3 1.3 0 0 0 1.3 1.3h1.7" />
        </svg>
      </button>
    `;
  }
  return `<span class="coupon-note-pill">${escapeHtml(couponStr)}</span>`;
}

function wireCommonInteractive(root) {
  root.querySelectorAll("[data-copy-coupon]").forEach((btn) => {
    btn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const code = btn.getAttribute("data-copy-coupon");
      const ok = await copyToClipboard(code);
      if (ok) {
        btn.classList.add("copied");
        const prev = btn.innerHTML;
        btn.innerHTML = `<span>✓ Copiado</span>`;
        showToast(`Cupom ${code} copiado!`, "ok");
        setTimeout(() => {
          btn.classList.remove("copied");
          btn.innerHTML = prev;
        }, 1800);
      } else {
        showToast("Não foi possível copiar o cupom.", "error");
      }
    });
  });

  root.querySelectorAll("[data-open-url]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      ev.preventDefault();
      const url = el.getAttribute("data-open-url");
      if (url) openExternalUrl(url);
    });
  });
}

function renderHojeTab(root) {
  const ls = state.bundle?.latest_status;
  const ph = state.bundle?.price_history;
  const entries = ph?.entries || [];
  const lastEntry = entries.length ? entries[entries.length - 1] : null;
  const meta = getMetadata();

  if (!ls && !lastEntry) {
    root.innerHTML = `
      <div class="card">
        <div class="skeleton" style="height:20px;width:44%;margin-bottom:12px"></div>
        <div class="skeleton" style="height:36px;width:68%;margin-bottom:14px"></div>
        <div class="skeleton" style="height:12px;width:100%"></div>
      </div>
      <div class="dual-grid">
        <div class="skeleton" style="height:92px"></div>
        <div class="skeleton" style="height:92px"></div>
      </div>
      <div class="skeleton" style="height:120px"></div>
    `;
    return;
  }

  const bestEff = ls?.best_effective_brl ?? lastEntry?.best_effective_brl ?? null;
  const bestStore = ls?.best_store ?? lastEntry?.best_offer?.store ?? "—";
  const bestInst = ls?.best_installment_brl ?? lastEntry?.best_installment_brl ?? null;
  const bestInstStore =
    ls?.best_installment_store ?? lastEntry?.best_installment_offer?.store ?? "—";
  const bestInstDetail =
    ls?.best_installment_detail ??
    (lastEntry?.best_installment_offer?.installments_max
      ? `${lastEntry.best_installment_offer.installments_max}x sem juros`
      : "—");

  const bestForZone =
    bestEff != null && bestInst != null
      ? Math.min(Number(bestEff), Number(bestInst))
      : bestEff != null
        ? Number(bestEff)
        : bestInst != null
          ? Number(bestInst)
          : null;

  const inZone =
    ls?.in_buy_zone ??
    (bestForZone != null && bestForZone <= meta.target_ceiling_brl + 0.001);

  const gapBrl =
    ls?.gap_to_ceiling_brl ??
    (bestForZone != null ? bestForZone - meta.target_ceiling_brl : null);
  const gapPct =
    ls?.gap_to_ceiling_pct ??
    (gapBrl != null ? (gapBrl / meta.target_ceiling_brl) * 100 : null);

  const gaugePos = computeGaugePercent(
    bestForZone,
    meta.historical_low_effective_brl,
    meta.target_ceiling_brl
  );

  const offers = ls?.offers || lastEntry?.offers || [];
  const bestOffer = offers.length ? offers[0] : lastEntry?.best_offer || null;

  const latestTs = ls?.offers_timestamp || ls?.latest_timestamp || lastEntry?.timestamp;
  const relAge = formatRelativeAge(latestTs);
  const auditInfo = auditBadgeInfo(ls?.latest_audit_status || lastEntry?.audit?.status);

  const storesCount =
    ls?.stores_valid_count ??
    (Array.isArray(ls?.stores_valid) ? ls.stores_valid.length : null) ??
    new Set(offers.map((o) => o.store)).size;

  const sourcesValid = Array.isArray(ls?.sources_valid)
    ? ls.sources_valid
    : ls?.recent_audit_log?.[0]?.sources_valid || [];
  const sourcesChecked = Array.isArray(ls?.sources_checked)
    ? ls.sources_checked
    : ls?.recent_audit_log?.[0]?.sources_checked || [];

  const useInstHero =
    bestInst != null && (bestEff == null || Number(bestInst) < Number(bestEff));
  const heroPrice = useInstHero ? bestInst : bestEff;
  const heroStore = useInstHero ? bestInstStore : bestStore;

  root.innerHTML = `
    <!-- Buy Zone Hero Card -->
    <section class="card hero-card ${inZone ? "in-zone" : ""}">
      <div class="hero-top">
        <span class="hero-kicker">${
          inZone
            ? useInstHero
              ? "ZONA DE COMPRA (PARCELADO)"
              : "ZONA DE COMPRA ATIVA"
            : useInstHero
              ? "MENOR PARCELADO ATUAL"
              : "MENOR EFETIVO ATUAL"
        }</span>
        <span class="badge ${auditInfo.cls}">${escapeHtml(auditInfo.label)}${relAge ? ` · ${escapeHtml(relAge)}` : ""}</span>
      </div>

      <div class="hero-price-row">
        <div class="hero-price num">${escapeHtml(formatBRL(heroPrice))}</div>
        ${
          gapPct != null
            ? `<span class="hero-gap-pill num ${inZone ? "under" : "over"}">${
                inZone
                  ? `Na Zona (${escapeHtml(formatSignedPct(gapPct))})`
                  : `${escapeHtml(formatSignedPct(gapPct))} do teto`
              }</span>`
            : ""
        }
      </div>

      <div class="hero-store-line">
        <span>em <strong>${escapeHtml(heroStore)}</strong></span>
        ${!useInstHero && bestOffer?.coupon ? couponChipHtml(bestOffer.coupon) : ""}
      </div>

      <!-- Visual Proximity Gauge Bar -->
      <div class="gauge-block">
        <div class="gauge-track" role="img" aria-label="Indicador de distância ao teto da Zona de Compra">
          <div class="gauge-buyzone"></div>
          <div class="gauge-ceiling-tick" title="Teto +10%"></div>
          <div class="gauge-marker ${inZone ? "in-zone" : ""}" style="left:${gaugePos.toFixed(1)}%"></div>
        </div>
        <div class="gauge-labels">
          <div>
            Recorde
            <strong class="num">${escapeHtml(formatBRL(meta.historical_low_effective_brl))}</strong>
          </div>
          <div class="lbl-center">
            Teto (+10%)
            <strong class="num">${escapeHtml(formatBRL(meta.target_ceiling_brl))}</strong>
          </div>
          <div class="lbl-right">
            Distância
            <strong class="num">${escapeHtml(formatSignedBRL(gapBrl))}</strong>
          </div>
        </div>
      </div>

      ${
        bestOffer?.url
          ? `<div style="margin-top:12px;display:flex;gap:8px">
              <button type="button" class="btn ${inZone ? "btn-emerald" : "btn-primary"} btn-full" data-open-url="${escapeHtml(bestOffer.url)}">
                Abrir melhor oferta ↗
              </button>
              ${
                isAndroidNative()
                  ? `<button type="button" class="btn btn-secondary" id="btn-hoje-go-live" title="Checar ao vivo">Ao vivo</button>`
                  : ""
              }
            </div>`
          : ""
      }
    </section>

    <!-- Dual Highlight Cards: Parcelado (Preferência) vs Recorde Histórico -->
    <section class="dual-grid">
      <article class="mini-kpi accent-top">
        <span class="mini-kpi-label">Parcelado s/ Juros</span>
        <strong class="mini-kpi-value num">${escapeHtml(formatBRL(bestInst))}</strong>
        <span class="mini-kpi-sub">${escapeHtml(bestInstDetail)} · ${escapeHtml(bestInstStore)}</span>
      </article>

      <article class="mini-kpi emerald-top">
        <span class="mini-kpi-label">Menor Histórico</span>
        <strong class="mini-kpi-value num">${escapeHtml(formatBRL(meta.historical_low_effective_brl))}</strong>
        <span class="mini-kpi-sub">${escapeHtml(meta.historical_low_effective_note)}</span>
      </article>
    </section>

    <!-- Store Offers List -->
    <div class="section-head">
      <h2 class="section-title">Ofertas verificadas</h2>
      <span class="section-meta">${escapeHtml(offers.length)} ${offers.length === 1 ? "oferta" : "ofertas"} · ${escapeHtml(storesCount)} ${storesCount === 1 ? "loja" : "lojas"}</span>
    </div>

    <section class="offer-list">
      ${
        offers.length
          ? offers
              .map((o, idx) => {
                const eff = o.price_effective_brl ?? o.price_direct_brl;
                const inst = o.price_installment_brl;
                const isBest = idx === 0;
                const offerInZone =
                  (eff != null && Number(eff) <= meta.target_ceiling_brl) ||
                  (inst != null && Number(inst) <= meta.target_ceiling_brl);
                const hasCashback = o.cashback_pct && Number(o.cashback_pct) > 0;
                return `
                  <article class="offer-card ${offerInZone ? "in-zone-offer" : isBest ? "best-offer" : ""} ${o.in_stock === false ? "out-of-stock" : ""}">
                    <div class="offer-head">
                      <div class="offer-store-wrap">
                        <div class="offer-store">${escapeHtml(o.store)}</div>
                        <div class="offer-badges">
                          ${offerInZone ? `<span class="badge badge-ok">Zona de Compra</span>` : ""}
                          ${isBest && !offerInZone ? `<span class="badge badge-info">Menor efetivo</span>` : ""}
                          ${
                            o.installments_max && inst
                              ? `<span class="badge badge-neutral num">${escapeHtml(o.installments_max)}x s/ juros</span>`
                              : ""
                          }
                          ${
                            hasCashback
                              ? `<span class="badge badge-ok num">${escapeHtml(o.cashback_pct)}% cashback${
                                  o.cashback_brl ? ` (-${escapeHtml(formatBRL(o.cashback_brl))})` : ""
                                }</span>`
                              : ""
                          }
                        </div>
                      </div>
                      <div class="offer-price-col">
                        <div class="offer-price-main num">${escapeHtml(formatBRL(eff))}</div>
                        ${
                          inst && Math.abs(Number(inst) - Number(eff || 0)) > 1
                            ? `<div class="offer-price-sub num">Parc. ${escapeHtml(formatBRL(inst))}</div>`
                            : ""
                        }
                      </div>
                    </div>

                    ${o.payment_method ? `<div class="offer-payment">${escapeHtml(o.payment_method)}</div>` : ""}

                    <div class="offer-footer">
                      <div class="offer-chips">
                        ${couponChipHtml(o.coupon)}
                        ${!o.coupon ? `<span class="section-meta">Fonte: ${escapeHtml(o.source || o.store)}</span>` : ""}
                      </div>
                      ${
                        o.url
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-open-url="${escapeHtml(o.url)}">Abrir loja ↗</button>`
                          : ""
                      }
                    </div>
                  </article>
                `;
              })
              .join("")
          : `<div class="card empty-state">Nenhuma oferta ativa registrada neste snapshot.</div>`
      }
    </section>

    <!-- Collapsible Audit Freshness Card -->
    <details class="audit-card">
      <summary>
        <span>Auditoria · ${escapeHtml(formatTimeShortBRT(latestTs))} BRT</span>
        <span class="badge ${auditInfo.cls}">${escapeHtml(storesCount)} lojas válidas ▾</span>
      </summary>
      <div class="audit-details-body">
        <div><strong>Última verificação:</strong> ${escapeHtml(formatDateTimeBRT(latestTs))}</div>
        <div><strong>Sincronização local:</strong> ${escapeHtml(formatDateTimeBRT(state.bundle?.synced_at_iso))}</div>
        ${
          sourcesValid.length
            ? `<div><strong>Canais válidos (${sourcesValid.length}/${sourcesChecked.length || sourcesValid.length}):</strong> ${escapeHtml(sourcesValid.join(", "))}</div>`
            : ""
        }
        ${
          ls?.recent_audit_log?.[0]?.notes
            ? `<div>${escapeHtml(ls.recent_audit_log[0].notes)}</div>`
            : ""
        }
        <div><strong>Agenda automática:</strong> 10h e 18h BRT diariamente · Resumo semanal sextas às 11h BRT.</div>
      </div>
    </details>
  `;

  wireCommonInteractive(root);
  document.getElementById("btn-hoje-go-live")?.addEventListener("click", () => {
    setTab("aovivo");
    triggerLiveCheck();
  });
}

function renderSemanaTab(root) {
  const ws = state.bundle?.weekly_summary;
  const meta = getMetadata();

  if (!ws) {
    root.innerHTML = `<div class="card empty-state">Resumo semanal ainda não carregado. Puxe para atualizar.</div>`;
    return;
  }

  const exec = ws.executive_summary || {};
  const days = ws.last_7_days || [];
  const winLabel = ws.window?.label || "Últimos 7 dias";
  const auditOk = exec.audit_ok_count ?? 0;
  const auditTotal = exec.audit_checks_total ?? 0;
  const auditFailed = exec.audit_failed_count ?? 0;

  root.innerHTML = `
    <div class="section-head">
      <h2 class="section-title">Janela de 7 Dias</h2>
      <span class="section-meta">${escapeHtml(winLabel)}</span>
    </div>

    <section class="dual-grid">
      <article class="mini-kpi emerald-top">
        <span class="mini-kpi-label">Mínima da Semana</span>
        <strong class="mini-kpi-value num">${escapeHtml(formatBRL(exec.week_min_effective_brl))}</strong>
        <span class="mini-kpi-sub">${escapeHtml(exec.week_min_effective_store || "—")}</span>
      </article>

      <article class="mini-kpi accent-top">
        <span class="mini-kpi-label">Melhor Parcelado 7d</span>
        <strong class="mini-kpi-value num">${escapeHtml(formatBRL(exec.week_min_installment_brl))}</strong>
        <span class="mini-kpi-sub">${escapeHtml(exec.week_min_installment_detail || exec.week_min_installment_store || "—")}</span>
      </article>

      <article class="mini-kpi">
        <span class="mini-kpi-label">Vs. Semana Anterior</span>
        <strong class="mini-kpi-value num" style="color:${Number(exec.delta_vs_prev_week_brl || 0) <= 0 ? "var(--emerald)" : "var(--amber)"}">${escapeHtml(formatSignedPct(exec.delta_vs_prev_week_pct))}</strong>
        <span class="mini-kpi-sub num">${escapeHtml(formatSignedBRL(exec.delta_vs_prev_week_brl))} (ant.: ${escapeHtml(formatBRL(exec.prev_week_min_effective_brl))})</span>
      </article>

      <article class="mini-kpi">
        <span class="mini-kpi-label">Auditoria na Semana</span>
        <strong class="mini-kpi-value num">${escapeHtml(auditOk)}/${escapeHtml(auditTotal)} OK</strong>
        <span class="mini-kpi-sub">${auditFailed > 0 ? `${auditFailed} falha(s) registrada(s)` : `${exec.days_with_data ?? days.length}/7 dias com dados`}</span>
      </article>
    </section>

    <section class="card chart-card" id="weekly-chart-box"></section>

    <div class="section-head">
      <h2 class="section-title">Dia a Dia</h2>
      <span class="section-meta">${escapeHtml(days.length)} dias</span>
    </div>

    <section class="timeline-list">
      ${[...days]
        .reverse()
        .map((d) => {
          const prov = provenanceBadgeInfo(d.provenance);
          const inZone =
            d.in_buy_zone ||
            (d.min_effective_brl != null && Number(d.min_effective_brl) <= meta.target_ceiling_brl);
          return `
            <article class="day-card ${inZone ? "in-zone" : ""}">
              <div class="day-row-top">
                <span class="day-title">${escapeHtml(d.weekday_short || "")} · ${escapeHtml(d.date_label || d.date)}</span>
                <span class="badge ${inZone ? "badge-ok" : prov.cls}">${escapeHtml(inZone ? "Zona de Compra" : prov.label)}</span>
              </div>
              <div class="day-prices">
                <span class="day-price-eff num">${escapeHtml(formatBRL(d.min_effective_brl))}</span>
                ${
                  d.min_installment_brl != null
                    ? `<span class="day-price-inst num">Parc. ${escapeHtml(formatBRL(d.min_installment_brl))}</span>`
                    : ""
                }
              </div>
              <div class="day-meta">
                <span>${escapeHtml(d.best_store || "Sem registro público")}${d.coupon_cashback ? ` · ${escapeHtml(d.coupon_cashback)}` : ""}</span>
                ${
                  d.url
                    ? `<button type="button" class="btn btn-secondary btn-sm" data-open-url="${escapeHtml(d.url)}">Ver ↗</button>`
                    : ""
                }
              </div>
            </article>
          `;
        })
        .join("")}
    </section>
  `;

  const chartBox = document.getElementById("weekly-chart-box");
  if (chartBox) {
    renderWeeklyMobileChart(chartBox, days, meta);
  }
  wireCommonInteractive(root);
}

function renderLaunchListHtml(weeks, filter, ceiling) {
  const filtered = [...weeks].reverse().filter((w) => {
    if (filter === "buyzone") {
      return (
        w.in_buy_zone ||
        (w.min_effective_brl != null && Number(w.min_effective_brl) <= ceiling)
      );
    }
    if (filter === "own") {
      const p = String(w.provenance || "").toLowerCase();
      return p.includes("coleta") || p.includes("misto");
    }
    return true;
  });

  if (!filtered.length) {
    return `<div class="card empty-state">Nenhuma semana corresponde a este filtro.</div>`;
  }

  return filtered
    .map((w) => {
      const prov = provenanceBadgeInfo(w.provenance);
      const inZone =
        w.in_buy_zone ||
        (w.min_effective_brl != null && Number(w.min_effective_brl) <= ceiling);
      return `
        <article class="day-card ${inZone ? "in-zone" : ""}">
          <div class="day-row-top">
            <span class="day-title">Semana ${escapeHtml(w.week_number)} · ${escapeHtml(w.week_label)}</span>
            <span class="badge ${inZone ? "badge-ok" : prov.cls}">${escapeHtml(inZone ? "Zona de Compra" : prov.label)}</span>
          </div>
          <div class="day-prices">
            <span class="day-price-eff num">${escapeHtml(formatBRL(w.min_effective_brl))}</span>
            ${
              w.min_installment_brl != null
                ? `<span class="day-price-inst num">${escapeHtml(w.installment_detail || `Parc. ${formatBRL(w.min_installment_brl)}`)}</span>`
                : ""
            }
          </div>
          <div class="day-meta">
            <span>${escapeHtml(w.best_store || "Sem registro público")}${w.coupon_cashback ? ` · ${escapeHtml(w.coupon_cashback)}` : ""}</span>
            ${
              w.url
                ? `<button type="button" class="btn btn-secondary btn-sm" data-open-url="${escapeHtml(w.url)}">Ver ↗</button>`
                : ""
            }
          </div>
          ${w.notes ? `<div class="day-notes">${escapeHtml(w.notes)}</div>` : ""}
        </article>
      `;
    })
    .join("");
}

function renderHistoricoTab(root) {
  const ws = state.bundle?.weekly_summary;
  const meta = getMetadata();
  const weeks = ws?.weeks_since_launch || [];

  if (!weeks.length) {
    root.innerHTML = `<div class="card empty-state">Série histórica desde o lançamento indisponível no momento.</div>`;
    return;
  }

  const buyZoneWeeks = weeks.filter(
    (w) =>
      w.in_buy_zone ||
      (w.min_effective_brl != null && Number(w.min_effective_brl) <= meta.target_ceiling_brl)
  ).length;

  root.innerHTML = `
    <div class="section-head">
      <h2 class="section-title">Desde o Lançamento (26/08/2026)</h2>
      <span class="section-meta">${escapeHtml(weeks.length)} sem · ${escapeHtml(buyZoneWeeks)} na Zona</span>
    </div>

    <!-- Series Toggle Pills -->
    <div class="pill-row" role="group" aria-label="Séries do gráfico">
      ${[
        ["all", "Todas"],
        ["effective", "Efetivo"],
        ["installment", "Parcelado"],
        ["direct", "Direto"],
      ]
        .map(
          ([k, lbl]) =>
            `<button type="button" class="filter-pill ${state.launchSeries === k ? "active" : ""}" data-launch-series="${k}">${lbl}</button>`
        )
        .join("")}
    </div>

    <section class="card chart-card" id="launch-chart-box"></section>

    <!-- List Filter Pills (only mutates list, zero chart rebuild!) -->
    <div class="pill-row" role="group" aria-label="Filtrar semanas">
      ${[
        ["all", `Todas (${weeks.length})`],
        ["buyzone", `Na Zona (${buyZoneWeeks})`],
        ["own", "Coleta própria"],
      ]
        .map(
          ([k, lbl]) =>
            `<button type="button" class="filter-pill ${state.launchFilter === k ? "active" : ""}" data-launch-filter="${k}">${lbl}</button>`
        )
        .join("")}
    </div>

    <section class="timeline-list" id="launch-weeks-list">
      ${renderLaunchListHtml(weeks, state.launchFilter, meta.target_ceiling_brl)}
    </section>
  `;

  const chartBox = document.getElementById("launch-chart-box");
  if (chartBox) {
    renderLaunchMobileChart(chartBox, weeks, meta, state.launchSeries);
  }
  wireCommonInteractive(root);

  root.querySelectorAll("[data-launch-series]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.launchSeries = btn.getAttribute("data-launch-series");
      root.querySelectorAll("[data-launch-series]").forEach((b) =>
        b.classList.toggle("active", b.getAttribute("data-launch-series") === state.launchSeries)
      );
      if (chartBox) {
        renderLaunchMobileChart(chartBox, weeks, meta, state.launchSeries);
      }
    });
  });

  root.querySelectorAll("[data-launch-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.launchFilter = btn.getAttribute("data-launch-filter");
      root.querySelectorAll("[data-launch-filter]").forEach((b) =>
        b.classList.toggle("active", b.getAttribute("data-launch-filter") === state.launchFilter)
      );
      const listEl = document.getElementById("launch-weeks-list");
      if (listEl) {
        listEl.innerHTML = renderLaunchListHtml(weeks, state.launchFilter, meta.target_ceiling_brl);
        wireCommonInteractive(listEl);
      }
    });
  });
}

function renderLiveOffersList(report) {
  const meta = getMetadata();
  const baseList =
    state.liveSort === "raw"
      ? report.all_offers || []
      : [...(report.consolidated_offers || report.all_offers || [])];

  if (state.liveSort === "installment") {
    baseList.sort((a, b) => {
      if (a.in_stock !== b.in_stock) return a.in_stock ? -1 : 1;
      const ai = a.price_installment_brl ?? Number.POSITIVE_INFINITY;
      const bi = b.price_installment_brl ?? Number.POSITIVE_INFINITY;
      if (ai !== bi) return ai - bi;
      return (a.price_effective_brl ?? 999999) - (b.price_effective_brl ?? 999999);
    });
  } else if (state.liveSort === "effective") {
    baseList.sort((a, b) => {
      if (a.in_stock !== b.in_stock) return a.in_stock ? -1 : 1;
      const ae = a.price_effective_brl ?? a.price_cash_brl ?? Number.POSITIVE_INFINITY;
      const be = b.price_effective_brl ?? b.price_cash_brl ?? Number.POSITIVE_INFINITY;
      return ae - be;
    });
  }

  if (!baseList.length) {
    return `<div class="card empty-state">Nenhuma oferta em estoque retornada nesta checagem.</div>`;
  }

  return baseList
    .map((o, idx) => {
      const eff = o.price_effective_brl ?? o.price_cash_brl;
      const inst = o.price_installment_brl;
      const inZone =
        o.in_stock !== false &&
        (o.in_buy_zone ||
          (eff != null && Number(eff) <= meta.target_ceiling_brl) ||
          (inst != null && Number(inst) <= meta.target_ceiling_brl));
      const hasCb = o.cashback_pct && Number(o.cashback_pct) > 0;
      const corr = Array.isArray(o.corroborated_by) ? o.corroborated_by : [];
      return `
        <article class="offer-card ${inZone ? "in-zone-offer" : idx === 0 && o.in_stock ? "best-offer" : ""} ${o.in_stock === false ? "out-of-stock" : ""}">
          <div class="offer-head">
            <div class="offer-store-wrap">
              <div class="offer-store">${escapeHtml(o.store)}</div>
              <div class="offer-badges">
                ${inZone ? `<span class="badge badge-ok">Zona de Compra</span>` : ""}
                ${o.in_stock === false ? `<span class="badge badge-neutral">Indisponível</span>` : ""}
                ${
                  o.installments_max && inst
                    ? `<span class="badge badge-info num">${escapeHtml(o.installments_max)}x s/ juros</span>`
                    : ""
                }
                ${
                  hasCb
                    ? `<span class="badge badge-ok num">${escapeHtml(o.cashback_pct)}% cashback${
                        o.cashback_brl ? ` (-${escapeHtml(formatBRL(o.cashback_brl))})` : ""
                      }</span>`
                    : ""
                }
                ${
                  corr.length > 1 && state.liveSort !== "raw"
                    ? `<span class="badge badge-neutral">${corr.length} fontes</span>`
                    : ""
                }
              </div>
            </div>
            <div class="offer-price-col">
              <div class="offer-price-main num">${escapeHtml(formatBRL(eff ?? inst))}</div>
              ${
                inst && eff && Math.abs(Number(inst) - Number(eff)) > 1
                  ? `<div class="offer-price-sub num">Parc. ${escapeHtml(formatBRL(inst))}</div>`
                  : ""
              }
            </div>
          </div>

          <div class="offer-payment">${escapeHtml(o.payment_summary || o.installment_detail || "—")}</div>

          <div class="offer-footer">
            <div class="offer-chips">
              ${couponChipHtml(o.coupon)}
              ${
                !o.coupon
                  ? `<span class="section-meta">${escapeHtml(
                      state.liveSort === "raw" ? o.source : corr.join(" · ") || o.source
                    )}</span>`
                  : ""
              }
            </div>
            ${
              o.url
                ? `<button type="button" class="btn btn-secondary btn-sm" data-open-url="${escapeHtml(o.url)}">Abrir ↗</button>`
                : ""
            }
          </div>
        </article>
      `;
    })
    .join("");
}

function renderAoVivoTab(root) {
  const nativeAndroid = isAndroidNative();

  if (nativeAndroid) {
    const rep = state.liveReport;
    root.innerHTML = `
      <section class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <div style="font-weight:700;font-size:15px">Checagem Ao Vivo Nativa</div>
            <div class="section-meta">5 fontes em paralelo pelo seu IP brasileiro (sem CORS)</div>
          </div>
        </div>
        <button type="button" id="btn-run-native-live" class="btn btn-primary btn-full" style="margin-top:12px" ${state.liveChecking ? "disabled" : ""}>
          ${state.liveChecking ? "Consultando 5 fontes..." : rep ? "Atualizar checagem ao vivo" : "Checar ao vivo agora"}
        </button>
      </section>

      ${
        state.liveChecking
          ? `
            <div class="source-strip">
              <div class="skeleton" style="height:56px"></div>
              <div class="skeleton" style="height:56px"></div>
              <div class="skeleton" style="height:56px"></div>
              <div class="skeleton" style="height:56px"></div>
            </div>
            <div class="skeleton" style="height:110px"></div>
            <div class="skeleton" style="height:110px"></div>
          `
          : rep
            ? `
              <section class="dual-grid">
                <article class="mini-kpi ${rep.in_buy_zone ? "emerald-top" : ""}">
                  <span class="mini-kpi-label">Efetivo Ao Vivo</span>
                  <strong class="mini-kpi-value num" style="color:${rep.in_buy_zone ? "var(--emerald)" : "var(--text-primary)"}">${escapeHtml(formatBRL(rep.best_effective_brl ?? rep.best_cash_brl))}</strong>
                  <span class="mini-kpi-sub">${escapeHtml(rep.best_effective_store || rep.best_cash_store || "—")} · ${escapeHtml(formatSignedPct(rep.gap_to_ceiling_pct))}</span>
                </article>
                <article class="mini-kpi accent-top">
                  <span class="mini-kpi-label">Parcelado Ao Vivo</span>
                  <strong class="mini-kpi-value num">${escapeHtml(formatBRL(rep.best_installment_brl))}</strong>
                  <span class="mini-kpi-sub">${escapeHtml(rep.best_installment_detail || rep.best_installment_store || "—")}</span>
                </article>
              </section>

              <div class="section-head">
                <h2 class="section-title">Telemetria (${escapeHtml(rep.sources_ok)}/${escapeHtml(rep.sources_total)} OK)</h2>
                <span class="section-meta">${escapeHtml(formatTimeShortBRT(rep.checked_at_iso))}</span>
              </div>

              <section class="source-strip">
                ${(rep.sources || [])
                  .map((s) => {
                    const b = liveStatusBadgeInfo(s.status);
                    return `
                      <button type="button" class="source-chip" data-open-url="${escapeHtml(s.source_url)}">
                        <div class="source-chip-top">
                          <span class="source-chip-name">${escapeHtml(s.source_name)}</span>
                          <span class="badge ${b.cls}">${escapeHtml(b.label)}</span>
                        </div>
                        <div class="source-chip-meta num">
                          <span>${s.http_status ? `HTTP ${s.http_status}` : "—"} · ${s.elapsed_ms}ms</span>
                          <span>${(s.offers || []).length} oferta(s)</span>
                        </div>
                        ${
                          s.last_updated_text
                            ? `<div class="source-chip-fresh">${escapeHtml(s.last_updated_text)}</div>`
                            : ""
                        }
                      </button>
                    `;
                  })
                  .join("")}
              </section>

              <div class="pill-row" role="group" aria-label="Ordenar ofertas ao vivo">
                ${[
                  ["effective", "Melhor Efetivo"],
                  ["installment", "Parcelado s/ Juros"],
                  ["raw", `Brutas (${(rep.all_offers || []).length})`],
                ]
                  .map(
                    ([k, lbl]) =>
                      `<button type="button" class="filter-pill ${state.liveSort === k ? "active" : ""}" data-live-sort="${k}">${lbl}</button>`
                  )
                  .join("")}
              </div>

              <section class="offer-list" id="live-offers-container">
                ${renderLiveOffersList(rep)}
              </section>
            `
            : `
              <div class="card empty-state">
                Toque em <strong>Checar ao vivo agora</strong> para consultar Qual Notebook Comprar, Bench Promos, Samsung VTEX, Inter Shop (cashback) e Boletando em paralelo.
              </div>
            `
      }
    `;

    document.getElementById("btn-run-native-live")?.addEventListener("click", triggerLiveCheck);
    root.querySelectorAll("[data-live-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.liveSort = btn.getAttribute("data-live-sort");
        root.querySelectorAll("[data-live-sort]").forEach((b) =>
          b.classList.toggle("active", b.getAttribute("data-live-sort") === state.liveSort)
        );
        const box = document.getElementById("live-offers-container");
        if (box && state.liveReport) {
          box.innerHTML = renderLiveOffersList(state.liveReport);
          wireCommonInteractive(box);
        }
      });
    });
    wireCommonInteractive(root);
    return;
  }

  // PWA Mode (iOS Safari / Android Chrome / Web)
  const offers = state.bundle?.latest_status?.offers || [];
  const activeCoupons = offers
    .filter((o) => o.coupon)
    .map((o) => ({ store: o.store, coupon: o.coupon }));

  root.innerHTML = `
    <section class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <div>
          <div style="font-weight:700;font-size:15px">Verificação Rápida & Nuvem</div>
          <div class="section-meta">Auditoria automática 10h e 18h BRT · Acesso direto às lojas</div>
        </div>
      </div>
      <button type="button" id="btn-pwa-force-sync" class="btn btn-primary btn-full" style="margin-top:12px" ${state.syncing ? "disabled" : ""}>
        ${state.syncing ? "Sincronizando nuvem..." : "Sincronizar dados da nuvem agora"}
      </button>
    </section>

    ${
      activeCoupons.length
        ? `
          <section class="card card-compact">
            <div style="font-size:12.5px;font-weight:700;margin-bottom:8px">Cupons ativos — toque para copiar antes de abrir a loja</div>
            <div class="offer-chips">
              ${activeCoupons
                .map(
                  (c) =>
                    `<div style="display:inline-flex;align-items:center;gap:6px">${couponChipHtml(c.coupon)}<span class="section-meta">${escapeHtml(c.store.split("(")[0].trim())}</span></div>`
                )
                .join("")}
            </div>
          </section>
        `
        : ""
    }

    <div class="section-head">
      <h2 class="section-title">Abrir direto na loja / agregador</h2>
      <span class="section-meta">8 atalhos</span>
    </div>

    <section class="store-deck">
      ${STORE_QUICK_LINKS.map(
        (s) => `
          <button type="button" class="store-launch-card" data-open-url="${escapeHtml(s.url)}">
            <span class="store-launch-name">${escapeHtml(s.short)} ↗</span>
            <span class="store-launch-tag">${escapeHtml(s.tag)}</span>
          </button>
        `
      ).join("")}
    </section>

    ${
      isAndroidBrowser()
        ? `
          <section class="card card-compact" style="border-color:var(--accent-border)">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:4px">Quer checagem ao vivo sem CORS + alertas no Android?</div>
            <div class="section-meta" style="margin-bottom:10px">
              No navegador, sites bloqueiam consultas diretas por CORS. O aplicativo nativo Android (.apk) consulta 5 fontes em paralelo direto do seu celular e dispara notificações em 2º plano na Zona de Compra.
            </div>
            <button type="button" class="btn btn-secondary btn-sm btn-full" data-open-url="${escapeHtml(RELEASES_PAGE_URL)}">
              Baixar APK oficial no GitHub Releases ↗
            </button>
          </section>
        `
        : `
          <section class="card card-compact">
            <div style="font-weight:700;font-size:13px;margin-bottom:4px">Sobre alertas e checagem ao vivo no navegador</div>
            <div class="section-meta">
              Para manter privacidade total (zero servidor e zero dados pessoais), navegadores móveis não fazem scraping direto por CORS. Suas checagens automáticas às <strong>10h e 18h BRT</strong> já enviam alertas por e-mail imediatamente na Zona de Compra, e os atalhos acima abrem direto nos apps das lojas.
            </div>
          </section>
        `
    }
  `;

  document.getElementById("btn-pwa-force-sync")?.addEventListener("click", () => syncCloud(true));
  wireCommonInteractive(root);
}

function renderActiveTab() {
  const main = document.getElementById("main-view");
  if (!main) return;
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const active = btn.getAttribute("data-tab") === state.activeTab;
    btn.classList.toggle("active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  if (state.activeTab === "hoje") renderHojeTab(main);
  else if (state.activeTab === "semana") renderSemanaTab(main);
  else if (state.activeTab === "historico") renderHistoricoTab(main);
  else renderAoVivoTab(main);
}

function renderSettingsSheet() {
  const body = document.getElementById("settings-sheet-body");
  if (!body) return;
  const nativeAndroid = isAndroidNative();
  const notifStatus = getNativeNotificationStatus();

  body.innerHTML = `
    <div class="setting-group">
      <div class="setting-label">Aparência</div>
      <div class="segmented" role="group" aria-label="Tema">
        ${[
          ["system", "Sistema"],
          ["light", "Claro"],
          ["dark", "Escuro"],
        ]
          .map(
            ([val, lbl]) =>
              `<button type="button" class="seg-btn ${state.settings.theme === val ? "active" : ""}" data-set-theme="${val}">${lbl}</button>`
          )
          .join("")}
      </div>
    </div>

    ${
      nativeAndroid
        ? `
          <div class="setting-group">
            <div class="setting-label">Alertas em 2º Plano (Android)</div>
            <div class="setting-row">
              <div class="setting-row-copy">
                <strong>Notificar na Zona de Compra</strong>
                <span>Alerta nativo quando preço ≤ teto (+10%)</span>
              </div>
              <label class="switch">
                <input type="checkbox" id="chk-notify-buyzone" ${state.settings.notify_buy_zone ? "checked" : ""} />
                <span class="switch-track"></span>
              </label>
            </div>

            <div class="setting-label" style="margin-top:4px">Frequência de verificação</div>
            <div class="segmented cols-4" role="group" aria-label="Intervalo de verificação">
              ${[
                [0, "Desl."],
                [30, "30 min"],
                [60, "1 hora"],
                [120, "2 horas"],
              ]
                .map(
                  ([mins, lbl]) =>
                    `<button type="button" class="seg-btn ${Number(state.settings.sync_interval_minutes) === mins ? "active" : ""}" data-set-interval="${mins}">${lbl}</button>`
                )
                .join("")}
            </div>

            ${
              notifStatus === "denied"
                ? `<button type="button" class="btn btn-primary btn-sm" id="btn-req-notif-perm">Permitir notificações no Android</button>`
                : ""
            }
            <div style="display:flex;gap:8px">
              <button type="button" class="btn btn-secondary btn-sm btn-full" id="btn-test-notif">Testar alerta</button>
              <button type="button" class="btn btn-secondary btn-sm btn-full" id="btn-check-update" ${state.updateChecking ? "disabled" : ""}>
                ${state.updateChecking ? "Verificando..." : "Atualizações"}
              </button>
            </div>
            ${
              state.updateResult
                ? `<div class="section-meta">${escapeHtml(state.updateResult.message)}${
                    state.updateResult.update_available && state.updateResult.apk_url
                      ? ` <button type="button" class="btn btn-primary btn-sm" style="margin-top:6px;width:100%" data-open-url="${escapeHtml(state.updateResult.apk_url)}">Baixar nova versão (.apk) ↗</button>`
                      : ""
                  }</div>`
                : ""
            }
          </div>
        `
        : `
          <div class="setting-group">
            <div class="setting-label">Instalação Mobile</div>
            ${
              state.deferredInstallPrompt
                ? `<button type="button" class="btn btn-primary btn-full" id="btn-pwa-install">Instalar na Tela de Início</button>`
                : isIosDevice()
                  ? `<div class="section-meta">No Safari do iPhone: toque em <strong>Compartilhar ↑</strong> e depois em <strong>Adicionar à Tela de Início</strong>.</div>`
                  : `<div class="section-meta">Você pode instalar este PWA pelo menu do navegador ou baixar o APK nativo no GitHub Releases.</div>`
            }
          </div>
        `
    }

    <div class="setting-group">
      <div class="setting-label">Sobre & Privacidade</div>
      <div class="section-meta">
        <strong>Book6 Pro 16" Monitor v${escapeHtml(state.appInfo.version || APP_VERSION)}</strong> · SKU <code>NP960XJG-LG1BR</code><br />
        100% público e sem dados pessoais, telemetria ou credenciais. Consome dados auditados publicados em <code>gtpgramiscelli/book6pro-monitor</code>.
      </div>
      <div style="display:flex;gap:8px;margin-top:4px">
        <button type="button" class="btn btn-secondary btn-sm btn-full" data-open-url="${escapeHtml(RELEASES_PAGE_URL)}">Releases ↗</button>
        <button type="button" class="btn btn-secondary btn-sm btn-full" data-open-url="${escapeHtml(REPO_URL)}">GitHub ↗</button>
      </div>
    </div>
  `;

  body.querySelectorAll("[data-set-theme]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const theme = btn.getAttribute("data-set-theme");
      state.settings = saveSettings({ ...state.settings, theme });
      applyTheme(theme);
      renderSettingsSheet();
    });
  });

  document.getElementById("chk-notify-buyzone")?.addEventListener("change", (ev) => {
    state.settings = saveSettings({ ...state.settings, notify_buy_zone: ev.target.checked });
    if (ev.target.checked && getNativeNotificationStatus() === "denied") {
      requestNativeNotificationPermission();
    }
    showToast(ev.target.checked ? "Alertas da Zona de Compra ativados." : "Alertas desativados.");
  });

  body.querySelectorAll("[data-set-interval]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mins = Number(btn.getAttribute("data-set-interval"));
      state.settings = saveSettings({ ...state.settings, sync_interval_minutes: mins });
      renderSettingsSheet();
      showToast(mins > 0 ? `Verificação a cada ${mins} min agendada.` : "Verificação periódica desativada.");
    });
  });

  document.getElementById("btn-req-notif-perm")?.addEventListener("click", () => {
    requestNativeNotificationPermission();
  });

  document.getElementById("btn-test-notif")?.addEventListener("click", () => {
    const res = triggerNativeTestNotification();
    if (res === "permission_required") {
      requestNativeNotificationPermission();
      showToast("Conceda permissão de notificação para testar.", "info");
    } else if (res === "sent") {
      showToast("Notificação de teste enviada!", "ok");
    } else {
      showToast("Notificações indisponíveis neste ambiente.", "error");
    }
  });

  document.getElementById("btn-check-update")?.addEventListener("click", async () => {
    state.updateChecking = true;
    renderSettingsSheet();
    state.updateResult = await checkAppUpdate();
    state.updateChecking = false;
    renderSettingsSheet();
  });

  document.getElementById("btn-pwa-install")?.addEventListener("click", async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    renderSettingsSheet();
  });

  wireCommonInteractive(body);
}

function openSettingsSheet() {
  state.settingsOpen = true;
  setNativePullRefreshEnabled(false);
  const backdrop = document.getElementById("settings-backdrop");
  if (backdrop) backdrop.hidden = false;
  renderSettingsSheet();
}

function closeSettingsSheet() {
  state.settingsOpen = false;
  setNativePullRefreshEnabled(true);
  const backdrop = document.getElementById("settings-backdrop");
  if (backdrop) backdrop.hidden = true;
}

function setTab(tab) {
  if (!VALID_TABS.has(tab)) return;
  state.activeTab = tab;
  if (window.location.hash !== `#${tab}`) {
    history.replaceState(null, "", `#${tab}`);
  }
  renderActiveTab();
  window.scrollTo({ top: 0, behavior: "instant" });
}

async function syncCloud(userInitiated = false) {
  if (state.syncing) return;
  state.syncing = true;
  updateHeaderStatus();
  if (state.activeTab === "aovivo" && !isAndroidNative()) {
    renderActiveTab();
  }
  try {
    state.bundle = await fetchCloudData();
    if (userInitiated) {
      if (state.bundle.source_mode === "cloud") {
        showToast("Dados atualizados da nuvem!", "ok");
      } else if (state.bundle.source_mode === "partial" || state.bundle.source_mode === "cache") {
        showToast("Sem conexão total — usando cache local.", "info");
      } else {
        showToast("Não foi possível conectar à nuvem.", "error");
      }
    }
  } catch (err) {
    if (userInitiated) showToast(`Erro ao sincronizar: ${err?.message || err}`, "error");
  } finally {
    state.syncing = false;
    updateHeaderStatus();
    renderBanner();
    renderActiveTab();
    notifyAndroidPullRefreshDone();
  }
}

async function triggerLiveCheck() {
  if (state.liveChecking || !isAndroidNative()) return;
  state.liveChecking = true;
  renderActiveTab();
  try {
    const meta = getMetadata();
    state.liveReport = await runLiveCheck(
      meta.target_ceiling_brl,
      meta.historical_low_effective_brl
    );
    showToast(
      `Ao vivo: ${state.liveReport.sources_ok}/${state.liveReport.sources_total} fontes OK`,
      "ok"
    );
  } catch (err) {
    showToast(`Falha na checagem ao vivo: ${err?.message || err}`, "error");
  } finally {
    state.liveChecking = false;
    renderActiveTab();
  }
}

function setupPwaPullToRefresh() {
  if (isAndroidNative()) return; // Android uses native SwipeRefreshLayout
  const ptr = document.getElementById("ptr-indicator");
  const ptrText = document.getElementById("ptr-text");
  if (!ptr || !ptrText) return;

  let startY = 0;
  let pulling = false;
  let ready = false;

  window.addEventListener(
    "touchstart",
    (ev) => {
      if (window.scrollY <= 0 && ev.touches.length === 1 && !state.settingsOpen) {
        startY = ev.touches[0].clientY;
        pulling = true;
        ready = false;
      }
    },
    { passive: true }
  );

  window.addEventListener(
    "touchmove",
    (ev) => {
      if (!pulling || state.syncing) return;
      const dy = ev.touches[0].clientY - startY;
      if (dy > 24 && window.scrollY <= 0) {
        ptr.classList.add("visible");
        ready = dy > 72;
        ptrText.textContent = ready ? "Solte para sincronizar" : "Puxe para atualizar";
      } else if (dy <= 0) {
        ptr.classList.remove("visible");
        pulling = false;
      }
    },
    { passive: true }
  );

  window.addEventListener(
    "touchend",
    () => {
      if (!pulling) return;
      pulling = false;
      ptr.classList.remove("visible");
      if (ready && !state.syncing) {
        syncCloud(true);
      }
    },
    { passive: true }
  );
}

// Native Android hooks (SwipeRefreshLayout, back button, notification deep-link)
window.__book6OnPullRefresh = () => {
  if (state.activeTab === "aovivo" && isAndroidNative()) {
    triggerLiveCheck().finally(() => notifyAndroidPullRefreshDone());
  } else {
    syncCloud(true);
  }
};

window.__book6OnBackPressed = () => {
  if (state.settingsOpen) {
    closeSettingsSheet();
    return true;
  }
  if (state.activeTab !== "hoje") {
    setTab("hoje");
    return true;
  }
  return false;
};

window.__book6OnPermissionUpdated = () => {
  if (state.settingsOpen) renderSettingsSheet();
};

async function init() {
  applyTheme(state.settings.theme);
  mediaDark.addEventListener("change", () => {
    if (state.settings.theme === "system") applyTheme("system");
  });

  // Restore initial hash tab if present
  const hashTab = window.location.hash.replace(/^#/, "").toLowerCase();
  if (VALID_TABS.has(hashTab)) {
    state.activeTab = hashTab;
  }

  // Wire bottom nav
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => setTab(btn.getAttribute("data-tab")));
  });

  // Wire header controls
  document.getElementById("btn-header-refresh")?.addEventListener("click", () => {
    if (state.activeTab === "aovivo" && isAndroidNative()) triggerLiveCheck();
    else syncCloud(true);
  });

  document.getElementById("btn-header-theme")?.addEventListener("click", () => {
    const currentEffective = getEffectiveTheme(state.settings.theme);
    const nextTheme = currentEffective === "dark" ? "light" : "dark";
    state.settings = saveSettings({ ...state.settings, theme: nextTheme });
    applyTheme(nextTheme);
    showToast(nextTheme === "dark" ? "Tema escuro ativado" : "Tema claro ativado");
  });

  document.getElementById("btn-header-settings")?.addEventListener("click", openSettingsSheet);
  document.getElementById("btn-close-settings")?.addEventListener("click", closeSettingsSheet);
  document.getElementById("settings-backdrop")?.addEventListener("click", (ev) => {
    if (ev.target.id === "settings-backdrop") closeSettingsSheet();
  });

  // Capture Android Chrome PWA install event
  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    state.deferredInstallPrompt = ev;
  });

  // Register Service Worker in PWA mode only (not inside Android WebViewAssetLoader)
  if (!isAndroidNative() && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // ignore local file/preview restrictions
    });
  }

  setupPwaPullToRefresh();

  // Hydrate cached last live check on Android
  if (isAndroidNative()) {
    state.liveReport = await getLastLiveCheck();
  }

  renderActiveTab();
  await syncCloud(false);
}

init();
