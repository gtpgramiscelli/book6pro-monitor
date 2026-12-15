export const APP_VERSION = "2.0.0";
export const TARGET_SKU = "NP960XJG-LG1BR";
export const DEFAULT_HISTORICAL_LOW = 8254.7;
export const DEFAULT_HISTORICAL_LOW_DIRECT = 8893.0;
export const DEFAULT_CEILING = 9080.17;
export const DEFAULT_MARGIN_PCT = 0.1;

export const REPO_URL = "https://github.com/gtpgramiscelli/book6pro-monitor";
export const RELEASES_PAGE_URL = "https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest";
export const PWA_URL = "https://gtpgramiscelli.github.io/book6pro-monitor/";

export const STORE_QUICK_LINKS = [
  {
    id: "samsung",
    name: "Samsung Shop Brasil",
    short: "Samsung Shop",
    tag: "Oficial · 18x",
    url: "https://shop.samsung.com/br/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p",
  },
  {
    id: "mercadolivre",
    name: "Mercado Livre (Loja Oficial)",
    short: "Mercado Livre",
    tag: "10x s/ juros",
    url: "https://www.mercadolivre.com.br/notebook-samsung-galaxy-book6-pro-16-amoled-copilot-pc-windows-11-home-ultra-x7-32gb-1tb-ssd-arc-b390-159-kg/p/MLB78224604",
  },
  {
    id: "magalu",
    name: "Magazine Luiza",
    short: "Magalu",
    tag: "Pix / 10x",
    url: "https://www.magazineluiza.com.br/notebook-samsung-galaxy-book6-pro-16-amoled-copilot-pc-windows-11-home-ultra-x7-32gb-1tb-ssd-arc-b390-1-59-kg/p/je85dd67k9/in/nsbo/",
  },
  {
    id: "amazon",
    name: "Amazon Brasil",
    short: "Amazon BR",
    tag: "12x s/ juros",
    url: "https://www.amazon.com.br/dp/B0HFQJ122F",
  },
  {
    id: "inter",
    name: "Inter Shop",
    short: "Inter Shop",
    tag: "Cashback",
    url: "https://shopping.inter.co/Notebook-Samsung-Galaxy-Book6/pa/ea5c2894-1f2e-42d7-bccc-e6f340475679",
  },
  {
    id: "qnc",
    name: "Qual Notebook Comprar",
    short: "QNC",
    tag: "Agregador + Cupons",
    url: "https://quenotebookcomprar.com.br/samsung-galaxy-book6-pro-np960xjg-lg1br/",
  },
  {
    id: "bench",
    name: "Bench Promos",
    short: "Bench Promos",
    tag: "Histórico + Promos",
    url: "https://benchpromos.com.br/notebooks/notebook-samsung-galaxy-book6-pro-16-np960xjglg1br-intel-core-ultra-x7-358h-32gb-ram-1tb-ssd-windows-11-home",
  },
  {
    id: "boletando",
    name: "Boletando",
    short: "Boletando",
    tag: "Ofertas & Cupons",
    url: "https://boletando.com/notebook-ultrafino-samsung-galaxy-book6-pro-16-touch-amoled-2x-3k-intel-core-ultra-x7-358h-32gb-ram-1tb-ssd-intel-arc-b390-galaxy-ai-windows-11-home-1-59-kg-np960xjg-lg1br/",
  },
];

const brlFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const brlIntFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const pctFmt = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

export function formatBRL(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return brlFmt.format(Number(value)).replace(/\u00a0/g, " ");
}

export function formatBRLInt(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return brlIntFmt.format(Math.round(Number(value))).replace(/\u00a0/g, " ");
}

export function formatCompactBRL(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const n = Number(value);
  if (n >= 1000) {
    const k = n / 1000;
    const str = Number.isInteger(k) ? `${k}k` : `${k.toFixed(1).replace(".", ",")}k`;
    return `R$ ${str}`;
  }
  return formatBRLInt(n);
}

export function formatSignedBRL(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  if (n > 0.005) return `+${formatBRL(n)}`;
  if (n < -0.005) return `-${formatBRL(Math.abs(n))}`;
  return formatBRL(0);
}

export function formatSignedPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  const sign = n > 0.005 ? "+" : n < -0.005 ? "-" : "";
  return `${sign}${pctFmt.format(Math.abs(n))}%`;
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

export function formatRelativeAge(isoStr) {
  if (!isoStr) return "";
  try {
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return "";
    const diffMin = Math.max(0, Math.round((Date.now() - dt.getTime()) / 60000));
    if (diffMin < 1) return "agora";
    if (diffMin < 60) return `há ${diffMin} min`;
    const hours = Math.floor(diffMin / 60);
    if (hours < 24) return `há ${hours}h`;
    const days = Math.floor(hours / 24);
    return `há ${days}d`;
  } catch {
    return "";
  }
}

export function formatDateOnly(isoDate) {
  if (!isoDate) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate));
  if (m) return `${m[3]}/${m[2]}`;
  return String(isoDate);
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function extractCopyableCoupon(couponStr) {
  if (!couponStr) return null;
  const raw = String(couponStr).trim();
  if (!raw) return null;
  // Ignore descriptive phrases like "400 OFF (ativar no anúncio)" -> still keep clean code if alphanumeric
  const parenStripped = raw.replace(/\s*\([^)]*\)\s*/g, "").trim();
  if (/^[A-Z0-9_-]{3,28}$/i.test(parenStripped)) {
    return parenStripped.toUpperCase();
  }
  return parenStripped || raw;
}

export function isCouponCodeInteractive(couponStr) {
  if (!couponStr) return false;
  const s = String(couponStr).trim();
  if (!s) return false;
  // "400 OFF (ativar no anúncio)" is an activation note rather than a typed code,
  // still useful to show as a tag; real codes like LIVE1212, TOMA500, MEUDESCONTO are copyable!
  return !s.toLowerCase().includes("ativar no anúncio") && !s.toLowerCase().includes("ativar no anuncio");
}

export function auditBadgeInfo(status) {
  const s = String(status || "").toUpperCase();
  if (s === "OK") return { label: "Auditoria OK", short: "OK", cls: "badge-ok" };
  if (s === "DEGRADED" || s === "DEGRADADA") return { label: "Degradada", short: "Atenção", cls: "badge-warn" };
  if (s === "FAILED" || s === "FALHA") return { label: "Falha", short: "Falha", cls: "badge-fail" };
  return { label: "Sem dados", short: "—", cls: "badge-neutral" };
}

export function provenanceBadgeInfo(provenance) {
  const p = String(provenance || "");
  const low = p.toLowerCase();
  if (low.includes("misto")) return { label: "Misto", cls: "badge-info" };
  if (low.includes("coleta")) return { label: "Coleta própria", cls: "badge-ok" };
  if (low.includes("histórico") || low.includes("verificado")) return { label: "Histórico", cls: "badge-info" };
  return { label: p || "Sem registro", cls: "badge-neutral" };
}

export function liveStatusBadgeInfo(status) {
  const s = String(status || "");
  if (s === "OK") return { label: "OK", cls: "badge-ok" };
  if (s === "Bloqueado") return { label: "Bloqueado", cls: "badge-warn" };
  if (s === "Indisponível") return { label: "Indisponível", cls: "badge-neutral" };
  return { label: s || "Erro", cls: "badge-fail" };
}

export function computeGaugePercent(price, histLow, ceiling) {
  if (price === null || price === undefined || Number.isNaN(Number(price))) return 50;
  const p = Number(price);
  const low = Number(histLow) || DEFAULT_HISTORICAL_LOW;
  const ceil = Number(ceiling) || DEFAULT_CEILING;
  // Scale: 0% = low, 38% = ceiling, 100% = ceiling + 35% (approx R$ 12.260)
  const upper = Math.max(ceil * 1.38, p * 1.03);
  if (p <= low) return 4;
  if (p <= ceil) {
    return 4 + ((p - low) / Math.max(1, ceil - low)) * 34;
  }
  const overRatio = Math.min(1, (p - ceil) / Math.max(1, upper - ceil));
  return 38 + overRatio * 60;
}

export function compareSemver(a, b) {
  const parse = (v) => {
    const clean = String(v || "").trim().replace(/^v/i, "");
    const dashIdx = clean.indexOf("-");
    const core = dashIdx >= 0 ? clean.slice(0, dashIdx) : clean;
    const pre = dashIdx >= 0 ? clean.slice(dashIdx + 1) : null;
    const parts = core.split(".").map((n) => Number.parseInt(n, 10) || 0);
    return { nums: [parts[0] || 0, parts[1] || 0, parts[2] || 0], pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] - pb.nums[i];
  }
  if (!pa.pre && !pb.pre) return 0;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}
