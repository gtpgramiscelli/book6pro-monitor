export const DEFAULT_HISTORICAL_LOW = 8254.7;
export const DEFAULT_HISTORICAL_LOW_DIRECT = 8893.0;
export const DEFAULT_CEILING = 9080.17;
export const DEFAULT_MARGIN_PCT = 0.1;

export const STORE_QUICK_LINKS = [
  {
    name: "Mercado Livre (MLB78224604)",
    short: "Mercado Livre",
    url: "https://www.mercadolivre.com.br/notebook-samsung-galaxy-book6-pro-16-amoled-copilot-pc-windows-11-home-ultra-x7-32gb-1tb-ssd-arc-b390-159-kg/p/MLB78224604",
  },
  {
    name: "Samsung Shop BR",
    short: "Samsung Shop",
    url: "https://shop.samsung.com/br/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p",
  },
  {
    name: "Magazine Luiza",
    short: "Magalu",
    url: "https://www.magazineluiza.com.br/notebook-samsung-galaxy-book6-pro-16-amoled-copilot-pc-windows-11-home-ultra-x7-32gb-1tb-ssd-arc-b390-1-59-kg/p/je85dd67k9/in/nsbo/",
  },
  {
    name: "Amazon BR",
    short: "Amazon BR",
    url: "https://www.amazon.com.br/s?k=NP960XJG-LG1BR",
  },
  {
    name: "Inter Shop",
    short: "Inter Shop",
    url: "https://shopping.inter.co/Notebook-Samsung-Galaxy-Book6/pa/ea5c2894-1f2e-42d7-bccc-e6f340475679",
  },
  {
    name: "Qual Notebook Comprar",
    short: "QNC",
    url: "https://quenotebookcomprar.com.br/samsung-galaxy-book6-pro-np960xjg-lg1br/",
  },
  {
    name: "Bench Promos",
    short: "Bench Promos",
    url: "https://benchpromos.com.br/notebooks/notebook-samsung-galaxy-book6-pro-16-np960xjglg1br-intel-core-ultra-x7-358h-32gb-ram-1tb-ssd-windows-11-home",
  },
];

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const pctFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

export function formatBRL(value) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "—";
  }
  return brlFormatter.format(Number(value)).replace(/\u00a0/g, " ");
}

export function formatSignedBRL(value) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  if (n > 0) return `+${formatBRL(n)}`;
  if (n < 0) return `-${formatBRL(Math.abs(n))}`;
  return formatBRL(0);
}

export function formatSignedPct(value) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}${pctFormatter.format(Math.abs(n))}%`;
}

export function formatPct(value) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  if (Number.isInteger(n)) return `${n}%`;
  return `${pctFormatter.format(n)}%`;
}

export function formatCompactBRL(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const n = Number(value);
  if (n >= 1000) {
    const k = n / 1000;
    const str = Number.isInteger(k) ? `${k}k` : `${k.toFixed(1).replace(".", ",")}k`;
    return `R$ ${str}`;
  }
  return formatBRL(n);
}

export function formatDateTimeBRT(isoStr) {
  if (!isoStr) return "—";
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return String(isoStr);
    const fmt = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${fmt.format(dt)} BRT`;
  } catch {
    return String(isoStr);
  }
}

export function formatTimeShortBRT(isoStr) {
  if (!isoStr) return "—";
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return String(isoStr);
    const fmt = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    return fmt.format(dt);
  } catch {
    return String(isoStr);
  }
}

export function formatHourOnlyBRT(isoStr) {
  if (!isoStr) return "";
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return "";
    const parts = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(dt);
    const hh = parts.find((p) => p.type === "hour")?.value;
    const mm = parts.find((p) => p.type === "minute")?.value;
    if (!hh) return "";
    return mm && mm !== "00" ? `${hh}h${mm}` : `${Number(hh)}h`;
  } catch {
    return "";
  }
}

export function formatRelativeAgePT(isoStr, nowMs = Date.now()) {
  if (!isoStr) return "";
  try {
    const ts = new Date(isoStr).getTime();
    if (Number.isNaN(ts)) return "";
    const diffSec = Math.floor((nowMs - ts) / 1000);
    if (diffSec < 90) return "agora";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}min`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 48) return `${diffHours}h`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d`;
  } catch {
    return "";
  }
}

export function formatDateOnly(isoDate) {
  if (!isoDate) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate));
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return String(isoDate);
}

export function formatDynamicWindowRange(days, win) {
  if (Array.isArray(days) && days.length >= 2) {
    const first = days[0];
    const last = days[days.length - 1];
    const startW = first.weekday_short ? `${first.weekday_short} ` : "";
    const endW = last.weekday_short ? `${last.weekday_short} ` : "";
    const startD = first.date_label || formatDateOnly(first.date);
    const endD = last.date_label || formatDateOnly(last.date);
    return `${startW}${startD} – ${endW}${endD}`;
  }
  if (win?.label) return win.label;
  if (win?.start_date && win?.end_date) {
    return `${formatDateOnly(win.start_date)} – ${formatDateOnly(win.end_date)}`;
  }
  return "Últimos 7 dias";
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function auditBadgeInfo(status) {
  const s = String(status || "").toUpperCase();
  if (s === "OK") {
    return { label: "AUDITORIA OK", short: "OK", cls: "badge-ok" };
  }
  if (s === "DEGRADED" || s === "DEGRADADA") {
    return { label: "DEGRADADA", short: "DEGRAD.", cls: "badge-warn" };
  }
  if (s === "FAILED" || s === "FALHA") {
    return { label: "FALHA", short: "FALHA", cls: "badge-fail" };
  }
  return { label: "SEM DADOS", short: "—", cls: "badge-neutral" };
}

export function provenanceBadgeInfo(provenance) {
  const p = String(provenance || "");
  const lower = p.toLowerCase();
  if (lower.includes("misto")) {
    return { label: p || "Misto", cls: "badge-info" };
  }
  if (lower.includes("coleta")) {
    return { label: p || "Coleta própria", cls: "badge-ok" };
  }
  if (lower.includes("histórico") || lower.includes("verificado")) {
    return { label: p || "Histórico verificado", cls: "badge-info" };
  }
  return { label: p || "Sem registro público", cls: "badge-neutral" };
}

export function liveStatusBadgeInfo(status) {
  const s = String(status || "");
  if (s === "OK") return { label: "OK", cls: "badge-ok", dot: "dot-ok" };
  if (s === "Bloqueado") return { label: "Bloqueado", cls: "badge-warn", dot: "dot-warn" };
  if (s === "Indisponível") return { label: "Indisponível", cls: "badge-neutral", dot: "dot-neutral" };
  return { label: s || "Erro", cls: "badge-fail", dot: "dot-fail" };
}

export function shortenSourceName(name, sourceId) {
  const id = String(sourceId || "").toLowerCase();
  if (id === "qnc") return "Qual Notebook";
  if (id === "bench") return "Bench Promos";
  if (id === "samsung") return "Samsung VTEX";
  if (id === "inter") return "Inter Shop";
  if (id === "boletando") return "Boletando";
  const raw = String(name || "").trim();
  if (raw.toLowerCase().includes("qual notebook")) return "Qual Notebook";
  if (raw.toLowerCase().includes("samsung")) return "Samsung VTEX";
  return raw || "Fonte";
}

/**
 * Extracts a copyable coupon code and optional note from a raw coupon string.
 * Examples:
 *  - "LIVE1212" -> { code: "LIVE1212", note: "", copyable: true }
 *  - "400 OFF (ativar no anúncio)" -> { code: "400 OFF", note: "ativar no anúncio", copyable: true }
 *  - "MEUDESCONTO" -> { code: "MEUDESCONTO", note: "", copyable: true }
 */
export function extractCouponInfo(rawCoupon) {
  if (!rawCoupon) return null;
  const trimmed = String(rawCoupon).trim();
  if (!trimmed || trimmed === "—" || trimmed === "-") return null;

  const cleaned = trimmed.replace(/^cupom\s*:?\s*/i, "").trim();
  const parenMatch = /^([^()]+?)\s*\(([^)]+)\)\s*$/.exec(cleaned);
  if (parenMatch) {
    const code = parenMatch[1].trim();
    const note = parenMatch[2].trim();
    const looksLikePromoInstruction = /\bativar\b/i.test(note) && /\boff\b/i.test(code);
    return {
      code,
      note,
      copyable: !looksLikePromoInstruction,
    };
  }
  return {
    code: cleaned,
    note: "",
    copyable: true,
  };
}

/**
 * Extracts a coupon code from freeform weekly/launch text like "Cupom: LIVE1212 (à vista) · ML 400 OFF".
 */
export function extractCouponFromText(text) {
  if (!text) return null;
  const s = String(text);
  const m = /cupom\s*:?\s*([A-Z0-9_-]{4,24})/i.exec(s);
  if (m) {
    return { code: m[1].toUpperCase(), copyable: true };
  }
  return null;
}

/**
 * Extracts cashback pct and optional BRL value from freeform text like "21% cashback (R$ 2.194,29)".
 */
export function extractCashbackFromText(text) {
  if (!text) return null;
  const s = String(text);
  const m = /(\d+(?:[.,]\d+)?)\s*%\s*cashback(?:\s*\(R\$\s*([\d.,]+)\))?/i.exec(s);
  if (!m) return null;
  const pct = Number(m[1].replace(",", "."));
  const brl = m[2] ? Number(m[2].replace(/\./g, "").replace(",", ".")) : null;
  if (!Number.isFinite(pct) || pct <= 0) return null;
  return { pct, brl: Number.isFinite(brl) ? brl : null };
}

export function summarizeHistoricalLowBadge(note) {
  const raw = String(note || "").trim();
  if (!raw) return "Piso verificado";
  const pctMatch = /(\d+(?:[.,]\d+)?)\s*%\s*cashback/i.exec(raw);
  const dateMatch = /(\d{2}\/\d{2})/.exec(raw);
  if (/inter/i.test(raw) && pctMatch) {
    return `Inter ${pctMatch[1]}%`;
  }
  if (dateMatch) {
    return `Recorde ${dateMatch[1]}`;
  }
  return raw.length > 18 ? `${raw.slice(0, 17)}…` : raw;
}

export function describeOfferCouponCashback(offer) {
  if (!offer) return "—";
  const parts = [];
  if (offer.coupon) parts.push(`Cupom ${offer.coupon}`);
  if (offer.cashback_pct && Number(offer.cashback_pct) > 0) {
    const pctStr = formatPct(offer.cashback_pct);
    const brlStr =
      offer.cashback_brl && Number(offer.cashback_brl) > 0
        ? ` (-${formatBRL(offer.cashback_brl)})`
        : "";
    parts.push(`${pctStr} cashback${brlStr}`);
  }
  return parts.length ? parts.join(" · ") : "Sem cupom/cashback";
}

export async function copyTextToClipboard(text) {
  const value = String(text ?? "").trim();
  if (!value) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch {
    return false;
  }
}
