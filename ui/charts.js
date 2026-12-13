import {
  DEFAULT_CEILING,
  DEFAULT_HISTORICAL_LOW,
  escapeHtml,
  formatBRL,
  formatDateTimeBRT,
  provenanceBadgeInfo,
} from "./format.js";

function computeYScale(values, ceiling, histLow) {
  const valid = values.filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0);
  valid.push(ceiling, histLow);
  const rawMin = Math.min(...valid);
  const rawMax = Math.max(...valid);
  const span = Math.max(rawMax - rawMin, 1200);
  const yMin = Math.max(0, Math.floor((rawMin - span * 0.14) / 500) * 500);
  const yMax = Math.ceil((rawMax + span * 0.14) / 500) * 500;
  return { yMin, yMax: Math.max(yMax, yMin + 1000) };
}

function buildYTicks(yMin, yMax, count = 5) {
  const step = Math.max(500, Math.round((yMax - yMin) / (count - 1) / 500) * 500);
  const ticks = [];
  for (let v = yMin; v <= yMax + 1; v += step) {
    ticks.push(v);
  }
  if (ticks.length < 2) return [yMin, yMax];
  return ticks;
}

function formatCompactBRL(value) {
  if (value >= 1000) {
    const k = value / 1000;
    const str = Number.isInteger(k) ? `${k}k` : `${k.toFixed(1).replace(".", ",")}k`;
    return `R$ ${str}`;
  }
  return formatBRL(value);
}

function buildPolylineSegments(points) {
  // points: [{x, y}] where y may be null -> returns { solidPaths, bridgePaths }
  const solidPaths = [];
  const bridgePaths = [];
  let current = [];
  let lastValid = null;

  for (const pt of points) {
    if (pt.y !== null && pt.y !== undefined) {
      if (current.length === 0 && lastValid) {
        bridgePaths.push(`M ${lastValid.x.toFixed(1)} ${lastValid.y.toFixed(1)} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      }
      current.push(pt);
      lastValid = pt;
    } else if (current.length > 0) {
      if (current.length >= 2) {
        solidPaths.push(
          current
            .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(" ")
        );
      }
      current = [];
    }
  }
  if (current.length >= 2) {
    solidPaths.push(
      current
        .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(" ")
    );
  }
  return { solidPaths, bridgePaths };
}

function separateTwoY(yTop, yBottom, minGap = 18, minBound = 18, maxBound = 290) {
  let a = yTop;
  let b = yBottom;
  if (Math.abs(b - a) < minGap) {
    const mid = (a + b) / 2;
    a = Math.max(minBound, mid - minGap / 2);
    b = Math.min(maxBound, a + minGap);
  }
  return [a, b];
}

function renderReferenceBandAndLines({
  padLeft,
  plotRight,
  plotBottom,
  yOf,
  ceiling,
  histLow,
}) {
  const yCeil = yOf(ceiling);
  const yLow = yOf(histLow);
  const zoneTop = Math.min(yCeil, plotBottom);
  const zoneHeight = Math.max(0, Math.min(plotBottom, yLow) - zoneTop);
  const [labelCeilY, labelLowY] = separateTwoY(yCeil, yLow, 19, 22, plotBottom - 6);

  return `
    <rect x="${padLeft}" y="${zoneTop.toFixed(1)}" width="${(plotRight - padLeft).toFixed(1)}" height="${zoneHeight.toFixed(1)}" fill="var(--chart-zone-fill)" />
    <line x1="${padLeft}" y1="${yCeil.toFixed(1)}" x2="${plotRight}" y2="${yCeil.toFixed(1)}" stroke="var(--emerald-bright)" stroke-width="1.4" stroke-dasharray="5 4" />
    <line x1="${padLeft}" y1="${yLow.toFixed(1)}" x2="${plotRight}" y2="${yLow.toFixed(1)}" stroke="var(--emerald)" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.85" />
    <text x="${plotRight + 8}" y="${(labelCeilY + 4).toFixed(1)}" fill="var(--emerald)" font-size="10.5" font-weight="700">Teto +10%</text>
    <text x="${plotRight + 8}" y="${(labelCeilY + 15).toFixed(1)}" fill="var(--chart-axis)" font-size="10">${escapeHtml(formatBRL(ceiling))}</text>
    <text x="${plotRight + 8}" y="${(labelLowY + 4).toFixed(1)}" fill="var(--emerald)" font-size="10.5" font-weight="600" opacity="0.9">Menor Hist.</text>
    <text x="${plotRight + 8}" y="${(labelLowY + 15).toFixed(1)}" fill="var(--chart-axis)" font-size="10">${escapeHtml(formatBRL(histLow))}</text>
  `;
}

export function renderOverviewChart(container, entries, metadata, seriesFilter, selectedIndex, onOpenUrl) {
  if (!entries || entries.length === 0) {
    container.innerHTML = `<div class="empty-state">Nenhuma observação histórica carregada ainda. Clique em "Sincronizar Nuvem".</div>`;
    return;
  }

  const ceiling = Number(metadata?.target_ceiling_brl) || DEFAULT_CEILING;
  const histLow = Number(metadata?.historical_low_effective_brl) || DEFAULT_HISTORICAL_LOW;

  const showEff = seriesFilter === "all" || seriesFilter === "effective";
  const showInst = seriesFilter === "all" || seriesFilter === "installment";
  const showDir = seriesFilter === "all" || seriesFilter === "direct";

  const values = [];
  for (const e of entries) {
    if (showEff && e.best_effective_brl) values.push(Number(e.best_effective_brl));
    if (showInst && e.best_installment_brl) values.push(Number(e.best_installment_brl));
    if (showDir && e.best_direct_brl) values.push(Number(e.best_direct_brl));
  }

  const width = 920;
  const height = 310;
  const padLeft = 68;
  const padRight = 108;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  const { yMin, yMax } = computeYScale(values, ceiling, histLow);
  const yTicks = buildYTicks(yMin, yMax, 5);
  const yOf = (val) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;
  const xOf = (idx) =>
    entries.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (entries.length - 1)) * plotW;

  let activeIdx =
    typeof selectedIndex === "number" && selectedIndex >= 0 && selectedIndex < entries.length
      ? selectedIndex
      : entries.length - 1;

  const effPts = entries.map((e, i) => ({
    x: xOf(i),
    y: e.best_effective_brl != null ? yOf(Number(e.best_effective_brl)) : null,
  }));
  const instPts = entries.map((e, i) => ({
    x: xOf(i),
    y: e.best_installment_brl != null ? yOf(Number(e.best_installment_brl)) : null,
  }));
  const dirPts = entries.map((e, i) => ({
    x: xOf(i),
    y: e.best_direct_brl != null ? yOf(Number(e.best_direct_brl)) : null,
  }));

  const effSegs = buildPolylineSegments(effPts);
  const instSegs = buildPolylineSegments(instPts);
  const dirSegs = buildPolylineSegments(dirPts);

  const labelStep = Math.max(1, Math.ceil(entries.length / 8));

  const renderSvg = () => {
    const gridLines = yTicks
      .map((t) => {
        const y = yOf(t);
        return `
          <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />
          <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--chart-axis)" font-size="11">${escapeHtml(formatCompactBRL(t))}</text>
        `;
      })
      .join("");

    const xLabels = entries
      .map((e, i) => {
        if (i !== 0 && i !== entries.length - 1 && i % labelStep !== 0) return "";
        const x = xOf(i);
        const lbl = e.date_label || String(e.timestamp || "").slice(5, 10);
        return `<text x="${x.toFixed(1)}" y="${plotBottom + 20}" text-anchor="middle" fill="var(--chart-axis)" font-size="11">${escapeHtml(lbl)}</text>`;
      })
      .join("");

    const drawSeries = (segs, pts, color, dashed, radius, visible) => {
      if (!visible) return "";
      const bridgeSvg = segs.bridgePaths
        .map(
          (d) =>
            `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.3" stroke-dasharray="3 4" opacity="0.45" />`
        )
        .join("");
      const solidSvg = segs.solidPaths
        .map(
          (d) =>
            `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" ${
              dashed ? 'stroke-dasharray="6 4"' : ""
            } stroke-linecap="round" stroke-linejoin="round" />`
        )
        .join("");
      const dotsSvg = pts
        .map((p, idx) => {
          if (p.y === null) return "";
          const isActive = idx === activeIdx;
          const r = isActive ? radius + 2.5 : radius;
          return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${color}" stroke="var(--bg-surface)" stroke-width="${isActive ? 2.2 : 1.5}" />`;
        })
        .join("");
      return bridgeSvg + solidSvg + dotsSvg;
    };

    const hitW = entries.length === 1 ? plotW : Math.max(24, plotW / entries.length);
    const hitTargets = entries
      .map((_, i) => {
        const x = xOf(i);
        return `<rect data-idx="${i}" class="chart-hit" x="${(x - hitW / 2).toFixed(1)}" y="${padTop}" width="${hitW.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:pointer" />`;
      })
      .join("");

    const activeX = xOf(activeIdx);

    return `
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Evolução de preços do Samsung Galaxy Book6 Pro 16">
        ${gridLines}
        ${renderReferenceBandAndLines({ padLeft, plotRight, plotBottom, yOf, ceiling, histLow })}
        <line x1="${activeX.toFixed(1)}" y1="${padTop}" x2="${activeX.toFixed(1)}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1.2" stroke-dasharray="3 3" />
        ${drawSeries(dirSegs, dirPts, "var(--chart-direct)", true, 3.5, showDir)}
        ${drawSeries(instSegs, instPts, "var(--chart-installment)", false, 4, showInst)}
        ${drawSeries(effSegs, effPts, "var(--chart-effective)", false, 4.5, showEff)}
        <line x1="${padLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1" />
        ${xLabels}
        ${hitTargets}
      </svg>
    `;
  };

  const renderInspector = () => {
    const e = entries[activeIdx];
    const bestOffer = e.best_offer || {};
    const instOffer = e.best_installment_offer || {};
    const inZone =
      (e.best_effective_brl != null && Number(e.best_effective_brl) <= ceiling) ||
      (e.best_installment_brl != null && Number(e.best_installment_brl) <= ceiling);
    const provLabel =
      e.source_type === "scheduled_check" ? "Coleta própria" : "Histórico verificado";
    const provCls = e.source_type === "scheduled_check" ? "badge-ok" : "badge-info";
    const offerUrl = bestOffer.url || instOffer.url || "";

    return `
      <div class="inspector-metrics">
        <div class="inspector-kv">
          <span>Observação selecionada</span>
          <strong>${escapeHtml(e.date_label || formatDateTimeBRT(e.timestamp))}</strong>
        </div>
        <div class="inspector-kv">
          <span>Efetivo c/ cashback</span>
          <strong style="color:var(--chart-effective)">${escapeHtml(formatBRL(e.best_effective_brl))}</strong>
        </div>
        <div class="inspector-kv">
          <span>Parcelado s/ juros</span>
          <strong style="color:var(--chart-installment)">${escapeHtml(formatBRL(e.best_installment_brl))}</strong>
        </div>
        <div class="inspector-kv">
          <span>Direto s/ cashback</span>
          <strong>${escapeHtml(formatBRL(e.best_direct_brl))}</strong>
        </div>
        <div class="inspector-kv">
          <span>Loja / Condição</span>
          <strong>${escapeHtml(bestOffer.store || "—")}${bestOffer.coupon ? ` · Cupom ${escapeHtml(bestOffer.coupon)}` : ""}</strong>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="badge ${provCls}">${escapeHtml(provLabel)}</span>
        ${inZone ? '<span class="badge badge-ok">Zona de Compra</span>' : ""}
        ${
          offerUrl
            ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(offerUrl)}">Ver oferta ↗</button>`
            : ""
        }
      </div>
    `;
  };

  const paint = () => {
    container.innerHTML = `
      <div class="chart-wrap">${renderSvg()}</div>
      <div class="chart-legend">
        ${showEff ? '<span class="legend-item"><span class="legend-swatch" style="background:var(--chart-effective)"></span>Efetivo c/ cashback</span>' : ""}
        ${showInst ? '<span class="legend-item"><span class="legend-swatch" style="background:var(--chart-installment)"></span>Parcelado s/ juros</span>' : ""}
        ${showDir ? '<span class="legend-item"><span class="legend-swatch" style="background:var(--chart-direct)"></span>Direto s/ cashback</span>' : ""}
        <span class="legend-item"><span class="legend-swatch-zone"></span>Zona de Compra (≤ +10%)</span>
      </div>
      <div class="chart-inspector">${renderInspector()}</div>
    `;

    container.querySelectorAll(".chart-hit").forEach((el) => {
      const update = () => {
        const idx = Number(el.getAttribute("data-idx"));
        if (!Number.isNaN(idx) && idx !== activeIdx) {
          activeIdx = idx;
          paint();
        }
      };
      el.addEventListener("mouseenter", update);
      el.addEventListener("click", update);
    });

    container.querySelectorAll(".btn-open-url").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.getAttribute("data-url");
        if (url && onOpenUrl) onOpenUrl(url);
      });
    });
  };

  paint();
}

export function renderWeeklyDailyChart(container, last7Days, metadata, onOpenUrl) {
  if (!last7Days || last7Days.length === 0) {
    container.innerHTML = `<div class="empty-state">Dados da janela semanal (7 dias) ainda não disponíveis.</div>`;
    return;
  }

  const ceiling = Number(metadata?.target_ceiling_brl) || DEFAULT_CEILING;
  const histLow = Number(metadata?.historical_low_effective_brl) || DEFAULT_HISTORICAL_LOW;

  const values = [];
  for (const d of last7Days) {
    if (d.min_effective_brl != null) values.push(Number(d.min_effective_brl));
    if (d.min_installment_brl != null) values.push(Number(d.min_installment_brl));
  }

  const width = 920;
  const height = 290;
  const padLeft = 68;
  const padRight = 108;
  const padTop = 18;
  const padBottom = 44;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  const { yMin, yMax } = computeYScale(values, ceiling, histLow);
  const yTicks = buildYTicks(yMin, yMax, 5);
  const yOf = (val) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;
  const xOf = (idx) =>
    last7Days.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (last7Days.length - 1)) * plotW;

  let activeIdx = last7Days.length - 1;
  for (let i = last7Days.length - 1; i >= 0; i--) {
    if (last7Days[i].min_effective_brl != null) {
      activeIdx = i;
      break;
    }
  }

  const effPts = last7Days.map((d, i) => ({
    x: xOf(i),
    y: d.min_effective_brl != null ? yOf(Number(d.min_effective_brl)) : null,
  }));
  const instPts = last7Days.map((d, i) => ({
    x: xOf(i),
    y: d.min_installment_brl != null ? yOf(Number(d.min_installment_brl)) : null,
  }));

  const effSegs = buildPolylineSegments(effPts);
  const instSegs = buildPolylineSegments(instPts);

  const paint = () => {
    const gridLines = yTicks
      .map((t) => {
        const y = yOf(t);
        return `
          <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />
          <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--chart-axis)" font-size="11">${escapeHtml(formatCompactBRL(t))}</text>
        `;
      })
      .join("");

    const xLabels = last7Days
      .map((d, i) => {
        const x = xOf(i);
        const hasData = d.min_effective_brl != null;
        return `
          <text x="${x.toFixed(1)}" y="${plotBottom + 18}" text-anchor="middle" fill="${hasData ? "var(--text-primary)" : "var(--chart-axis)"}" font-size="11.5" font-weight="${hasData ? "600" : "400"}">${escapeHtml(d.weekday_short || "")}</text>
          <text x="${x.toFixed(1)}" y="${plotBottom + 33}" text-anchor="middle" fill="var(--chart-axis)" font-size="10.5">${escapeHtml(d.date_label || "")}</text>
          ${!hasData ? `<circle cx="${x.toFixed(1)}" cy="${plotBottom - 3}" r="3" fill="var(--border-strong)" />` : ""}
        `;
      })
      .join("");

    const drawSeries = (segs, pts, color, radius) => {
      const bridge = segs.bridgePaths
        .map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.3" stroke-dasharray="3 4" opacity="0.45" />`)
        .join("");
      const solid = segs.solidPaths
        .map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`)
        .join("");
      const dots = pts
        .map((p, idx) => {
          if (p.y === null) return "";
          const active = idx === activeIdx;
          return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${active ? radius + 2.5 : radius}" fill="${color}" stroke="var(--bg-surface)" stroke-width="2" />`;
        })
        .join("");
      return bridge + solid + dots;
    };

    const hitW = plotW / Math.max(1, last7Days.length);
    const hits = last7Days
      .map((_, i) => `<rect data-idx="${i}" class="chart-hit" x="${(xOf(i) - hitW / 2).toFixed(1)}" y="${padTop}" width="${hitW.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:pointer" />`)
      .join("");

    const d = last7Days[activeIdx];
    const prov = provenanceBadgeInfo(d.provenance);

    container.innerHTML = `
      <div class="chart-wrap">
        <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Gráfico diário dos últimos 7 dias">
          ${gridLines}
          ${renderReferenceBandAndLines({ padLeft, plotRight, plotBottom, yOf, ceiling, histLow })}
          <line x1="${xOf(activeIdx).toFixed(1)}" y1="${padTop}" x2="${xOf(activeIdx).toFixed(1)}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1.2" stroke-dasharray="3 3" />
          ${drawSeries(instSegs, instPts, "var(--chart-installment)", 4.5)}
          ${drawSeries(effSegs, effPts, "var(--chart-effective)", 5)}
          <line x1="${padLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1" />
          ${xLabels}
          ${hits}
        </svg>
      </div>
      <div class="chart-legend">
        <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-effective)"></span>Menor Efetivo no Dia</span>
        <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-installment)"></span>Melhor Parcelado s/ Juros</span>
        <span class="legend-item"><span class="legend-swatch-zone"></span>Zona de Compra (≤ +10%)</span>
      </div>
      <div class="chart-inspector">
        <div class="inspector-metrics">
          <div class="inspector-kv">
            <span>Dia selecionado</span>
            <strong>${escapeHtml(d.weekday_short || "")} · ${escapeHtml(d.date_label || d.date || "")}</strong>
          </div>
          <div class="inspector-kv">
            <span>Menor Efetivo</span>
            <strong style="color:var(--chart-effective)">${escapeHtml(formatBRL(d.min_effective_brl))}</strong>
          </div>
          <div class="inspector-kv">
            <span>Melhor Parcelado s/ Juros</span>
            <strong style="color:var(--chart-installment)">${escapeHtml(formatBRL(d.min_installment_brl))}</strong>
          </div>
          <div class="inspector-kv">
            <span>Loja / Cupom</span>
            <strong>${escapeHtml(d.best_store || "Sem coleta no dia")}${d.coupon_cashback ? ` · ${escapeHtml(d.coupon_cashback)}` : ""}</strong>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="badge ${prov.cls}">${escapeHtml(prov.label)}</span>
          ${d.url ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(d.url)}">Ver oferta ↗</button>` : ""}
        </div>
      </div>
    `;

    container.querySelectorAll(".chart-hit").forEach((el) => {
      const update = () => {
        const idx = Number(el.getAttribute("data-idx"));
        if (!Number.isNaN(idx) && idx !== activeIdx) {
          activeIdx = idx;
          paint();
        }
      };
      el.addEventListener("mouseenter", update);
      el.addEventListener("click", update);
    });
    container.querySelectorAll(".btn-open-url").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.getAttribute("data-url");
        if (url && onOpenUrl) onOpenUrl(url);
      });
    });
  };

  paint();
}

export function renderSinceLaunchChart(container, weeks, metadata, onOpenUrl) {
  if (!weeks || weeks.length === 0) {
    container.innerHTML = `<div class="empty-state">Histórico semanal desde o lançamento ainda não disponível.</div>`;
    return;
  }

  const ceiling = Number(metadata?.target_ceiling_brl) || DEFAULT_CEILING;
  const histLow = Number(metadata?.historical_low_effective_brl) || DEFAULT_HISTORICAL_LOW;

  const values = [];
  for (const w of weeks) {
    if (w.min_effective_brl != null) values.push(Number(w.min_effective_brl));
    if (w.min_installment_brl != null) values.push(Number(w.min_installment_brl));
  }

  const width = 920;
  const height = 315;
  const padLeft = 68;
  const padRight = 108;
  const padTop = 18;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  const { yMin, yMax } = computeYScale(values, ceiling, histLow);
  const yTicks = buildYTicks(yMin, yMax, 5);
  const yOf = (val) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;
  const xOf = (idx) =>
    weeks.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (weeks.length - 1)) * plotW;

  let activeIdx = weeks.length - 1;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i].min_effective_brl != null) {
      activeIdx = i;
      break;
    }
  }

  const effPts = weeks.map((w, i) => ({
    x: xOf(i),
    y: w.min_effective_brl != null ? yOf(Number(w.min_effective_brl)) : null,
    inZone: Boolean(w.in_buy_zone),
  }));
  const instPts = weeks.map((w, i) => ({
    x: xOf(i),
    y: w.min_installment_brl != null ? yOf(Number(w.min_installment_brl)) : null,
  }));

  const effSegs = buildPolylineSegments(effPts);
  const instSegs = buildPolylineSegments(instPts);
  const xStep = Math.max(1, Math.ceil(weeks.length / 8));

  const paint = () => {
    const gridLines = yTicks
      .map((t) => {
        const y = yOf(t);
        return `
          <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />
          <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--chart-axis)" font-size="11">${escapeHtml(formatCompactBRL(t))}</text>
        `;
      })
      .join("");

    const xAxis = weeks
      .map((w, i) => {
        const x = xOf(i);
        const hasData = w.min_effective_brl != null;
        const showLbl = i === 0 || i === weeks.length - 1 || i % xStep === 0;
        const startLbl = String(w.week_label || "").split(/[–-]/)[0] || `S${w.week_number}`;
        return `
          ${!hasData ? `<line x1="${x.toFixed(1)}" y1="${plotBottom - 7}" x2="${x.toFixed(1)}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1.5" />` : ""}
          ${
            showLbl
              ? `<text x="${x.toFixed(1)}" y="${plotBottom + 18}" text-anchor="middle" fill="var(--chart-axis)" font-size="10.5" font-weight="600">S${escapeHtml(w.week_number)}</text>
                 <text x="${x.toFixed(1)}" y="${plotBottom + 32}" text-anchor="middle" fill="var(--chart-axis)" font-size="10">${escapeHtml(startLbl)}</text>`
              : ""
          }
        `;
      })
      .join("");

    const drawEff = () => {
      const bridges = effSegs.bridgePaths
        .map((d) => `<path d="${d}" fill="none" stroke="var(--chart-effective)" stroke-width="1.3" stroke-dasharray="3 4" opacity="0.45" />`)
        .join("");
      const solids = effSegs.solidPaths
        .map((d) => `<path d="${d}" fill="none" stroke="var(--chart-effective)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />`)
        .join("");
      const dots = effPts
        .map((p, idx) => {
          if (p.y === null) return "";
          const active = idx === activeIdx;
          const fill = p.inZone ? "var(--emerald-bright)" : "var(--chart-effective)";
          return `
            ${p.inZone ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${active ? 10 : 8}" fill="var(--emerald-bright)" opacity="0.22" />` : ""}
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${active ? 6.5 : 4.6}" fill="${fill}" stroke="var(--bg-surface)" stroke-width="2" />
          `;
        })
        .join("");
      return bridges + solids + dots;
    };

    const drawInst = () => {
      const bridges = instSegs.bridgePaths
        .map((d) => `<path d="${d}" fill="none" stroke="var(--chart-installment)" stroke-width="1.2" stroke-dasharray="3 4" opacity="0.4" />`)
        .join("");
      const solids = instSegs.solidPaths
        .map((d) => `<path d="${d}" fill="none" stroke="var(--chart-installment)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`)
        .join("");
      const dots = instPts
        .map((p, idx) => {
          if (p.y === null) return "";
          const active = idx === activeIdx;
          return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${active ? 5.8 : 3.8}" fill="var(--chart-installment)" stroke="var(--bg-surface)" stroke-width="1.6" />`;
        })
        .join("");
      return bridges + solids + dots;
    };

    const hitW = Math.max(20, plotW / Math.max(1, weeks.length));
    const hits = weeks
      .map((_, i) => `<rect data-idx="${i}" class="chart-hit" x="${(xOf(i) - hitW / 2).toFixed(1)}" y="${padTop}" width="${hitW.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:pointer" />`)
      .join("");

    const w = weeks[activeIdx];
    const prov = provenanceBadgeInfo(w.provenance);

    container.innerHTML = `
      <div class="chart-wrap">
        <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Evolução semanal desde o lançamento em agosto de 2026">
          ${gridLines}
          ${renderReferenceBandAndLines({ padLeft, plotRight, plotBottom, yOf, ceiling, histLow })}
          <line x1="${xOf(activeIdx).toFixed(1)}" y1="${padTop}" x2="${xOf(activeIdx).toFixed(1)}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1.2" stroke-dasharray="3 3" />
          ${drawInst()}
          ${drawEff()}
          <line x1="${padLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1" />
          ${xAxis}
          ${hits}
        </svg>
      </div>
      <div class="chart-legend">
        <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-effective)"></span>Menor Efetivo Semanal</span>
        <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-installment)"></span>Melhor Parcelado s/ Juros</span>
        <span class="legend-item"><span class="legend-swatch-zone"></span>Zona de Compra (≤ +10%)</span>
        <span class="legend-item" style="color:var(--text-muted)">Linha pontilhada indica intervalo sem registro público (sem valores fabricados)</span>
      </div>
      <div class="chart-inspector">
        <div class="inspector-metrics">
          <div class="inspector-kv">
            <span>Semana S${escapeHtml(w.week_number)}</span>
            <strong>${escapeHtml(w.week_label || `${w.week_start} a ${w.week_end}`)}</strong>
          </div>
          <div class="inspector-kv">
            <span>Menor Efetivo</span>
            <strong style="color:var(--chart-effective)">${escapeHtml(formatBRL(w.min_effective_brl))}</strong>
          </div>
          <div class="inspector-kv">
            <span>Melhor Parcelado s/ Juros</span>
            <strong style="color:var(--chart-installment)">${escapeHtml(formatBRL(w.min_installment_brl))}</strong>
          </div>
          <div class="inspector-kv">
            <span>Loja / Notas</span>
            <strong>${escapeHtml(w.best_store || w.notes || "Sem registro público")}</strong>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="badge ${prov.cls}">${escapeHtml(prov.label)}</span>
          ${w.in_buy_zone ? '<span class="badge badge-ok">Zona de Compra</span>' : ""}
          ${w.url ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(w.url)}">Ver referência ↗</button>` : ""}
        </div>
      </div>
    `;

    container.querySelectorAll(".chart-hit").forEach((el) => {
      const update = () => {
        const idx = Number(el.getAttribute("data-idx"));
        if (!Number.isNaN(idx) && idx !== activeIdx) {
          activeIdx = idx;
          paint();
        }
      };
      el.addEventListener("mouseenter", update);
      el.addEventListener("click", update);
    });
    container.querySelectorAll(".btn-open-url").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.getAttribute("data-url");
        if (url && onOpenUrl) onOpenUrl(url);
      });
    });
  };

  paint();
}
