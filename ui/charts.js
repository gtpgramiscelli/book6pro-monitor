import {
  DEFAULT_CEILING,
  DEFAULT_HISTORICAL_LOW,
  escapeHtml,
  extractCouponFromText,
  extractCouponInfo,
  formatBRL,
  formatCompactBRL,
  formatDateTimeBRT,
  provenanceBadgeInfo,
} from "./format.js";

let chartUidCounter = 0;

function nextChartUid(prefix) {
  chartUidCounter += 1;
  return `${prefix}-${chartUidCounter}`;
}

function computeYScale(values, ceiling, histLow) {
  const valid = values.filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (Number.isFinite(ceiling) && ceiling > 0) valid.push(ceiling);
  if (Number.isFinite(histLow) && histLow > 0) valid.push(histLow);
  if (valid.length === 0) return { yMin: 7500, yMax: 15000 };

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

function buildPolylineSegments(points, plotBottom) {
  const solidPaths = [];
  const bridgePaths = [];
  const areaPaths = [];
  let current = [];
  let lastValid = null;

  const flush = () => {
    if (current.length >= 2) {
      const lineD = current
        .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(" ");
      solidPaths.push(lineD);
      if (plotBottom != null) {
        const first = current[0];
        const last = current[current.length - 1];
        areaPaths.push(
          `${lineD} L ${last.x.toFixed(1)} ${plotBottom.toFixed(1)} L ${first.x.toFixed(1)} ${plotBottom.toFixed(1)} Z`
        );
      }
    }
    current = [];
  };

  for (const pt of points) {
    if (pt.y !== null && pt.y !== undefined && Number.isFinite(pt.y)) {
      if (current.length === 0 && lastValid) {
        bridgePaths.push(
          `M ${lastValid.x.toFixed(1)} ${lastValid.y.toFixed(1)} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
        );
      }
      current.push(pt);
      lastValid = pt;
    } else if (current.length > 0) {
      flush();
    }
  }
  flush();
  return { solidPaths, bridgePaths, areaPaths };
}

/**
 * Guarantees strict minimum vertical separation (default 30px) between two 2-line reference labels
 * while keeping both safely inside [minBound, maxBound].
 */
function separateTwoY(yTop, yBottom, minGap = 30, minBound = 16, maxBound = 260) {
  let a = Math.min(yTop, yBottom);
  let b = Math.max(yTop, yBottom);

  if (b - a < minGap) {
    const mid = (a + b) / 2;
    a = mid - minGap / 2;
    b = mid + minGap / 2;
  }
  if (b > maxBound) {
    b = maxBound;
    a = Math.min(a, b - minGap);
  }
  if (a < minBound) {
    a = minBound;
    b = Math.max(b, a + minGap);
  }
  if (b > maxBound) {
    b = maxBound;
  }
  return yTop <= yBottom ? [a, b] : [b, a];
}

function renderReferenceBandAndLines({
  padLeft,
  plotRight,
  padTop,
  plotBottom,
  yOf,
  ceiling,
  histLow,
}) {
  const yCeil = yOf(ceiling);
  const yLow = yOf(histLow);
  const zoneTop = Math.max(padTop, Math.min(yCeil, plotBottom));
  const zoneBottom = Math.min(plotBottom, Math.max(yLow, zoneTop));
  const zoneHeight = Math.max(0, zoneBottom - zoneTop);

  const [labelCeilY, labelLowY] = separateTwoY(yCeil, yLow, 30, padTop + 8, plotBottom - 18);

  const ceilLeader =
    Math.abs(labelCeilY - yCeil) > 2
      ? `<path d="M ${plotRight} ${yCeil.toFixed(1)} L ${(plotRight + 5).toFixed(1)} ${(labelCeilY + 4).toFixed(1)}" fill="none" stroke="var(--emerald-bright)" stroke-width="1" opacity="0.7" />`
      : "";
  const lowLeader =
    Math.abs(labelLowY - yLow) > 2
      ? `<path d="M ${plotRight} ${yLow.toFixed(1)} L ${(plotRight + 5).toFixed(1)} ${(labelLowY + 4).toFixed(1)}" fill="none" stroke="var(--emerald)" stroke-width="1" opacity="0.65" />`
      : "";

  return `
    <rect x="${padLeft}" y="${zoneTop.toFixed(1)}" width="${(plotRight - padLeft).toFixed(1)}" height="${zoneHeight.toFixed(1)}" fill="var(--chart-zone-fill)" />
    <line x1="${padLeft}" y1="${yCeil.toFixed(1)}" x2="${plotRight}" y2="${yCeil.toFixed(1)}" stroke="var(--emerald-bright)" stroke-width="1.35" stroke-dasharray="5 4" />
    <line x1="${padLeft}" y1="${yLow.toFixed(1)}" x2="${plotRight}" y2="${yLow.toFixed(1)}" stroke="var(--emerald)" stroke-width="1.15" stroke-dasharray="3 3" opacity="0.82" />
    ${ceilLeader}
    ${lowLeader}
    <text x="${plotRight + 8}" y="${(labelCeilY + 3).toFixed(1)}" fill="var(--emerald-text)" font-size="10.5" font-weight="700">Teto +10%</text>
    <text x="${plotRight + 8}" y="${(labelCeilY + 14.5).toFixed(1)}" fill="var(--chart-axis)" font-size="10" class="num">${escapeHtml(formatBRL(ceiling))}</text>
    <text x="${plotRight + 8}" y="${(labelLowY + 3).toFixed(1)}" fill="var(--emerald-text)" font-size="10.5" font-weight="600" opacity="0.92">Menor Hist.</text>
    <text x="${plotRight + 8}" y="${(labelLowY + 14.5).toFixed(1)}" fill="var(--chart-axis)" font-size="10" class="num">${escapeHtml(formatBRL(histLow))}</text>
  `;
}

function couponChipSmallHtml(couponStr) {
  const info = extractCouponInfo(couponStr);
  if (!info || !info.copyable) return "";
  return `
    <button type="button" class="coupon-chip btn-copy-coupon" data-coupon="${escapeHtml(info.code)}" title="Copiar cupom ${escapeHtml(info.code)}">
      <span>${escapeHtml(info.code)}</span>
      <svg class="coupon-chip-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <rect x="5" y="5" width="8.5" height="9" rx="1.5" />
        <path d="M3.5 11H3a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 3 2h5.5A1.5 1.5 0 0 1 10 3.5V4" />
      </svg>
    </button>
  `;
}

/**
 * Shared 60fps decoupled interactive chart host.
 * Builds SVG DOM ONCE and updates ONLY active SVG attributes, floating tooltip, and inspector DOM.
 */
function mountDecoupledChart({
  container,
  width,
  height,
  padLeft,
  padRight,
  padTop,
  padBottom,
  count,
  xOf,
  initialIndex,
  ariaLabel,
  staticSvgInner,
  activeSeriesConfigs, // [{ id, pts, color, radius, hasHalo }]
  legendHtml,
  buildTooltipHtml,
  buildInspectorHtml,
  onOpenUrl,
  onCopyCoupon,
}) {
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  let activeIdx = Math.max(0, Math.min(count - 1, initialIndex));
  let tooltipVisible = false;

  const activeDotsSvg = activeSeriesConfigs
    .map(
      (s) => `
      ${
        s.hasHalo
          ? `<circle data-halo="${s.id}" cx="-100" cy="-100" r="${s.radius + 5.5}" fill="${s.color}" opacity="0" pointer-events="none" />`
          : ""
      }
      <circle data-active="${s.id}" class="chart-active-dot" cx="-100" cy="-100" r="${s.radius + 2.4}" fill="${s.color}" stroke="var(--bg-surface)" stroke-width="2.2" opacity="0" pointer-events="none" />
    `
    )
    .join("");

  container.innerHTML = `
    <div class="chart-wrap" tabindex="0" role="region" aria-label="${escapeHtml(ariaLabel)} — use setas esquerda e direita para navegar">
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">
        ${staticSvgInner}
        <g class="chart-active-layer" pointer-events="none">
          <line class="chart-crosshair" x1="${xOf(activeIdx).toFixed(1)}" y1="${padTop}" x2="${xOf(activeIdx).toFixed(1)}" y2="${plotBottom}" stroke="var(--chart-crosshair)" stroke-width="1.2" stroke-dasharray="3 3" />
          ${activeDotsSvg}
        </g>
        <rect class="chart-scrub-layer" x="${padLeft}" y="${padTop}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair" />
      </svg>
      <div class="chart-tooltip" aria-hidden="true"></div>
    </div>
    <div class="chart-legend">
      <div class="chart-legend-items">${legendHtml}</div>
      <span class="chart-kbd-hint">Use <kbd>←</kbd> <kbd>→</kbd> para navegar</span>
    </div>
    <div class="chart-inspector"></div>
  `;

  const wrapEl = container.querySelector(".chart-wrap");
  const svgEl = container.querySelector(".chart-svg");
  const scrubEl = container.querySelector(".chart-scrub-layer");
  const crosshairEl = container.querySelector(".chart-crosshair");
  const tooltipEl = container.querySelector(".chart-tooltip");
  const inspectorEl = container.querySelector(".chart-inspector");

  const activeEls = activeSeriesConfigs.map((s) => ({
    ...s,
    dotEl: container.querySelector(`[data-active="${s.id}"]`),
    haloEl: s.hasHalo ? container.querySelector(`[data-halo="${s.id}"]`) : null,
  }));

  const bindInspectorActions = () => {
    inspectorEl.querySelectorAll(".btn-open-url").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.getAttribute("data-url");
        if (url && onOpenUrl) onOpenUrl(url);
      });
    });
    inspectorEl.querySelectorAll(".btn-copy-coupon").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-coupon");
        if (code && onCopyCoupon) onCopyCoupon(code, btn);
      });
    });
  };

  const positionTooltip = (idx) => {
    if (!tooltipVisible || !svgEl || !wrapEl) return;
    const svgRect = svgEl.getBoundingClientRect();
    const wrapRect = wrapEl.getBoundingClientRect();
    if (!svgRect.width || !svgRect.height) return;

    const scaleX = svgRect.width / width;
    const scaleY = svgRect.height / height;
    const pxX = xOf(idx) * scaleX;

    // Pick anchor Y from highest-priority visible series (last in paint order)
    let anchorSvgY = padTop + plotH * 0.35;
    for (let sIdx = activeSeriesConfigs.length - 1; sIdx >= 0; sIdx -= 1) {
      const pt = activeSeriesConfigs[sIdx].pts[idx];
      if (pt && pt.y !== null && pt.y !== undefined) {
        anchorSvgY = pt.y;
        break;
      }
    }
    const pxY = anchorSvgY * scaleY;

    const ttW = tooltipEl.offsetWidth || 220;
    const ttH = tooltipEl.offsetHeight || 110;
    const offset = 14;

    let left = pxX + offset;
    if (left + ttW > wrapRect.width - 8) {
      left = pxX - ttW - offset;
    }
    left = Math.max(8, Math.min(left, wrapRect.width - ttW - 8));

    let top = pxY - ttH * 0.45;
    top = Math.max(8, Math.min(top, Math.max(8, svgRect.height - ttH - 8)));

    tooltipEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  };

  const updateActive = (idx, showTooltip = false) => {
    activeIdx = Math.max(0, Math.min(count - 1, idx));
    const ax = xOf(activeIdx).toFixed(1);
    if (crosshairEl) {
      crosshairEl.setAttribute("x1", ax);
      crosshairEl.setAttribute("x2", ax);
    }

    for (const s of activeEls) {
      const pt = s.pts[activeIdx];
      if (pt && pt.y !== null && pt.y !== undefined && Number.isFinite(pt.y)) {
        const cx = pt.x.toFixed(1);
        const cy = pt.y.toFixed(1);
        if (s.dotEl) {
          s.dotEl.setAttribute("cx", cx);
          s.dotEl.setAttribute("cy", cy);
          s.dotEl.setAttribute("opacity", "1");
        }
        if (s.haloEl) {
          s.haloEl.setAttribute("cx", cx);
          s.haloEl.setAttribute("cy", cy);
          s.haloEl.setAttribute("opacity", "0.22");
        }
      } else {
        if (s.dotEl) s.dotEl.setAttribute("opacity", "0");
        if (s.haloEl) s.haloEl.setAttribute("opacity", "0");
      }
    }

    inspectorEl.innerHTML = buildInspectorHtml(activeIdx);
    bindInspectorActions();

    if (showTooltip) {
      tooltipEl.innerHTML = buildTooltipHtml(activeIdx);
      tooltipVisible = true;
      tooltipEl.classList.add("visible");
      positionTooltip(activeIdx);
    }
  };

  const hideTooltip = () => {
    tooltipVisible = false;
    tooltipEl.classList.remove("visible");
  };

  const indexFromPointerEvent = (ev) => {
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width) return activeIdx;
    const svgX = ((ev.clientX - rect.left) / rect.width) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < count; i += 1) {
      const d = Math.abs(xOf(i) - svgX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  if (scrubEl) {
    scrubEl.addEventListener("pointermove", (ev) => {
      const idx = indexFromPointerEvent(ev);
      if (idx !== activeIdx || !tooltipVisible) {
        updateActive(idx, true);
      } else {
        positionTooltip(idx);
      }
    });
    scrubEl.addEventListener("pointerdown", (ev) => {
      const idx = indexFromPointerEvent(ev);
      updateActive(idx, true);
    });
    scrubEl.addEventListener("pointerleave", hideTooltip);
  }

  wrapEl.addEventListener("mouseleave", hideTooltip);
  wrapEl.addEventListener("blur", hideTooltip);
  wrapEl.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      updateActive(Math.max(0, activeIdx - 1), true);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      updateActive(Math.min(count - 1, activeIdx + 1), true);
    } else if (ev.key === "Home") {
      ev.preventDefault();
      updateActive(0, true);
    } else if (ev.key === "End") {
      ev.preventDefault();
      updateActive(count - 1, true);
    } else if (ev.key === "Escape") {
      hideTooltip();
    }
  });

  // Initial paint of active marker & inspector (without floating tooltip covering chart at rest)
  updateActive(activeIdx, false);
}

function drawStaticSeries(segs, pts, color, { dashed = false, radius = 3.8, strokeWidth = 2.2, areaGradId = null, highlightBuyZone = false } = {}) {
  const areaSvg = areaGradId
    ? segs.areaPaths.map((d) => `<path d="${d}" fill="url(#${areaGradId})" pointer-events="none" />`).join("")
    : "";
  const bridgeSvg = segs.bridgePaths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.3" stroke-dasharray="3 4" opacity="0.42" />`
    )
    .join("");
  const solidSvg = segs.solidPaths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" ${
          dashed ? 'stroke-dasharray="6 4"' : ""
        } stroke-linecap="round" stroke-linejoin="round" />`
    )
    .join("");
  const dotsSvg = pts
    .map((p) => {
      if (p.y === null || p.y === undefined) return "";
      const fill = highlightBuyZone && p.inZone ? "var(--emerald-bright)" : color;
      const ring =
        highlightBuyZone && p.inZone
          ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${radius + 3.4}" fill="var(--emerald-bright)" opacity="0.20" />`
          : "";
      return `${ring}<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="var(--bg-surface)" stroke-width="1.5" />`;
    })
    .join("");

  return areaSvg + bridgeSvg + solidSvg + dotsSvg;
}

function smartXAnchor(x, padLeft, plotRight) {
  if (x - padLeft < 20) return "start";
  if (plotRight - x < 20) return "end";
  return "middle";
}

export function renderOverviewChart(container, entries, metadata, seriesFilter, selectedIndex, onOpenUrl, onCopyCoupon) {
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
  const height = 285;
  const padLeft = 64;
  const padRight = 104;
  const padTop = 16;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  const { yMin, yMax } = computeYScale(values, ceiling, histLow);
  const yTicks = buildYTicks(yMin, yMax, 5);
  const yOf = (val) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;
  const xOf = (idx) =>
    entries.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (entries.length - 1)) * plotW;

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

  const effSegs = buildPolylineSegments(effPts, plotBottom);
  const instSegs = buildPolylineSegments(instPts, plotBottom);
  const dirSegs = buildPolylineSegments(dirPts, plotBottom);

  const gradId = nextChartUid("ov-grad");
  const primaryColor = showEff
    ? "var(--chart-effective)"
    : showInst
      ? "var(--chart-installment)"
      : "var(--chart-direct)";

  const gridLines = yTicks
    .map((t) => {
      const y = yOf(t);
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />
        <text x="${padLeft - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--chart-axis)" font-size="10.5" class="num">${escapeHtml(formatCompactBRL(t))}</text>
      `;
    })
    .join("");

  const xLabelsArr = [];
  let lastLabeledX = -Infinity;
  const lastX = xOf(entries.length - 1);
  for (let i = 0; i < entries.length; i += 1) {
    const x = xOf(i);
    const isFirst = i === 0;
    const isLast = i === entries.length - 1;
    if (!isFirst && !isLast) {
      if (x - lastLabeledX < 88 || lastX - x < 98) continue;
    }
    lastLabeledX = x;
    const anchor = smartXAnchor(x, padLeft, plotRight);
    const lbl = entries[i].date_label || String(entries[i].timestamp || "").slice(5, 10);
    xLabelsArr.push(
      `<text x="${x.toFixed(1)}" y="${plotBottom + 19}" text-anchor="${anchor}" fill="var(--chart-axis)" font-size="10.5" class="num">${escapeHtml(lbl)}</text>`
    );
  }
  const xLabels = xLabelsArr.join("");

  const staticSvgInner = `
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${primaryColor}" stop-opacity="0.16" />
        <stop offset="100%" stop-color="${primaryColor}" stop-opacity="0" />
      </linearGradient>
    </defs>
    ${gridLines}
    ${renderReferenceBandAndLines({ padLeft, plotRight, padTop, plotBottom, yOf, ceiling, histLow })}
    ${showDir ? drawStaticSeries(dirSegs, dirPts, "var(--chart-direct)", { dashed: true, radius: 3.2, strokeWidth: 1.9, areaGradId: !showEff && !showInst ? gradId : null }) : ""}
    ${showInst ? drawStaticSeries(instSegs, instPts, "var(--chart-installment)", { radius: 3.7, strokeWidth: 2.1, areaGradId: !showEff ? gradId : null }) : ""}
    ${showEff ? drawStaticSeries(effSegs, effPts, "var(--chart-effective)", { radius: 4.1, strokeWidth: 2.35, areaGradId: gradId }) : ""}
    <line x1="${padLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1" />
    ${xLabels}
  `;

  const activeSeriesConfigs = [];
  if (showDir) activeSeriesConfigs.push({ id: "dir", pts: dirPts, color: "var(--chart-direct)", radius: 3.2, hasHalo: !showEff && !showInst });
  if (showInst) activeSeriesConfigs.push({ id: "inst", pts: instPts, color: "var(--chart-installment)", radius: 3.7, hasHalo: !showEff });
  if (showEff) activeSeriesConfigs.push({ id: "eff", pts: effPts, color: "var(--chart-effective)", radius: 4.1, hasHalo: true });

  const initialIdx =
    typeof selectedIndex === "number" && selectedIndex >= 0 && selectedIndex < entries.length
      ? selectedIndex
      : entries.length - 1;

  const legendHtml = `
    ${showEff ? '<span class="legend-item"><span class="legend-swatch" style="background:var(--chart-effective)"></span>Efetivo c/ cashback</span>' : ""}
    ${showInst ? '<span class="legend-item"><span class="legend-swatch" style="background:var(--chart-installment)"></span>Parcelado s/ juros</span>' : ""}
    ${showDir ? '<span class="legend-item"><span class="legend-swatch-dashed"></span>Direto s/ cashback</span>' : ""}
    <span class="legend-item"><span class="legend-swatch-zone"></span>Zona de Compra (≤ +10%)</span>
  `;

  mountDecoupledChart({
    container,
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    count: entries.length,
    xOf,
    initialIndex: initialIdx,
    ariaLabel: "Histórico de preços auditados do Samsung Galaxy Book6 Pro 16",
    staticSvgInner,
    activeSeriesConfigs,
    legendHtml,
    onOpenUrl,
    onCopyCoupon,
    buildTooltipHtml: (idx) => {
      const e = entries[idx];
      const bestOffer = e.best_offer || {};
      const inZone =
        (e.best_effective_brl != null && Number(e.best_effective_brl) <= ceiling) ||
        (e.best_installment_brl != null && Number(e.best_installment_brl) <= ceiling);
      return `
        <div class="tt-head">
          <span class="tt-title">${escapeHtml(e.date_label || formatDateTimeBRT(e.timestamp))}</span>
          ${inZone ? '<span class="badge badge-ok">Zona</span>' : ""}
        </div>
        <div class="tt-rows">
          ${showEff ? `<div class="tt-row"><span class="tt-key"><span class="tt-dot" style="background:var(--chart-effective)"></span>Efetivo</span><span class="tt-val">${escapeHtml(formatBRL(e.best_effective_brl))}</span></div>` : ""}
          ${showInst ? `<div class="tt-row"><span class="tt-key"><span class="tt-dot" style="background:var(--chart-installment)"></span>Parcelado</span><span class="tt-val">${escapeHtml(formatBRL(e.best_installment_brl))}</span></div>` : ""}
          ${showDir ? `<div class="tt-row"><span class="tt-key"><span class="tt-dot" style="background:var(--chart-direct)"></span>Direto</span><span class="tt-val">${escapeHtml(formatBRL(e.best_direct_brl))}</span></div>` : ""}
        </div>
        <div class="tt-foot">${escapeHtml(bestOffer.store || "—")}${bestOffer.coupon ? ` · ${escapeHtml(bestOffer.coupon)}` : ""}</div>
      `;
    },
    buildInspectorHtml: (idx) => {
      const e = entries[idx];
      const bestOffer = e.best_offer || {};
      const instOffer = e.best_installment_offer || {};
      const inZone =
        (e.best_effective_brl != null && Number(e.best_effective_brl) <= ceiling) ||
        (e.best_installment_brl != null && Number(e.best_installment_brl) <= ceiling);
      const provLabel = e.source_type === "scheduled_check" ? "Coleta própria" : "Histórico verificado";
      const provCls = e.source_type === "scheduled_check" ? "badge-ok" : "badge-info";
      const offerUrl = bestOffer.url || instOffer.url || "";
      const couponChip = couponChipSmallHtml(bestOffer.coupon);

      return `
        <div class="inspector-metrics">
          <div class="inspector-kv">
            <span>Observação</span>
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
            <span>Loja</span>
            <strong>${escapeHtml(bestOffer.store || "—")}</strong>
          </div>
        </div>
        <div class="inspector-actions">
          ${couponChip}
          <span class="badge ${provCls}">${escapeHtml(provLabel)}</span>
          ${inZone ? '<span class="badge badge-ok">Zona de Compra</span>' : ""}
          ${offerUrl ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(offerUrl)}">Ver oferta ↗</button>` : ""}
        </div>
      `;
    },
  });
}

export function renderWeeklyDailyChart(container, last7Days, metadata, onOpenUrl, onCopyCoupon) {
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
  const height = 275;
  const padLeft = 64;
  const padRight = 104;
  const padTop = 16;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  const { yMin, yMax } = computeYScale(values, ceiling, histLow);
  const yTicks = buildYTicks(yMin, yMax, 5);
  const yOf = (val) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;
  const xOf = (idx) =>
    last7Days.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (last7Days.length - 1)) * plotW;

  let initialIdx = last7Days.length - 1;
  for (let i = last7Days.length - 1; i >= 0; i -= 1) {
    if (last7Days[i].min_effective_brl != null) {
      initialIdx = i;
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

  const effSegs = buildPolylineSegments(effPts, plotBottom);
  const instSegs = buildPolylineSegments(instPts, plotBottom);
  const gradId = nextChartUid("wk-grad");

  const gridLines = yTicks
    .map((t) => {
      const y = yOf(t);
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />
        <text x="${padLeft - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--chart-axis)" font-size="10.5" class="num">${escapeHtml(formatCompactBRL(t))}</text>
      `;
    })
    .join("");

  const xLabels = last7Days
    .map((d, i) => {
      const x = xOf(i);
      const anchor = smartXAnchor(x, padLeft, plotRight);
      const hasData = d.min_effective_brl != null;
      return `
        <text x="${x.toFixed(1)}" y="${plotBottom + 17}" text-anchor="${anchor}" fill="${hasData ? "var(--text-primary)" : "var(--chart-axis)"}" font-size="11" font-weight="${hasData ? "600" : "400"}">${escapeHtml(d.weekday_short || "")}</text>
        <text x="${x.toFixed(1)}" y="${plotBottom + 31}" text-anchor="${anchor}" fill="var(--chart-axis)" font-size="10" class="num">${escapeHtml(d.date_label || "")}</text>
        ${!hasData ? `<circle cx="${x.toFixed(1)}" cy="${plotBottom - 3}" r="3" fill="var(--border-strong)" />` : ""}
      `;
    })
    .join("");

  const staticSvgInner = `
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--chart-effective)" stop-opacity="0.16" />
        <stop offset="100%" stop-color="var(--chart-effective)" stop-opacity="0" />
      </linearGradient>
    </defs>
    ${gridLines}
    ${renderReferenceBandAndLines({ padLeft, plotRight, padTop, plotBottom, yOf, ceiling, histLow })}
    ${drawStaticSeries(instSegs, instPts, "var(--chart-installment)", { radius: 4, strokeWidth: 2.2 })}
    ${drawStaticSeries(effSegs, effPts, "var(--chart-effective)", { radius: 4.5, strokeWidth: 2.4, areaGradId: gradId })}
    <line x1="${padLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1" />
    ${xLabels}
  `;

  const legendHtml = `
    <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-effective)"></span>Menor Efetivo no Dia</span>
    <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-installment)"></span>Melhor Parcelado s/ Juros</span>
    <span class="legend-item"><span class="legend-swatch-zone"></span>Zona de Compra (≤ +10%)</span>
  `;

  mountDecoupledChart({
    container,
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    count: last7Days.length,
    xOf,
    initialIndex: initialIdx,
    ariaLabel: "Evolução diária dos últimos 7 dias",
    staticSvgInner,
    activeSeriesConfigs: [
      { id: "inst", pts: instPts, color: "var(--chart-installment)", radius: 4, hasHalo: false },
      { id: "eff", pts: effPts, color: "var(--chart-effective)", radius: 4.5, hasHalo: true },
    ],
    legendHtml,
    onOpenUrl,
    onCopyCoupon,
    buildTooltipHtml: (idx) => {
      const d = last7Days[idx];
      return `
        <div class="tt-head">
          <span class="tt-title">${escapeHtml(d.weekday_short || "")} · ${escapeHtml(d.date_label || d.date || "")}</span>
          ${d.in_buy_zone ? '<span class="badge badge-ok">Zona</span>' : ""}
        </div>
        <div class="tt-rows">
          <div class="tt-row"><span class="tt-key"><span class="tt-dot" style="background:var(--chart-effective)"></span>Efetivo</span><span class="tt-val">${escapeHtml(formatBRL(d.min_effective_brl))}</span></div>
          <div class="tt-row"><span class="tt-key"><span class="tt-dot" style="background:var(--chart-installment)"></span>Parcelado</span><span class="tt-val">${escapeHtml(formatBRL(d.min_installment_brl))}</span></div>
        </div>
        <div class="tt-foot">${escapeHtml(d.best_store || "Sem coleta no dia")}</div>
      `;
    },
    buildInspectorHtml: (idx) => {
      const d = last7Days[idx];
      const prov = provenanceBadgeInfo(d.provenance);
      const parsedCoupon = extractCouponFromText(d.coupon_cashback);
      return `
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
            <span>Loja</span>
            <strong>${escapeHtml(d.best_store || "Sem coleta no dia")}</strong>
          </div>
        </div>
        <div class="inspector-actions">
          ${parsedCoupon ? couponChipSmallHtml(parsedCoupon.code) : ""}
          <span class="badge ${prov.cls}">${escapeHtml(prov.label)}</span>
          ${d.url ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(d.url)}">Ver oferta ↗</button>` : ""}
        </div>
      `;
    },
  });
}

export function renderSinceLaunchChart(container, weeks, metadata, onOpenUrl, onCopyCoupon) {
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
  const height = 295;
  const padLeft = 64;
  const padRight = 104;
  const padTop = 16;
  const padBottom = 44;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const plotRight = padLeft + plotW;
  const plotBottom = padTop + plotH;

  const { yMin, yMax } = computeYScale(values, ceiling, histLow);
  const yTicks = buildYTicks(yMin, yMax, 5);
  const yOf = (val) => padTop + ((yMax - val) / (yMax - yMin)) * plotH;
  const xOf = (idx) =>
    weeks.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (weeks.length - 1)) * plotW;

  let initialIdx = weeks.length - 1;
  for (let i = weeks.length - 1; i >= 0; i -= 1) {
    if (weeks[i].min_effective_brl != null) {
      initialIdx = i;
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

  const effSegs = buildPolylineSegments(effPts, plotBottom);
  const instSegs = buildPolylineSegments(instPts, plotBottom);
  const gradId = nextChartUid("ln-grad");

  const gridLines = yTicks
    .map((t) => {
      const y = yOf(t);
      return `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${plotRight}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" />
        <text x="${padLeft - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--chart-axis)" font-size="10.5" class="num">${escapeHtml(formatCompactBRL(t))}</text>
      `;
    })
    .join("");

  const xAxisArr = [];
  let lastWeekLblX = -Infinity;
  const lastWeekX = xOf(weeks.length - 1);
  for (let i = 0; i < weeks.length; i += 1) {
    const w = weeks[i];
    const x = xOf(i);
    const hasData = w.min_effective_brl != null;
    const isFirst = i === 0;
    const isLast = i === weeks.length - 1;
    const showLbl = isFirst || isLast || (x - lastWeekLblX >= 72 && lastWeekX - x >= 68);
    if (showLbl) lastWeekLblX = x;
    const anchor = smartXAnchor(x, padLeft, plotRight);
    const startLbl = String(w.week_label || "").split(/[–-]/)[0] || `S${w.week_number}`;
    xAxisArr.push(`
      ${!hasData ? `<line x1="${x.toFixed(1)}" y1="${plotBottom - 7}" x2="${x.toFixed(1)}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1.5" />` : ""}
      ${
        showLbl
          ? `<text x="${x.toFixed(1)}" y="${plotBottom + 17}" text-anchor="${anchor}" fill="var(--chart-axis)" font-size="10.5" font-weight="600" class="num">S${escapeHtml(w.week_number)}</text>
             <text x="${x.toFixed(1)}" y="${plotBottom + 31}" text-anchor="${anchor}" fill="var(--chart-axis)" font-size="9.5" class="num">${escapeHtml(startLbl)}</text>`
          : ""
      }
    `);
  }
  const xAxis = xAxisArr.join("");

  const staticSvgInner = `
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--chart-effective)" stop-opacity="0.16" />
        <stop offset="100%" stop-color="var(--chart-effective)" stop-opacity="0" />
      </linearGradient>
    </defs>
    ${gridLines}
    ${renderReferenceBandAndLines({ padLeft, plotRight, padTop, plotBottom, yOf, ceiling, histLow })}
    ${drawStaticSeries(instSegs, instPts, "var(--chart-installment)", { radius: 3.6, strokeWidth: 2 })}
    ${drawStaticSeries(effSegs, effPts, "var(--chart-effective)", { radius: 4.3, strokeWidth: 2.35, areaGradId: gradId, highlightBuyZone: true })}
    <line x1="${padLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="var(--border-strong)" stroke-width="1" />
    ${xAxis}
  `;

  const legendHtml = `
    <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-effective)"></span>Menor Efetivo Semanal</span>
    <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-installment)"></span>Melhor Parcelado s/ Juros</span>
    <span class="legend-item"><span class="legend-swatch-zone"></span>Zona de Compra (≤ +10%)</span>
    <span class="legend-item" style="color:var(--text-muted)">Tracejado = intervalo sem registro público</span>
  `;

  mountDecoupledChart({
    container,
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    count: weeks.length,
    xOf,
    initialIndex: initialIdx,
    ariaLabel: "Evolução semanal desde o lançamento em agosto de 2026",
    staticSvgInner,
    activeSeriesConfigs: [
      { id: "inst", pts: instPts, color: "var(--chart-installment)", radius: 3.6, hasHalo: false },
      { id: "eff", pts: effPts, color: "var(--chart-effective)", radius: 4.3, hasHalo: true },
    ],
    legendHtml,
    onOpenUrl,
    onCopyCoupon,
    buildTooltipHtml: (idx) => {
      const w = weeks[idx];
      return `
        <div class="tt-head">
          <span class="tt-title">S${escapeHtml(w.week_number)} · ${escapeHtml(w.week_label || "")}</span>
          ${w.in_buy_zone ? '<span class="badge badge-ok">Zona</span>' : ""}
        </div>
        <div class="tt-rows">
          <div class="tt-row"><span class="tt-key"><span class="tt-dot" style="background:var(--chart-effective)"></span>Efetivo</span><span class="tt-val">${escapeHtml(formatBRL(w.min_effective_brl))}</span></div>
          <div class="tt-row"><span class="tt-key"><span class="tt-dot" style="background:var(--chart-installment)"></span>Parcelado</span><span class="tt-val">${escapeHtml(formatBRL(w.min_installment_brl))}</span></div>
        </div>
        <div class="tt-foot">${escapeHtml(w.best_store || "Sem registro público")}</div>
      `;
    },
    buildInspectorHtml: (idx) => {
      const w = weeks[idx];
      const prov = provenanceBadgeInfo(w.provenance);
      const parsedCoupon = extractCouponFromText(w.coupon_cashback);
      return `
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
            <span>Loja</span>
            <strong>${escapeHtml(w.best_store || "Sem registro público")}</strong>
          </div>
        </div>
        <div class="inspector-actions">
          ${parsedCoupon ? couponChipSmallHtml(parsedCoupon.code) : ""}
          <span class="badge ${prov.cls}">${escapeHtml(prov.label)}</span>
          ${w.in_buy_zone ? '<span class="badge badge-ok">Zona de Compra</span>' : ""}
          ${w.url ? `<button type="button" class="btn btn-ghost btn-open-url" data-url="${escapeHtml(w.url)}">Ver referência ↗</button>` : ""}
        </div>
      `;
    },
  });
}
