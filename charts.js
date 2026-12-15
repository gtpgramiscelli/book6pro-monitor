import {
  DEFAULT_CEILING,
  DEFAULT_HISTORICAL_LOW,
  escapeHtml,
  formatBRL,
  formatCompactBRL,
  provenanceBadgeInfo,
} from "./format.js";

function computeYScale(values, ceiling, histLow) {
  const valid = values.filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0);
  valid.push(ceiling, histLow);
  const rawMin = Math.min(...valid);
  const rawMax = Math.max(...valid);
  const span = Math.max(rawMax - rawMin, 1400);
  const yMin = Math.max(0, Math.floor((rawMin - span * 0.14) / 500) * 500);
  const yMax = Math.ceil((rawMax + span * 0.14) / 500) * 500;
  return { yMin, yMax: Math.max(yMax, yMin + 1500) };
}

function buildYTicks(yMin, yMax) {
  const span = yMax - yMin;
  const rawStep = span / 4;
  const step = Math.max(500, Math.round(rawStep / 500) * 500);
  const ticks = [];
  for (let v = yMin; v <= yMax + 1; v += step) {
    ticks.push(v);
  }
  return ticks.length >= 2 ? ticks : [yMin, yMax];
}

function buildSegments(pts) {
  const solid = [];
  const bridge = [];
  let run = [];
  let lastValid = null;

  for (const p of pts) {
    if (p.y !== null) {
      if (run.length === 0 && lastValid) {
        bridge.push(
          `M ${lastValid.x.toFixed(1)} ${lastValid.y.toFixed(1)} L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
        );
      }
      run.push(p);
      lastValid = p;
    } else if (run.length > 0) {
      if (run.length >= 2) {
        solid.push(
          run
            .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
            .join(" ")
        );
      }
      run = [];
    }
  }
  if (run.length >= 2) {
    solid.push(
      run
        .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(" ")
    );
  }
  return { solid, bridge };
}

function buildAreaPath(pts, plotBottom) {
  const valid = pts.filter((p) => p.y !== null);
  if (valid.length < 2) return "";
  const line = valid
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const first = valid[0];
  const last = valid[valid.length - 1];
  return `${line} L ${last.x.toFixed(1)} ${plotBottom.toFixed(1)} L ${first.x.toFixed(1)} ${plotBottom.toFixed(1)} Z`;
}

function separateTwoY(yA, yB, minGap, minY, maxY) {
  let a = Math.max(minY, Math.min(maxY, yA));
  let b = Math.max(minY, Math.min(maxY, yB));
  if (Math.abs(b - a) < minGap) {
    const mid = (a + b) / 2;
    a = Math.max(minY, mid - minGap / 2);
    b = a + minGap;
    if (b > maxY) {
      b = maxY;
      a = Math.max(minY, b - minGap);
    }
  }
  return [a, b];
}

function renderScrubChart({
  container,
  items,
  metadata,
  seriesConfig,
  chartId,
  ariaLabel,
  getXLabel,
  getReadoutHtml,
}) {
  if (!items || !items.length) {
    container.innerHTML = `<div class="empty-state">Sem observações suficientes para desenhar o gráfico.</div>`;
    return;
  }

  const ceiling = Number(metadata?.target_ceiling_brl) || DEFAULT_CEILING;
  const histLow = Number(metadata?.historical_low_effective_brl) || DEFAULT_HISTORICAL_LOW;

  const allValues = [];
  for (const s of seriesConfig) {
    if (!s.visible) continue;
    for (const item of items) {
      const v = s.getValue(item);
      if (v != null && Number.isFinite(Number(v))) allValues.push(Number(v));
    }
  }

  const width = 360;
  const height = 212;
  const padLeft = 48;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  const { yMin, yMax } = computeYScale(allValues, ceiling, histLow);
  const yTicks = buildYTicks(yMin, yMax);
  const yOf = (val) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;
  const xOf = (idx) =>
    items.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (items.length - 1)) * plotW;

  // Pick initial active index = last item with any valid value
  let activeIdx = items.length - 1;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (seriesConfig.some((s) => s.visible && s.getValue(items[i]) != null)) {
      activeIdx = i;
      break;
    }
  }

  const computedSeries = seriesConfig.map((s) => {
    const pts = items.map((item, i) => {
      const raw = s.getValue(item);
      const val = raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
      return { x: xOf(i), y: val != null ? yOf(val) : null, val };
    });
    return { ...s, pts, segs: buildSegments(pts) };
  });

  const yCeil = yOf(ceiling);
  const yLow = yOf(histLow);
  const zoneTop = Math.max(padTop, Math.min(yCeil, plotBottom));
  const zoneBottom = Math.min(plotBottom, Math.max(yLow, zoneTop));
  const zoneH = Math.max(0, zoneBottom - zoneTop);
  const [ceilLblY, lowLblY] = separateTwoY(yCeil - 4, yLow - 4, 24, padTop + 10, plotBottom - 6);

  const gradId = `area-grad-${chartId}`;
  const primarySeries = computedSeries.find((s) => s.visible && s.area);
  const areaD = primarySeries ? buildAreaPath(primarySeries.pts, plotBottom) : "";

  const gridHtml = yTicks
    .map((t) => {
      const y = yOf(t);
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />
        <text x="${padLeft - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--chart-axis)" font-size="9.5" font-weight="500">${escapeHtml(formatCompactBRL(t))}</text>
      `;
    })
    .join("");

  const maxTicks = items.length <= 7 ? items.length : 5;
  const xStep = Math.max(1, Math.ceil((items.length - 1) / Math.max(1, maxTicks - 1)));
  const xLabelsHtml = items
    .map((item, i) => {
      const isLast = i === items.length - 1;
      const show = i === 0 || isLast || (i % xStep === 0 && items.length - 1 - i >= xStep * 0.55);
      if (!show) return "";
      const x = xOf(i);
      const anchor = i === 0 ? "start" : isLast ? "end" : "middle";
      return `<text x="${x.toFixed(1)}" y="${plotBottom + 18}" text-anchor="${anchor}" fill="var(--chart-axis)" font-size="9.5" font-weight="500">${escapeHtml(getXLabel(item, i))}</text>`;
    })
    .join("");

  const seriesSvgHtml = computedSeries
    .map((s) => {
      if (!s.visible) return "";
      const bridges = s.segs.bridge
        .map(
          (d) =>
            `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="1.3" stroke-dasharray="3 3" opacity="0.45" />`
        )
        .join("");
      const solids = s.segs.solid
        .map(
          (d) =>
            `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.strokeWidth || 2.1}" ${
              s.dashed ? 'stroke-dasharray="5 3.5"' : ""
            } stroke-linecap="round" stroke-linejoin="round" />`
        )
        .join("");
      const dots = s.pts
        .map((p) => {
          if (p.y === null) return "";
          return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${s.dotRadius || 2.6}" fill="${s.color}" stroke="var(--bg-surface)" stroke-width="1.2" />`;
        })
        .join("");
      return bridges + solids + dots;
    })
    .join("");

  const activeMarkersHtml = computedSeries
    .map((s, sIdx) => {
      if (!s.visible) return "";
      const pt = s.pts[activeIdx];
      const vis = pt && pt.y !== null ? "" : 'visibility="hidden"';
      const cx = pt ? pt.x.toFixed(1) : padLeft;
      const cy = pt && pt.y !== null ? pt.y.toFixed(1) : padTop;
      return `
        <g data-active-marker="${sIdx}" ${vis}>
          <circle cx="${cx}" cy="${cy}" r="8" fill="${s.color}" opacity="0.18" />
          <circle cx="${cx}" cy="${cy}" r="4.5" fill="${s.color}" stroke="var(--bg-surface)" stroke-width="2" />
        </g>
      `;
    })
    .join("");

  const activeX = xOf(activeIdx);

  container.innerHTML = `
    <div class="chart-readout" data-chart-readout>
      ${getReadoutHtml(items[activeIdx], activeIdx)}
    </div>
    <div class="chart-canvas-wrap" data-chart-wrap tabindex="0" aria-label="${escapeHtml(ariaLabel)}">
      <svg class="mobile-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--emerald)" stop-opacity="0.22" />
            <stop offset="100%" stop-color="var(--emerald)" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        ${gridHtml}
        <rect x="${padLeft}" y="${zoneTop.toFixed(1)}" width="${plotW.toFixed(1)}" height="${zoneH.toFixed(1)}" fill="var(--chart-zone-fill)" />
        <line x1="${padLeft}" y1="${yCeil.toFixed(1)}" x2="${plotRight}" y2="${yCeil.toFixed(1)}" stroke="var(--emerald)" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.9" />
        <line x1="${padLeft}" y1="${yLow.toFixed(1)}" x2="${plotRight}" y2="${yLow.toFixed(1)}" stroke="var(--emerald)" stroke-width="1" stroke-dasharray="2 3" opacity="0.65" />
        ${areaD ? `<path d="${areaD}" fill="url(#${gradId})" />` : ""}
        <line data-crosshair x1="${activeX.toFixed(1)}" y1="${padTop}" x2="${activeX.toFixed(1)}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1.2" stroke-dasharray="3 3" />
        ${seriesSvgHtml}
        <text x="${plotRight - 2}" y="${ceilLblY.toFixed(1)}" text-anchor="end" fill="var(--emerald)" font-size="8.8" font-weight="700" paint-order="stroke" stroke="var(--bg-surface)" stroke-width="3.5" stroke-linejoin="round">Teto +10% · ${escapeHtml(formatBRL(ceiling))}</text>
        <text x="${plotRight - 2}" y="${lowLblY.toFixed(1)}" text-anchor="end" fill="var(--emerald)" font-size="8.4" font-weight="600" opacity="0.92" paint-order="stroke" stroke="var(--bg-surface)" stroke-width="3.5" stroke-linejoin="round">Recorde · ${escapeHtml(formatBRL(histLow))}</text>
        ${activeMarkersHtml}
        <line x1="${padLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="var(--border-subtle)" stroke-width="1" />
        ${xLabelsHtml}
      </svg>
      <div class="chart-scrub-hint">Toque e arraste no gráfico para inspecionar</div>
    </div>
  `;

  const wrap = container.querySelector("[data-chart-wrap]");
  const svg = container.querySelector("svg");
  const crosshair = container.querySelector("[data-crosshair]");
  const readoutEl = container.querySelector("[data-chart-readout]");

  // Zero-rebuild 60fps scrub updater
  const updateIndex = (idx) => {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    if (clamped === activeIdx) return;
    activeIdx = clamped;
    const x = xOf(activeIdx);
    crosshair.setAttribute("x1", x.toFixed(1));
    crosshair.setAttribute("x2", x.toFixed(1));

    computedSeries.forEach((s, sIdx) => {
      if (!s.visible) return;
      const g = svg.querySelector(`[data-active-marker="${sIdx}"]`);
      if (!g) return;
      const pt = s.pts[activeIdx];
      if (!pt || pt.y === null) {
        g.setAttribute("visibility", "hidden");
      } else {
        g.removeAttribute("visibility");
        const circles = g.querySelectorAll("circle");
        circles.forEach((c) => {
          c.setAttribute("cx", pt.x.toFixed(1));
          c.setAttribute("cy", pt.y.toFixed(1));
        });
      }
    });

    readoutEl.innerHTML = getReadoutHtml(items[activeIdx], activeIdx);
  };

  const clientXToIndex = (clientX) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return activeIdx;
    const relX = ((clientX - rect.left) / rect.width) * width;
    const norm = (relX - padLeft) / Math.max(1, plotW);
    return Math.round(Math.max(0, Math.min(1, norm)) * (items.length - 1));
  };

  let scrubbing = false;

  svg.addEventListener("pointerdown", (ev) => {
    scrubbing = true;
    try {
      svg.setPointerCapture(ev.pointerId);
    } catch {
      // ignore
    }
    updateIndex(clientXToIndex(ev.clientX));
  });

  svg.addEventListener("pointermove", (ev) => {
    if (!scrubbing && ev.pointerType === "touch") return;
    if (scrubbing || ev.pointerType === "mouse") {
      updateIndex(clientXToIndex(ev.clientX));
    }
  });

  const endScrub = (ev) => {
    if (!scrubbing) return;
    scrubbing = false;
    try {
      svg.releasePointerCapture(ev.pointerId);
    } catch {
      // ignore
    }
  };
  svg.addEventListener("pointerup", endScrub);
  svg.addEventListener("pointercancel", endScrub);

  wrap.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      updateIndex(activeIdx - 1);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      updateIndex(activeIdx + 1);
    }
  });
}

export function renderWeeklyMobileChart(container, days, metadata) {
  const ceiling = Number(metadata?.target_ceiling_brl) || DEFAULT_CEILING;
  renderScrubChart({
    container,
    items: days,
    metadata,
    chartId: "weekly",
    ariaLabel: "Gráfico de preços nos últimos 7 dias",
    seriesConfig: [
      {
        key: "installment",
        color: "var(--accent)",
        strokeWidth: 2,
        dotRadius: 2.8,
        visible: true,
        getValue: (d) => d.min_installment_brl,
      },
      {
        key: "effective",
        color: "var(--emerald)",
        strokeWidth: 2.3,
        dotRadius: 3.1,
        area: true,
        visible: true,
        getValue: (d) => d.min_effective_brl,
      },
    ],
    getXLabel: (d) => (d.date_label || d.weekday_short || "").trim(),
    getReadoutHtml: (d) => {
      const prov = provenanceBadgeInfo(d.provenance);
      const inZone =
        d.in_buy_zone ||
        (d.min_effective_brl != null && Number(d.min_effective_brl) <= ceiling);
      return `
        <div class="readout-top">
          <span class="readout-date">${escapeHtml(d.weekday_short || "")} · ${escapeHtml(d.date_label || d.date)}</span>
          <span class="badge ${inZone ? "badge-ok" : prov.cls}">${escapeHtml(inZone ? "Zona de Compra" : prov.label)}</span>
        </div>
        <div class="readout-metrics">
          <div class="readout-metric">
            <span class="dot dot-emerald"></span>
            <span class="readout-label">Efetivo</span>
            <strong class="num">${escapeHtml(formatBRL(d.min_effective_brl))}</strong>
          </div>
          <div class="readout-metric">
            <span class="dot dot-blue"></span>
            <span class="readout-label">Parcelado</span>
            <strong class="num">${escapeHtml(formatBRL(d.min_installment_brl))}</strong>
          </div>
        </div>
        <div class="readout-store">${escapeHtml(d.best_store || "Sem registro público no dia")}${
          d.coupon_cashback ? ` · ${escapeHtml(d.coupon_cashback)}` : ""
        }</div>
      `;
    },
  });
}

export function renderLaunchMobileChart(container, weeks, metadata, seriesFilter = "all") {
  const ceiling = Number(metadata?.target_ceiling_brl) || DEFAULT_CEILING;
  const showEff = seriesFilter === "all" || seriesFilter === "effective";
  const showInst = seriesFilter === "all" || seriesFilter === "installment";
  const showDir = seriesFilter === "all" || seriesFilter === "direct";

  renderScrubChart({
    container,
    items: weeks,
    metadata,
    chartId: "launch",
    ariaLabel: "Evolução semanal desde o lançamento em 26 de agosto de 2026",
    seriesConfig: [
      {
        key: "direct",
        color: "var(--amber)",
        dashed: true,
        strokeWidth: 1.7,
        dotRadius: 2.2,
        visible: showDir,
        getValue: (w) => w.min_direct_brl,
      },
      {
        key: "installment",
        color: "var(--accent)",
        strokeWidth: 2,
        dotRadius: 2.6,
        visible: showInst,
        getValue: (w) => w.min_installment_brl,
      },
      {
        key: "effective",
        color: "var(--emerald)",
        strokeWidth: 2.3,
        dotRadius: 2.9,
        area: true,
        visible: showEff,
        getValue: (w) => w.min_effective_brl,
      },
    ],
    getXLabel: (w) => `S${w.week_number}`,
    getReadoutHtml: (w) => {
      const prov = provenanceBadgeInfo(w.provenance);
      const inZone =
        w.in_buy_zone ||
        (w.min_effective_brl != null && Number(w.min_effective_brl) <= ceiling);
      return `
        <div class="readout-top">
          <span class="readout-date">Semana ${escapeHtml(w.week_number)} · ${escapeHtml(w.week_label || "")}</span>
          <span class="badge ${inZone ? "badge-ok" : prov.cls}">${escapeHtml(inZone ? "Zona de Compra" : prov.label)}</span>
        </div>
        <div class="readout-metrics">
          <div class="readout-metric">
            <span class="dot dot-emerald"></span>
            <span class="readout-label">Efetivo</span>
            <strong class="num">${escapeHtml(formatBRL(w.min_effective_brl))}</strong>
          </div>
          <div class="readout-metric">
            <span class="dot dot-blue"></span>
            <span class="readout-label">Parcelado</span>
            <strong class="num">${escapeHtml(formatBRL(w.min_installment_brl))}</strong>
          </div>
          ${
            w.min_direct_brl && w.min_direct_brl !== w.min_effective_brl
              ? `<div class="readout-metric">
                  <span class="dot dot-amber"></span>
                  <span class="readout-label">Direto</span>
                  <strong class="num">${escapeHtml(formatBRL(w.min_direct_brl))}</strong>
                </div>`
              : ""
          }
        </div>
        <div class="readout-store">${escapeHtml(w.best_store || "Sem registro público")}${
          w.coupon_cashback ? ` · ${escapeHtml(w.coupon_cashback)}` : ""
        }</div>
      `;
    },
  });
}
