export const DEFAULT_HISTORICAL_LOW = 8254.7;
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
    short: "Samsung Shop BR",
    url: "https://shop.samsung.com/br/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p",
  },
  {
    name: "Magazine Luiza",
    short: "Magazine Luiza",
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
    short: "Qual Notebook Comprar",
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
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return brlFormatter.format(Number(value)).replace(/\u00a0/g, " ");
}

export function formatSignedBRL(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  if (n > 0) return `+${formatBRL(n)}`;
  if (n < 0) return `-${formatBRL(Math.abs(n))}`;
  return formatBRL(0);
}

export function formatSignedPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}${pctFormatter.format(Math.abs(n))}%`;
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

export function formatDateOnly(isoDate) {
  if (!isoDate) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate));
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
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

export function auditBadgeInfo(status) {
  const s = String(status || "").toUpperCase();
  if (s === "OK") {
    return { label: "AUDITORIA OK", cls: "badge-ok" };
  }
  if (s === "DEGRADED" || s === "DEGRADADA") {
    return { label: "DEGRADADA", cls: "badge-warn" };
  }
  if (s === "FAILED" || s === "FALHA") {
    return { label: "FALHA", cls: "badge-fail" };
  }
  return { label: "SEM DADOS", cls: "badge-neutral" };
}

export function provenanceBadgeInfo(provenance) {
  const p = String(provenance || "");
  if (p.toLowerCase().includes("coleta")) {
    return { label: p || "Coleta própria", cls: "badge-ok" };
  }
  if (p.toLowerCase().includes("histórico") || p.toLowerCase().includes("verificado")) {
    return { label: p || "Histórico verificado", cls: "badge-info" };
  }
  return { label: p || "Sem registro público", cls: "badge-neutral" };
}

export function liveStatusBadgeInfo(status) {
  const s = String(status || "");
  if (s === "OK") return { label: "OK", cls: "badge-ok" };
  if (s === "Bloqueado") return { label: "Bloqueado", cls: "badge-warn" };
  if (s === "Indisponível") return { label: "Indisponível", cls: "badge-neutral" };
  return { label: s || "Erro", cls: "badge-fail" };
}

export function describeOfferCouponCashback(offer) {
  if (!offer) return "—";
  const parts = [];
  if (offer.coupon) parts.push(`Cupom ${offer.coupon}`);
  if (offer.cashback_pct && Number(offer.cashback_pct) > 0) {
    parts.push(`${offer.cashback_pct}% cashback`);
  }
  return parts.length ? parts.join(" · ") : "Sem cupom/cashback";
}
