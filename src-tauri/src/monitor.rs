use chrono::{FixedOffset, Utc};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::time::{Duration, Instant};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const TARGET_SKU: &str = "NP960XJG-LG1BR";
pub const PRODUCT_NAME: &str = "Samsung Galaxy Book6 Pro 16\" (Ultra X7 / 32 GB / 1 TB)";

pub const MIN_SANE_BRL: f64 = 5500.0;
pub const MAX_SANE_BRL: f64 = 18000.0;

pub const DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL: f64 = 8254.70;
pub const DEFAULT_HISTORICAL_LOW_DIRECT_BRL: f64 = 8800.00;
pub const DEFAULT_MARGIN_PCT: f64 = 0.10;
pub const DEFAULT_TARGET_CEILING_BRL: f64 = 9080.17;

pub const CLOUD_RAW_BASE: &str =
    "https://raw.githubusercontent.com/gtpgramiscelli/book6pro-monitor/main/data";
pub const REPO_URL: &str = "https://github.com/gtpgramiscelli/book6pro-monitor";
pub const RELEASES_LATEST_API: &str =
    "https://api.github.com/repos/gtpgramiscelli/book6pro-monitor/releases/latest";
pub const RELEASES_PAGE_URL: &str =
    "https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest";

pub const QNC_URL: &str =
    "https://quenotebookcomprar.com.br/samsung-galaxy-book6-pro-np960xjg-lg1br/";
pub const BENCH_URL: &str = "https://benchpromos.com.br/notebooks/notebook-samsung-galaxy-book6-pro-16-np960xjglg1br-intel-core-ultra-x7-358h-32gb-ram-1tb-ssd-windows-11-home";
pub const SAMSUNG_PRODUCT_URL: &str = "https://shop.samsung.com/br/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p";

pub const SAMSUNG_VTEX_ENDPOINTS: &[&str] = &[
    "https://shop.samsung.com/br/api/catalog_system/pub/products/search?fq=alternateIds_RefId:NP960XJG-LG1BR",
    "https://shop.samsung.com/br/api/catalog_system/pub/products/search/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p",
    "https://shop.samsung.com/br/api/catalog_system/pub/products/search?ft=NP960XJG-LG1BR",
];

pub const BLOCKED_KEYWORDS: &[&str] = &[
    "np940",
    "la2br",
    "14\"",
    "14 pol",
    "14,0",
    "16gb",
    "16 gb",
    "ultra 5",
    "rtx 5060",
    "book4",
    "book 4",
    "book6 ultra",
    "book 6 ultra",
    "caixa aberta",
    "usado",
    "recondicionado",
    "ka1us",
    "kg1us",
    "ka2us",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AppSettings {
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    #[serde(default = "default_true")]
    pub notify_buy_zone: bool,
    #[serde(default = "default_sync_interval")]
    pub sync_interval_minutes: u64,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub last_notified_key: Option<String>,
}

fn default_true() -> bool {
    true
}

fn default_sync_interval() -> u64 {
    60
}

fn default_theme() -> String {
    "system".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            minimize_to_tray: true,
            notify_buy_zone: true,
            sync_interval_minutes: 60,
            theme: "system".to_string(),
            last_notified_key: None,
        }
    }
}

impl AppSettings {
    pub fn sanitized(mut self) -> Self {
        self.sync_interval_minutes = match self.sync_interval_minutes {
            0 | 30 | 60 => self.sync_interval_minutes,
            _ => 60,
        };
        if !matches!(self.theme.as_str(), "system" | "dark" | "light") {
            self.theme = "system".to_string();
        }
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudBundle {
    pub price_history: Option<Value>,
    pub weekly_summary: Option<Value>,
    pub latest_status: Option<Value>,
    pub source_mode: String, // "cloud" | "cache" | "empty"
    pub synced_at_iso: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveOffer {
    pub source: String,
    pub store: String,
    pub title: String,
    pub sku: Option<String>,
    pub price_cash_brl: Option<f64>,
    pub price_list_brl: Option<f64>,
    pub price_installment_brl: Option<f64>,
    pub installments_max: Option<u32>,
    pub installment_detail: Option<String>,
    pub coupon: Option<String>,
    pub payment_summary: String,
    pub url: String,
    pub in_stock: bool,
    pub in_buy_zone: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveSourceResult {
    pub source_id: String,
    pub source_name: String,
    pub source_url: String,
    pub status: String, // "OK" | "Indisponível" | "Bloqueado" | "Erro"
    pub http_status: Option<u16>,
    pub elapsed_ms: u64,
    pub last_updated_text: Option<String>,
    pub message: String,
    pub offers: Vec<LiveOffer>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveCheckReport {
    pub checked_at_iso: String,
    pub target_ceiling_brl: f64,
    pub historical_low_effective_brl: f64,
    pub sources_ok: usize,
    pub sources_total: usize,
    pub best_cash_brl: Option<f64>,
    pub best_cash_store: Option<String>,
    pub best_installment_brl: Option<f64>,
    pub best_installment_store: Option<String>,
    pub best_installment_detail: Option<String>,
    pub in_buy_zone: bool,
    pub gap_to_ceiling_brl: Option<f64>,
    pub gap_to_ceiling_pct: Option<f64>,
    pub sources: Vec<LiveSourceResult>,
    pub all_offers: Vec<LiveOffer>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub release_url: String,
    pub installer_url: Option<String>,
    pub release_name: Option<String>,
    pub published_at: Option<String>,
    pub message: String,
}

pub fn now_brt_iso() -> String {
    let brt = FixedOffset::west_opt(3 * 3600).expect("valid UTC-3 offset");
    Utc::now().with_timezone(&brt).to_rfc3339()
}

pub fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

pub fn is_sane_price(price: f64) -> bool {
    price.is_finite() && (MIN_SANE_BRL..=MAX_SANE_BRL).contains(&price)
}

pub fn compute_buy_zone(price: f64, ceiling: f64) -> (bool, f64, f64) {
    let safe_ceiling = if ceiling > 0.0 {
        ceiling
    } else {
        DEFAULT_TARGET_CEILING_BRL
    };
    let in_zone = price <= safe_ceiling + 1e-6;
    let gap_brl = round2(price - safe_ceiling);
    let gap_pct = round2(((price - safe_ceiling) / safe_ceiling) * 100.0);
    (in_zone, gap_brl, gap_pct)
}

pub fn format_brl(value: f64) -> String {
    if !value.is_finite() {
        return "—".to_string();
    }
    let neg = value < 0.0;
    let abs_cents = (value.abs() * 100.0).round() as u64;
    let reais = abs_cents / 100;
    let cents = abs_cents % 100;

    let digits = reais.to_string();
    let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
    for (idx, ch) in digits.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            grouped.push('.');
        }
        grouped.push(ch);
    }
    let int_part: String = grouped.chars().rev().collect();
    if neg {
        format!("-R$ {},{:02}", int_part, cents)
    } else {
        format!("R$ {},{:02}", int_part, cents)
    }
}

/// Parses Brazilian currency strings like "R$ 10.784,99", "10.349", "R$\u{a0}12.869,10", "8254.70".
pub fn parse_brl_price(raw: &str) -> Option<f64> {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '.' || *c == ',')
        .collect();
    if cleaned.is_empty() {
        return None;
    }

    let normalized = if cleaned.contains(',') {
        // Brazilian format: dots are thousands separators, comma is decimal separator
        cleaned.replace('.', "").replace(',', ".")
    } else if cleaned.contains('.') {
        // Could be "10.349" (pt-BR thousands without cents) OR "14299.00" (JSON decimal)
        let parts: Vec<&str> = cleaned.split('.').collect();
        if parts.len() > 2 || (parts.len() == 2 && parts[1].len() == 3) {
            cleaned.replace('.', "")
        } else {
            cleaned
        }
    } else {
        cleaned
    };

    normalized.parse::<f64>().ok().map(round2)
}

pub fn contains_blocked_keyword(text: &str) -> Option<&'static str> {
    let lower = text.to_lowercase();
    for kw in BLOCKED_KEYWORDS {
        if lower.contains(kw) {
            return Some(*kw);
        }
    }
    None
}

pub fn matches_target_model(title: &str, sku: Option<&str>) -> bool {
    let combined = match sku {
        Some(s) if !s.is_empty() => format!("{} {}", title, s),
        _ => title.to_string(),
    };

    if contains_blocked_keyword(&combined).is_some() {
        return false;
    }

    let lower = combined.to_lowercase();
    if lower.contains("np960xjg-lg1br") || lower.contains("np960xjglg1br") {
        return true;
    }

    let has_book6_pro = lower.contains("book6 pro") || lower.contains("book 6 pro");
    let has_16 = lower.contains("16\"")
        || lower.contains("16 pol")
        || lower.contains("16 ")
        || lower.contains("tela 16");
    let has_32gb = lower.contains("32gb") || lower.contains("32 gb");

    has_book6_pro && has_16 && has_32gb
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn unwrap_affiliate_url(raw_url: &str) -> String {
    let unescaped = raw_url.replace("\\/", "/").replace("&amp;", "&");
    if let Some(idx) = unescaped.find("ued=") {
        let rest = &unescaped[idx + 4..];
        let encoded = rest.split('&').next().unwrap_or(rest);
        let decoded = percent_decode(encoded);
        if decoded.starts_with("https://") {
            return decoded;
        }
    }
    if unescaped.starts_with("https://") {
        unescaped
    } else {
        QNC_URL.to_string()
    }
}

fn normalize_store_name(raw: &str) -> String {
    let trimmed = raw.trim();
    match trimmed.to_lowercase().as_str() {
        "samsung" | "samsung shop" | "loja samsung" => "Samsung Shop Brasil".to_string(),
        "magazine" | "magalu" | "magazine luiza" => "Magazine Luiza".to_string(),
        "mercado livre" | "mercadolivre" => "Mercado Livre".to_string(),
        "amazon" | "amazon br" | "amazon brasil" => "Amazon Brasil".to_string(),
        "inter" | "inter shop" => "Inter Shop".to_string(),
        _ => trimmed.to_string(),
    }
}

fn extract_balanced_json_object(text: &str, start_brace: usize) -> Option<&str> {
    let bytes = text.as_bytes();
    if start_brace >= bytes.len() || bytes[start_brace] != b'{' {
        return None;
    }
    let mut depth: i32 = 0;
    let mut in_string = false;
    let mut escaped = false;
    for (offset, &b) in bytes[start_brace..].iter().enumerate() {
        if in_string {
            if escaped {
                escaped = false;
            } else if b == b'\\' {
                escaped = true;
            } else if b == b'"' {
                in_string = false;
            }
            continue;
        }
        match b {
            b'"' => in_string = true,
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(&text[start_brace..=start_brace + offset]);
                }
            }
            _ => {}
        }
    }
    None
}

fn strip_html_comments_and_spaces(html: &str) -> String {
    let comment_re = Regex::new(r"(?s)<!--.*?-->").expect("valid comment regex");
    let no_comments = comment_re.replace_all(html, "");
    no_comments
        .replace('\u{00a0}', " ")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#34;", "\"")
}

/// Parses Qual Notebook Comprar product page HTML for NP960XJG-LG1BR.
pub fn parse_qnc_html(html: &str, ceiling: f64) -> (Vec<LiveOffer>, Option<String>) {
    let normalized = strip_html_comments_and_spaces(html);

    // Extract "Última atualização: ..."
    let updated_re = Regex::new(r"(?i)[ÚU]ltima atualiza[çc][ãa]o:\s*([^<\n\r]{3,48})")
        .expect("valid updated regex");
    let last_updated = updated_re
        .captures(&normalized)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string());

    // Confirm page actually belongs to target SKU
    let lower = normalized.to_lowercase();
    if !lower.contains("np960xjg-lg1br") && !lower.contains("book6 pro") {
        return (Vec::new(), last_updated);
    }

    let mut offers = Vec::new();

    // Primary strategy: parse structured `var allCouponsData = {...}` JSON embedded by QNC
    if let Some(marker) = normalized.find("allCouponsData") {
        if let Some(eq_rel) = normalized[marker..].find('{') {
            let brace_pos = marker + eq_rel;
            if let Some(json_slice) = extract_balanced_json_object(&normalized, brace_pos) {
                if let Ok(map) = serde_json::from_str::<HashMap<String, Value>>(json_slice) {
                    for (_key, item) in map {
                        let store_raw = item
                            .get("storeName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Loja parceira");
                        let store = normalize_store_name(store_raw);
                        let lowest = item
                            .get("lowestPrice")
                            .and_then(|v| v.as_str())
                            .and_then(parse_brl_price);
                        let normal = item
                            .get("lowestPriceWithoutDiscounts")
                            .and_then(|v| v.as_str())
                            .and_then(parse_brl_price)
                            .filter(|p| is_sane_price(*p));
                        let coupon = item
                            .get("couponCode")
                            .and_then(|v| v.as_str())
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty());
                        let url = item
                            .get("affiliateUrl")
                            .and_then(|v| v.as_str())
                            .map(unwrap_affiliate_url)
                            .unwrap_or_else(|| QNC_URL.to_string());

                        if let Some(price) = lowest.filter(|p| is_sane_price(*p)) {
                            let (in_zone, _, _) = compute_buy_zone(price, ceiling);
                            let summary = match (&coupon, normal) {
                                (Some(c), Some(n)) if (n - price).abs() >= 1.0 => format!(
                                    "À vista c/ cupom {} (normal {})",
                                    c,
                                    format_brl(n)
                                ),
                                (Some(c), _) => format!("À vista c/ cupom {}", c),
                                (None, Some(n)) if (n - price).abs() >= 1.0 => {
                                    format!("À vista (normal {})", format_brl(n))
                                }
                                _ => "Menor preço à vista listado no QNC".to_string(),
                            };

                            offers.push(LiveOffer {
                                source: "Qual Notebook Comprar".to_string(),
                                store,
                                title: PRODUCT_NAME.to_string(),
                                sku: Some(TARGET_SKU.to_string()),
                                price_cash_brl: Some(price),
                                price_list_brl: normal,
                                price_installment_brl: None,
                                installments_max: None,
                                installment_detail: None,
                                coupon,
                                payment_summary: summary,
                                url,
                                in_stock: true,
                                in_buy_zone: in_zone,
                            });
                        }
                    }
                }
            }
        }
    }

    // Fallback strategy: parse lowest-price button in HTML if allCouponsData wasn't present
    if offers.is_empty() {
        let lowest_re = Regex::new(
            r#"(?is)<div[^>]*class="[^"]*lowest-price[^"]*"[^>]*>.*?R\$\s*([\d\.,]+)"#,
        )
        .expect("valid lowest regex");
        let coupon_re = Regex::new(r#"(?is)class="[^"]*coupon-code[^"]*"[^>]*>([^<]{2,32})<"#)
            .expect("valid coupon regex");
        let coupon = coupon_re
            .captures(&normalized)
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim().to_string())
            .filter(|s| !s.is_empty());

        for cap in lowest_re.captures_iter(&normalized) {
            if let Some(price) = cap
                .get(1)
                .and_then(|m| parse_brl_price(m.as_str()))
                .filter(|p| is_sane_price(*p))
            {
                let (in_zone, _, _) = compute_buy_zone(price, ceiling);
                let payment_summary = match &coupon {
                    Some(c) => format!("Menor preço QNC (cupom {})", c),
                    None => "Menor preço listado no QNC".to_string(),
                };
                offers.push(LiveOffer {
                    source: "Qual Notebook Comprar".to_string(),
                    store: "Qual Notebook Comprar".to_string(),
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(price),
                    price_list_brl: None,
                    price_installment_brl: None,
                    installments_max: None,
                    installment_detail: None,
                    coupon: coupon.clone(),
                    payment_summary,
                    url: QNC_URL.to_string(),
                    in_stock: true,
                    in_buy_zone: in_zone,
                });
                break;
            }
        }
    }

    offers.sort_by(|a, b| {
        a.price_cash_brl
            .unwrap_or(f64::MAX)
            .partial_cmp(&b.price_cash_brl.unwrap_or(f64::MAX))
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    (offers, last_updated)
}

/// Parses Bench Promos SSR HTML for NP960XJG-LG1BR.
pub fn parse_bench_promos_html(html: &str, ceiling: f64) -> Vec<LiveOffer> {
    let normalized = strip_html_comments_and_spaces(html);
    let lower = normalized.to_lowercase();
    if !lower.contains("np960xjg") && !lower.contains("book6 pro") {
        return Vec::new();
    }

    let cash_hero_re = Regex::new(
        r#"(?is)menor pre[çc]o [àa] vista via\s*<strong[^>]*>([^<]{2,60})</strong>.*?R\$\s*([\d\.,]+)"#,
    )
    .expect("valid bench cash regex");

    let inst_hero_re = Regex::new(
        r#"(?is)menor pre[çc]o parcelado via\s*<strong[^>]*>([^<]{2,60})</strong>.*?R\$\s*([\d\.,]+).*?em\s*<strong[^>]*>\s*(\d{1,2})\s*x\s*</strong>\s*de\s*<strong[^>]*>\s*R\$\s*([\d\.,]+)\s*</strong>"#,
    )
    .expect("valid bench inst regex");

    let cash_match = cash_hero_re.captures(&normalized).and_then(|c| {
        let store = normalize_store_name(c.get(1)?.as_str());
        let price = parse_brl_price(c.get(2)?.as_str()).filter(|p| is_sane_price(*p))?;
        Some((store, price))
    });

    let mut inst_match = inst_hero_re.captures(&normalized).and_then(|c| {
        let store = normalize_store_name(c.get(1)?.as_str());
        let total = parse_brl_price(c.get(2)?.as_str()).filter(|p| is_sane_price(*p))?;
        let count = c.get(3)?.as_str().trim().parse::<u32>().ok()?;
        let per_inst = parse_brl_price(c.get(4)?.as_str())?;
        Some((store, total, count, per_inst))
    });

    // Next.js RSC payload fallback for inactive "Parcelado" tab
    if inst_match.is_none() {
        let unescaped = normalized.replace("\\\"", "\"");
        let rsc_inst_re = Regex::new(
            r#"(?is)menor pre[çc]o parcelado via.{0,120}"children":"([^"]{2,60})".{0,260}R\$\s*([\d\.,]+).{0,200}\[(\d{1,2}),"x\s*"\].{0,160}R\$\s*([\d\.,]+)"#,
        )
        .expect("valid bench rsc inst regex");
        inst_match = rsc_inst_re.captures(&unescaped).and_then(|c| {
            let store = normalize_store_name(c.get(1)?.as_str());
            let total = parse_brl_price(c.get(2)?.as_str()).filter(|p| is_sane_price(*p))?;
            let count = c.get(3)?.as_str().trim().parse::<u32>().ok()?;
            let per_inst = parse_brl_price(c.get(4)?.as_str())?;
            Some((store, total, count, per_inst))
        });
    }

    // Secondary fallback: lowest "ou R$ X em Nx de R$ Y" card in SSR HTML
    if inst_match.is_none() {
        let card_inst_re = Regex::new(
            r#"(?is)ou\s*<strong[^>]*>\s*R\$\s*([\d\.,]+)\s*</strong>\s*em\s*<strong[^>]*>\s*(\d{1,2})\s*x\s*</strong>\s*de\s*<strong[^>]*>\s*R\$\s*([\d\.,]+)\s*</strong>"#,
        )
        .expect("valid bench card inst regex");
        let mut best_card: Option<(f64, u32, f64)> = None;
        for cap in card_inst_re.captures_iter(&normalized) {
            let total = cap
                .get(1)
                .and_then(|m| parse_brl_price(m.as_str()))
                .filter(|p| is_sane_price(*p));
            let count = cap.get(2).and_then(|m| m.as_str().parse::<u32>().ok());
            let per = cap.get(3).and_then(|m| parse_brl_price(m.as_str()));
            if let (Some(t), Some(n), Some(v)) = (total, count, per) {
                if best_card.map_or(true, |(curr, _, _)| t < curr) {
                    best_card = Some((t, n, v));
                }
            }
        }
        if let Some((t, n, v)) = best_card {
            let inferred_store = cash_match
                .as_ref()
                .map(|(s, _)| s.clone())
                .unwrap_or_else(|| "Bench Promos".to_string());
            inst_match = Some((inferred_store, t, n, v));
        }
    }

    let mut offers = Vec::new();

    match (cash_match, inst_match) {
        (Some((c_store, c_price)), Some((i_store, i_total, i_count, i_per)))
            if c_store.eq_ignore_ascii_case(&i_store) =>
        {
            let best_price = c_price.min(i_total);
            let (in_zone, _, _) = compute_buy_zone(best_price, ceiling);
            let detail = format!("{}x s/ juros de {}", i_count, format_brl(i_per));
            offers.push(LiveOffer {
                source: "Bench Promos".to_string(),
                store: c_store,
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: Some(c_price),
                price_list_brl: Some(i_total),
                price_installment_brl: Some(i_total),
                installments_max: Some(i_count),
                installment_detail: Some(detail.clone()),
                coupon: None,
                payment_summary: format!(
                    "{} à vista ou {} ({})",
                    format_brl(c_price),
                    format_brl(i_total),
                    detail
                ),
                url: BENCH_URL.to_string(),
                in_stock: true,
                in_buy_zone: in_zone,
            });
        }
        (cash_opt, inst_opt) => {
            if let Some((c_store, c_price)) = cash_opt {
                let (in_zone, _, _) = compute_buy_zone(c_price, ceiling);
                offers.push(LiveOffer {
                    source: "Bench Promos".to_string(),
                    store: c_store,
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(c_price),
                    price_list_brl: None,
                    price_installment_brl: None,
                    installments_max: None,
                    installment_detail: None,
                    coupon: None,
                    payment_summary: format!("Menor preço à vista ({})", format_brl(c_price)),
                    url: BENCH_URL.to_string(),
                    in_stock: true,
                    in_buy_zone: in_zone,
                });
            }
            if let Some((i_store, i_total, i_count, i_per)) = inst_opt {
                let (in_zone, _, _) = compute_buy_zone(i_total, ceiling);
                let detail = format!("{}x s/ juros de {}", i_count, format_brl(i_per));
                offers.push(LiveOffer {
                    source: "Bench Promos".to_string(),
                    store: i_store,
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: None,
                    price_list_brl: Some(i_total),
                    price_installment_brl: Some(i_total),
                    installments_max: Some(i_count),
                    installment_detail: Some(detail.clone()),
                    coupon: None,
                    payment_summary: format!("Menor parcelado: {} ({})", format_brl(i_total), detail),
                    url: BENCH_URL.to_string(),
                    in_stock: true,
                    in_buy_zone: in_zone,
                });
            }
        }
    }

    // Fallback: parse generic "R$ X à vista ou R$ Y em Nx de R$ Z" offer rows
    if offers.is_empty() {
        let row_re = Regex::new(
            r#"(?is)R\$\s*([\d\.,]+)\s*</strong[^>]*>\s*<span[^>]*>\s*[àa] vista\s*</span></p>\s*<span[^>]*>\s*ou\s*<strong[^>]*>\s*R\$\s*([\d\.,]+)\s*</strong>\s*em\s*<strong[^>]*>\s*(\d{1,2})\s*x\s*</strong>\s*de\s*<strong[^>]*>\s*R\$\s*([\d\.,]+)\s*</strong>"#,
        )
        .expect("valid bench row regex");
        for cap in row_re.captures_iter(&normalized) {
            let cash = cap
                .get(1)
                .and_then(|m| parse_brl_price(m.as_str()))
                .filter(|p| is_sane_price(*p));
            let inst_total = cap
                .get(2)
                .and_then(|m| parse_brl_price(m.as_str()))
                .filter(|p| is_sane_price(*p));
            let inst_n = cap.get(3).and_then(|m| m.as_str().parse::<u32>().ok());
            let inst_val = cap.get(4).and_then(|m| parse_brl_price(m.as_str()));
            if let Some(c_price) = cash {
                let best = inst_total.map_or(c_price, |t| c_price.min(t));
                let (in_zone, _, _) = compute_buy_zone(best, ceiling);
                let detail = match (inst_n, inst_val) {
                    (Some(n), Some(v)) => Some(format!("{}x s/ juros de {}", n, format_brl(v))),
                    _ => None,
                };
                offers.push(LiveOffer {
                    source: "Bench Promos".to_string(),
                    store: "Bench Promos (Loja listada)".to_string(),
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(c_price),
                    price_list_brl: inst_total,
                    price_installment_brl: inst_total,
                    installments_max: inst_n,
                    installment_detail: detail.clone(),
                    coupon: None,
                    payment_summary: format!(
                        "{} à vista{}",
                        format_brl(c_price),
                        detail
                            .as_ref()
                            .map(|d| format!(" · {}", d))
                            .unwrap_or_default()
                    ),
                    url: BENCH_URL.to_string(),
                    in_stock: true,
                    in_buy_zone: in_zone,
                });
                break;
            }
        }
    }

    offers
}

/// Parses Samsung Shop Brasil VTEX Catalog Search API JSON for exact SKU NP960XJG-LG1BR.
pub fn parse_samsung_vtex_json(json_str: &str, ceiling: f64) -> Result<Vec<LiveOffer>, String> {
    let products: Vec<Value> = serde_json::from_str(json_str)
        .map_err(|e| format!("Resposta JSON inválida da VTEX Samsung: {}", e))?;

    let mut offers = Vec::new();

    for prod in products {
        let prod_name = prod
            .get("productName")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let prod_link = prod
            .get("link")
            .and_then(|v| v.as_str())
            .filter(|s| s.starts_with("https://"))
            .unwrap_or(SAMSUNG_PRODUCT_URL)
            .to_string();

        let items = match prod.get("items").and_then(|v| v.as_array()) {
            Some(arr) => arr,
            None => continue,
        };

        for item in items {
            let ref_sku = item
                .get("referenceId")
                .and_then(|v| v.as_array())
                .and_then(|refs| {
                    refs.iter()
                        .find_map(|r| r.get("Value").and_then(|v| v.as_str()))
                })
                .map(|s| s.trim().to_string());

            let item_name = item
                .get("nameComplete")
                .or_else(|| item.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or(&prod_name)
                .to_string();

            let check_title = if prod_name.is_empty() {
                item_name.as_str()
            } else {
                prod_name.as_str()
            };

            // Strict SKU & blocked-keyword validation
            if !matches_target_model(check_title, ref_sku.as_deref()) {
                continue;
            }
            if let Some(ref s) = ref_sku {
                if !s.eq_ignore_ascii_case(TARGET_SKU) {
                    continue;
                }
            }

            let sellers = match item.get("sellers").and_then(|v| v.as_array()) {
                Some(arr) => arr,
                None => continue,
            };

            for seller in sellers {
                let co = match seller.get("commertialOffer") {
                    Some(v) => v,
                    None => continue,
                };
                let available_qty = co
                    .get("AvailableQuantity")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let in_stock = available_qty > 0;

                let price = co.get("Price").and_then(|v| v.as_f64()).map(round2);
                let list_price = co
                    .get("ListPrice")
                    .and_then(|v| v.as_f64())
                    .map(round2)
                    .filter(|p| is_sane_price(*p));
                let spot_price = co
                    .get("spotPrice")
                    .and_then(|v| v.as_f64())
                    .map(round2)
                    .filter(|p| is_sane_price(*p));

                let mut pix_price: Option<f64> = None;
                let mut best_no_int_count: u32 = 0;
                let mut best_no_int_total: Option<f64> = None;
                let mut best_no_int_val: Option<f64> = None;

                if let Some(installments) = co.get("Installments").and_then(|v| v.as_array()) {
                    for inst in installments {
                        let rate = inst
                            .get("InterestRate")
                            .and_then(|v| v.as_f64())
                            .unwrap_or(99.0);
                        if rate > 0.001 {
                            continue;
                        }
                        let num = inst
                            .get("NumberOfInstallments")
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32;
                        let total = inst
                            .get("TotalValuePlusInterestRate")
                            .and_then(|v| v.as_f64())
                            .map(round2);
                        let val = inst.get("Value").and_then(|v| v.as_f64()).map(round2);
                        let sys_name = inst
                            .get("PaymentSystemName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_lowercase();
                        let group_name = inst
                            .get("PaymentSystemGroupName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_lowercase();

                        if num == 1 && sys_name.contains("pix") {
                            if let Some(t) = total.filter(|p| is_sane_price(*p)) {
                                pix_price = Some(pix_price.map_or(t, |curr| curr.min(t)));
                            }
                        }

                        let is_credit_card =
                            group_name.contains("credit") || num > 1;
                        if is_credit_card && num > 1 {
                            if let (Some(t), Some(v)) = (total.filter(|p| is_sane_price(*p)), val) {
                                if num > best_no_int_count
                                    || (num == best_no_int_count
                                        && t < best_no_int_total.unwrap_or(f64::MAX))
                                {
                                    best_no_int_count = num;
                                    best_no_int_total = Some(t);
                                    best_no_int_val = Some(v);
                                }
                            }
                        }
                    }
                }

                let valid_price = price.filter(|p| is_sane_price(*p));
                let cash_price = pix_price.or(spot_price).or(valid_price);

                if cash_price.is_none() && best_no_int_total.is_none() {
                    continue;
                }

                let effective_for_zone = cash_price
                    .or(best_no_int_total)
                    .unwrap_or(MAX_SANE_BRL + 1.0);
                let (in_zone, _, _) = if in_stock {
                    compute_buy_zone(effective_for_zone, ceiling)
                } else {
                    (false, 0.0, 0.0)
                };

                let installment_detail = match (best_no_int_count, best_no_int_val) {
                    (n, Some(v)) if n > 1 => Some(format!("{}x s/ juros de {}", n, format_brl(v))),
                    _ => None,
                };

                let payment_summary = if !in_stock {
                    "Produto fora de estoque no Samsung Shop Brasil".to_string()
                } else {
                    match (cash_price, best_no_int_total, &installment_detail) {
                        (Some(c), Some(t), Some(det)) if (t - c).abs() >= 1.0 => format!(
                            "{} no Pix ou {} ({})",
                            format_brl(c),
                            format_brl(t),
                            det
                        ),
                        (Some(c), _, Some(det)) => format!("{} ({})", format_brl(c), det),
                        (Some(c), _, None) => format!("{} à vista", format_brl(c)),
                        (None, Some(t), Some(det)) => format!("{} ({})", format_brl(t), det),
                        _ => "Oferta verificada na API Samsung".to_string(),
                    }
                };

                offers.push(LiveOffer {
                    source: "Samsung Shop Brasil (API VTEX)".to_string(),
                    store: "Samsung Shop Brasil".to_string(),
                    title: check_title.to_string(),
                    sku: ref_sku.clone().or_else(|| Some(TARGET_SKU.to_string())),
                    price_cash_brl: cash_price,
                    price_list_brl: list_price.or(valid_price),
                    price_installment_brl: best_no_int_total,
                    installments_max: if best_no_int_count > 1 {
                        Some(best_no_int_count)
                    } else {
                        None
                    },
                    installment_detail,
                    coupon: None,
                    payment_summary,
                    url: prod_link.clone(),
                    in_stock,
                    in_buy_zone: in_zone,
                });
                break; // Primary seller is enough
            }
        }
    }

    Ok(offers)
}

pub fn aggregate_live_report(
    sources: Vec<LiveSourceResult>,
    ceiling: f64,
    hist_low: f64,
    checked_at_iso: String,
) -> LiveCheckReport {
    let sources_total = sources.len();
    let sources_ok = sources.iter().filter(|s| s.status == "OK").count();

    let mut all_offers: Vec<LiveOffer> = sources
        .iter()
        .flat_map(|s| s.offers.clone())
        .collect();

    all_offers.sort_by(|a, b| {
        let pa = a
            .price_cash_brl
            .or(a.price_installment_brl)
            .unwrap_or(f64::MAX);
        let pb = b
            .price_cash_brl
            .or(b.price_installment_brl)
            .unwrap_or(f64::MAX);
        pa.partial_cmp(&pb).unwrap_or(std::cmp::Ordering::Equal)
    });

    let mut best_cash: Option<(f64, String)> = None;
    let mut best_inst: Option<(f64, String, Option<String>)> = None;

    for offer in &all_offers {
        if !offer.in_stock {
            continue;
        }
        if let Some(c) = offer.price_cash_brl.filter(|p| is_sane_price(*p)) {
            if best_cash.as_ref().map_or(true, |(curr, _)| c < *curr) {
                best_cash = Some((c, offer.store.clone()));
            }
        }
        if let Some(i) = offer.price_installment_brl.filter(|p| is_sane_price(*p)) {
            if best_inst.as_ref().map_or(true, |(curr, _, _)| i < *curr) {
                best_inst = Some((i, offer.store.clone(), offer.installment_detail.clone()));
            }
        }
    }

    let best_overall = match (&best_cash, &best_inst) {
        (Some((c, _)), Some((i, _, _))) => Some(c.min(*i)),
        (Some((c, _)), None) => Some(*c),
        (None, Some((i, _, _))) => Some(*i),
        (None, None) => None,
    };

    let (in_buy_zone, gap_to_ceiling_brl, gap_to_ceiling_pct) = match best_overall {
        Some(p) => {
            let (iz, gb, gp) = compute_buy_zone(p, ceiling);
            (iz, Some(gb), Some(gp))
        }
        None => (false, None, None),
    };

    LiveCheckReport {
        checked_at_iso,
        target_ceiling_brl: round2(ceiling),
        historical_low_effective_brl: round2(hist_low),
        sources_ok,
        sources_total,
        best_cash_brl: best_cash.as_ref().map(|(p, _)| *p),
        best_cash_store: best_cash.map(|(_, s)| s),
        best_installment_brl: best_inst.as_ref().map(|(p, _, _)| *p),
        best_installment_store: best_inst.as_ref().map(|(_, s, _)| s.clone()),
        best_installment_detail: best_inst.and_then(|(_, _, d)| d),
        in_buy_zone,
        gap_to_ceiling_brl,
        gap_to_ceiling_pct,
        sources,
        all_offers,
    }
}

fn classify_http_error(status: u16) -> (&'static str, String) {
    match status {
        403 | 429 => (
            "Bloqueado",
            format!("Acesso temporariamente bloqueado pela fonte (HTTP {})", status),
        ),
        404 | 410 => (
            "Indisponível",
            format!("Página/produto não encontrado (HTTP {})", status),
        ),
        500..=599 => (
            "Indisponível",
            format!("Servidor da fonte indisponível no momento (HTTP {})", status),
        ),
        _ => ("Erro", format!("Resposta HTTP inesperada ({})", status)),
    }
}

fn looks_like_bot_challenge(body: &str) -> bool {
    let lower = body.to_lowercase();
    (lower.contains("cf-browser-verification")
        || lower.contains("just a moment...")
        || lower.contains("attention required! | cloudflare")
        || lower.contains("access denied"))
        && body.len() < 25_000
}

pub async fn fetch_live_qnc(client: &reqwest::Client, ceiling: f64) -> LiveSourceResult {
    let started = Instant::now();
    let resp = tokio::time::timeout(
        Duration::from_secs(12),
        client
            .get(QNC_URL)
            .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
            .send(),
    )
    .await;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match resp {
        Err(_) => LiveSourceResult {
            source_id: "qnc".to_string(),
            source_name: "Qual Notebook Comprar".to_string(),
            source_url: QNC_URL.to_string(),
            status: "Indisponível".to_string(),
            http_status: None,
            elapsed_ms,
            last_updated_text: None,
            message: "Tempo limite excedido (12s) ao consultar Qual Notebook Comprar.".to_string(),
            offers: Vec::new(),
        },
        Ok(Err(e)) => LiveSourceResult {
            source_id: "qnc".to_string(),
            source_name: "Qual Notebook Comprar".to_string(),
            source_url: QNC_URL.to_string(),
            status: "Indisponível".to_string(),
            http_status: None,
            elapsed_ms,
            last_updated_text: None,
            message: format!("Falha de rede: {}", e),
            offers: Vec::new(),
        },
        Ok(Ok(r)) => {
            let code = r.status().as_u16();
            if !r.status().is_success() {
                let (st, msg) = classify_http_error(code);
                return LiveSourceResult {
                    source_id: "qnc".to_string(),
                    source_name: "Qual Notebook Comprar".to_string(),
                    source_url: QNC_URL.to_string(),
                    status: st.to_string(),
                    http_status: Some(code),
                    elapsed_ms,
                    last_updated_text: None,
                    message: msg,
                    offers: Vec::new(),
                };
            }
            match r.text().await {
                Err(e) => LiveSourceResult {
                    source_id: "qnc".to_string(),
                    source_name: "Qual Notebook Comprar".to_string(),
                    source_url: QNC_URL.to_string(),
                    status: "Erro".to_string(),
                    http_status: Some(code),
                    elapsed_ms,
                    last_updated_text: None,
                    message: format!("Erro ao ler HTML: {}", e),
                    offers: Vec::new(),
                },
                Ok(html) => {
                    if looks_like_bot_challenge(&html) {
                        return LiveSourceResult {
                            source_id: "qnc".to_string(),
                            source_name: "Qual Notebook Comprar".to_string(),
                            source_url: QNC_URL.to_string(),
                            status: "Bloqueado".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: "Proteção antibot detectada na página.".to_string(),
                            offers: Vec::new(),
                        };
                    }
                    let (offers, updated) = parse_qnc_html(&html, ceiling);
                    if offers.is_empty() {
                        LiveSourceResult {
                            source_id: "qnc".to_string(),
                            source_name: "Qual Notebook Comprar".to_string(),
                            source_url: QNC_URL.to_string(),
                            status: "Indisponível".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: updated,
                            message: "Nenhuma oferta válida dentro da faixa de auditoria encontrada.".to_string(),
                            offers,
                        }
                    } else {
                        let count = offers.len();
                        LiveSourceResult {
                            source_id: "qnc".to_string(),
                            source_name: "Qual Notebook Comprar".to_string(),
                            source_url: QNC_URL.to_string(),
                            status: "OK".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: updated,
                            message: format!(
                                "{} oferta(s) auditada(s) para {}",
                                count, TARGET_SKU
                            ),
                            offers,
                        }
                    }
                }
            }
        }
    }
}

pub async fn fetch_live_bench(client: &reqwest::Client, ceiling: f64) -> LiveSourceResult {
    let started = Instant::now();
    let resp = tokio::time::timeout(
        Duration::from_secs(12),
        client
            .get(BENCH_URL)
            .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
            .send(),
    )
    .await;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match resp {
        Err(_) => LiveSourceResult {
            source_id: "bench".to_string(),
            source_name: "Bench Promos".to_string(),
            source_url: BENCH_URL.to_string(),
            status: "Indisponível".to_string(),
            http_status: None,
            elapsed_ms,
            last_updated_text: None,
            message: "Tempo limite excedido (12s) ao consultar Bench Promos.".to_string(),
            offers: Vec::new(),
        },
        Ok(Err(e)) => LiveSourceResult {
            source_id: "bench".to_string(),
            source_name: "Bench Promos".to_string(),
            source_url: BENCH_URL.to_string(),
            status: "Indisponível".to_string(),
            http_status: None,
            elapsed_ms,
            last_updated_text: None,
            message: format!("Falha de rede: {}", e),
            offers: Vec::new(),
        },
        Ok(Ok(r)) => {
            let code = r.status().as_u16();
            if !r.status().is_success() {
                let (st, msg) = classify_http_error(code);
                return LiveSourceResult {
                    source_id: "bench".to_string(),
                    source_name: "Bench Promos".to_string(),
                    source_url: BENCH_URL.to_string(),
                    status: st.to_string(),
                    http_status: Some(code),
                    elapsed_ms,
                    last_updated_text: None,
                    message: msg,
                    offers: Vec::new(),
                };
            }
            match r.text().await {
                Err(e) => LiveSourceResult {
                    source_id: "bench".to_string(),
                    source_name: "Bench Promos".to_string(),
                    source_url: BENCH_URL.to_string(),
                    status: "Erro".to_string(),
                    http_status: Some(code),
                    elapsed_ms,
                    last_updated_text: None,
                    message: format!("Erro ao ler HTML: {}", e),
                    offers: Vec::new(),
                },
                Ok(html) => {
                    if looks_like_bot_challenge(&html) {
                        return LiveSourceResult {
                            source_id: "bench".to_string(),
                            source_name: "Bench Promos".to_string(),
                            source_url: BENCH_URL.to_string(),
                            status: "Bloqueado".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: "Proteção antibot detectada na página.".to_string(),
                            offers: Vec::new(),
                        };
                    }
                    let offers = parse_bench_promos_html(&html, ceiling);
                    if offers.is_empty() {
                        LiveSourceResult {
                            source_id: "bench".to_string(),
                            source_name: "Bench Promos".to_string(),
                            source_url: BENCH_URL.to_string(),
                            status: "Indisponível".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: "Sem preços válidos identificados na página no momento.".to_string(),
                            offers,
                        }
                    } else {
                        let count = offers.len();
                        LiveSourceResult {
                            source_id: "bench".to_string(),
                            source_name: "Bench Promos".to_string(),
                            source_url: BENCH_URL.to_string(),
                            status: "OK".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: format!(
                                "{} oferta(s) à vista / parcelada(s) coletada(s)",
                                count
                            ),
                            offers,
                        }
                    }
                }
            }
        }
    }
}

pub async fn fetch_live_samsung(client: &reqwest::Client, ceiling: f64) -> LiveSourceResult {
    let started = Instant::now();
    let mut last_http: Option<u16> = None;
    let mut last_status = "Indisponível".to_string();
    let mut last_msg = "Não foi possível consultar a API VTEX do Samsung Shop Brasil.".to_string();

    for endpoint in SAMSUNG_VTEX_ENDPOINTS {
        let resp = tokio::time::timeout(
            Duration::from_secs(12),
            client
                .get(*endpoint)
                .header("Accept", "application/json")
                .header("Accept-Language", "pt-BR,pt;q=0.9")
                .send(),
        )
        .await;

        match resp {
            Err(_) => {
                last_status = "Indisponível".to_string();
                last_msg = "Tempo limite excedido (12s) na API Samsung Shop Brasil.".to_string();
                continue;
            }
            Ok(Err(e)) => {
                last_status = "Indisponível".to_string();
                last_msg = format!("Falha de rede: {}", e);
                continue;
            }
            Ok(Ok(r)) => {
                let code = r.status().as_u16();
                last_http = Some(code);
                if !r.status().is_success() {
                    let (st, msg) = classify_http_error(code);
                    last_status = st.to_string();
                    last_msg = msg;
                    continue;
                }
                if let Ok(body) = r.text().await {
                    if let Ok(offers) = parse_samsung_vtex_json(&body, ceiling) {
                        if !offers.is_empty() {
                            let in_stock = offers.iter().any(|o| o.in_stock);
                            let elapsed_ms = started.elapsed().as_millis() as u64;
                            return LiveSourceResult {
                                source_id: "samsung".to_string(),
                                source_name: "Samsung Shop Brasil (API VTEX)".to_string(),
                                source_url: SAMSUNG_PRODUCT_URL.to_string(),
                                status: if in_stock {
                                    "OK".to_string()
                                } else {
                                    "Indisponível".to_string()
                                },
                                http_status: Some(code),
                                elapsed_ms,
                                last_updated_text: Some("Tempo real (API VTEX)".to_string()),
                                message: if in_stock {
                                    format!("SKU {} em estoque no Samsung Shop Brasil", TARGET_SKU)
                                } else {
                                    format!("SKU {} sem estoque no Samsung Shop Brasil", TARGET_SKU)
                                },
                                offers,
                            };
                        }
                    }
                }
            }
        }
    }

    LiveSourceResult {
        source_id: "samsung".to_string(),
        source_name: "Samsung Shop Brasil (API VTEX)".to_string(),
        source_url: SAMSUNG_PRODUCT_URL.to_string(),
        status: last_status,
        http_status: last_http,
        elapsed_ms: started.elapsed().as_millis() as u64,
        last_updated_text: None,
        message: last_msg,
        offers: Vec::new(),
    }
}

pub async fn run_live_check(
    client: &reqwest::Client,
    ceiling: f64,
    hist_low: f64,
) -> LiveCheckReport {
    let (qnc, bench, samsung) = tokio::join!(
        fetch_live_qnc(client, ceiling),
        fetch_live_bench(client, ceiling),
        fetch_live_samsung(client, ceiling),
    );
    aggregate_live_report(vec![qnc, bench, samsung], ceiling, hist_low, now_brt_iso())
}

/// Returns true iff `latest` is strictly newer than `current` using semver numeric tuples.
pub fn compare_semver(current: &str, latest: &str) -> bool {
    let parse_tuple = |s: &str| -> (u64, u64, u64) {
        let trimmed = s.trim().trim_start_matches(['v', 'V']);
        let main_part = trimmed.split('-').next().unwrap_or(trimmed);
        let mut nums = main_part.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
        (
            nums.next().unwrap_or(0),
            nums.next().unwrap_or(0),
            nums.next().unwrap_or(0),
        )
    };
    parse_tuple(latest) > parse_tuple(current)
}

/// Extracts dynamic `(target_ceiling_brl, historical_low_effective_brl)` from cloud bundle.
pub fn extract_thresholds_from_bundle(bundle: &CloudBundle) -> (f64, f64) {
    let mut ceiling = DEFAULT_TARGET_CEILING_BRL;
    let mut low = DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL;

    if let Some(ls) = &bundle.latest_status {
        if let Some(c) = ls.get("target_ceiling_brl").and_then(|v| v.as_f64()) {
            if c > 0.0 {
                ceiling = c;
            }
        }
        if let Some(l) = ls.get("historical_low_effective_brl").and_then(|v| v.as_f64()) {
            if l > 0.0 {
                low = l;
            }
        }
    } else if let Some(ph) = &bundle.price_history {
        if let Some(meta) = ph.get("metadata") {
            if let Some(c) = meta.get("target_ceiling_brl").and_then(|v| v.as_f64()) {
                if c > 0.0 {
                    ceiling = c;
                }
            }
            if let Some(l) = meta
                .get("historical_low_effective_brl")
                .and_then(|v| v.as_f64())
            {
                if l > 0.0 {
                    low = l;
                }
            }
        }
    }

    (round2(ceiling), round2(low))
}

/// Builds deduplication key + notification copy if `latest_status.json` indicates Buy Zone.
pub fn build_buy_zone_notification(latest_status: &Value) -> Option<(String, String, String)> {
    let in_zone = latest_status
        .get("in_buy_zone")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if !in_zone {
        return None;
    }

    let ts = latest_status
        .get("latest_timestamp")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown");
    let best_eff = latest_status
        .get("best_effective_brl")
        .and_then(|v| v.as_f64())?;
    let ceiling = latest_status
        .get("target_ceiling_brl")
        .and_then(|v| v.as_f64())
        .unwrap_or(DEFAULT_TARGET_CEILING_BRL);
    let store = latest_status
        .get("best_store")
        .and_then(|v| v.as_str())
        .unwrap_or("Loja verificada");

    let key = format!("{}|{:.2}", ts, best_eff);
    let title = format!("Zona de Compra ativa — {}", format_brl(best_eff));
    let body = format!(
        "Book6 Pro 16\" (NP960XJG-LG1BR) por {} em {} (teto +10%: {}).",
        format_brl(best_eff),
        store,
        format_brl(ceiling)
    );
    Some((key, title, body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_and_format_brl() {
        assert_eq!(parse_brl_price("R$ 8.254,70"), Some(8254.70));
        assert_eq!(parse_brl_price("R$\u{00a0}12.869,10"), Some(12869.10));
        assert_eq!(parse_brl_price("10.349"), Some(10349.0));
        assert_eq!(parse_brl_price("14299.00"), Some(14299.0));
        assert_eq!(parse_brl_price("8800,00"), Some(8800.0));
        assert_eq!(parse_brl_price("sem preço"), None);

        assert_eq!(format_brl(8254.7), "R$ 8.254,70");
        assert_eq!(format_brl(10784.99), "R$ 10.784,99");
        assert_eq!(format_brl(9080.17), "R$ 9.080,17");
        assert_eq!(format_brl(-250.5), "-R$ 250,50");
    }

    #[test]
    fn test_sku_and_blocked_keyword_validation() {
        assert!(matches_target_model(
            "Notebook Samsung Galaxy Book6 Pro 16\" Ultra X7 32GB 1TB SSD",
            Some("NP960XJG-LG1BR")
        ));
        assert!(matches_target_model(
            "Samsung Galaxy Book6 Pro 16\" AMOLED 32 GB RAM 1 TB",
            None
        ));

        // Blocked models must be rejected
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 14\" NP940XJG 32GB 1TB",
            Some("NP940XJG-LG1BR")
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 16\" 16GB 1TB",
            Some("NP960XJG-LA2BR")
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Ultra 16\" RTX 5060 32GB",
            None
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 16\" NP960XJG-LG1BR Recondicionado",
            Some("NP960XJG-LG1BR")
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book4 Pro 16\" 32GB",
            None
        ));
    }

    #[test]
    fn test_buy_zone_and_sanity() {
        assert!(is_sane_price(8254.70));
        assert!(is_sane_price(14299.00));
        assert!(!is_sane_price(4999.99));
        assert!(!is_sane_price(19999.00));

        let (in_z, gap_b, gap_p) = compute_buy_zone(8900.00, 9080.17);
        assert!(in_z);
        assert_eq!(gap_b, -180.17);
        assert!(gap_p < 0.0);

        let (in_z2, gap_b2, gap_p2) = compute_buy_zone(10784.99, 9080.17);
        assert!(!in_z2);
        assert_eq!(gap_b2, 1704.82);
        assert_eq!(gap_p2, 18.78);
    }

    #[test]
    fn test_parse_qnc_html_all_coupons_data() {
        let html = r##"
        <html><head><title>Samsung Galaxy Book6 Pro NP960XJG-LG1BR 16" AMOLED</title></head>
        <body>
        <p>Última atualização: 12/dez às 19h27</p>
        <script>
        var allCouponsData = {
            "#coupon-1":{"storeName":"Samsung","lowestPriceWithoutDiscounts":"12.869","lowestPrice":"10.349","couponCode":"LIVE1212","affiliateUrl":"https:\/\/www.awin1.com\/cread.php?ued=https%3A%2F%2Fshop.samsung.com%2Fbr%2Fbook6%2Fp"},
            "#coupon-2":{"storeName":"Mercado Livre","lowestPriceWithoutDiscounts":"11.184","lowestPrice":"10.784","couponCode":"400 OFF","affiliateUrl":"https:\/\/www.mercadolivre.com.br\/p\/MLB78224604"}
        };
        </script>
        </body></html>
        "##;

        let (offers, updated) = parse_qnc_html(html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(updated.as_deref(), Some("12/dez às 19h27"));
        assert_eq!(offers.len(), 2);
        assert_eq!(offers[0].store, "Samsung Shop Brasil");
        assert_eq!(offers[0].price_cash_brl, Some(10349.0));
        assert_eq!(offers[0].price_list_brl, Some(12869.0));
        assert_eq!(offers[0].coupon.as_deref(), Some("LIVE1212"));
        assert_eq!(offers[0].url, "https://shop.samsung.com/br/book6/p");
        assert_eq!(offers[1].store, "Mercado Livre");
        assert_eq!(offers[1].price_cash_brl, Some(10784.0));
    }

    #[test]
    fn test_parse_bench_promos_html_ssr() {
        let html = r#"
        <html><head><title>Notebook Samsung Galaxy Book6 Pro 16 NP960XJG-LG1BR</title></head>
        <body>
          <div>
            <p>menor preço à vista via <strong>Mercado Livre</strong></p>
            <p><strong class="text-3xl">R$&nbsp;11.184,00</strong> <span>à vista</span></p>
          </div>
          <div>
            <p>menor preço parcelado via<!-- --> <strong>Mercado Livre</strong></p>
            <p><strong class="text-3xl">R$&nbsp;11.180,00</strong> <span>em <strong>10<!-- -->x</strong> de <strong>R$&nbsp;1.118,00</strong></span></p>
          </div>
        </body></html>
        "#;

        let offers = parse_bench_promos_html(html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(offers.len(), 1);
        assert_eq!(offers[0].store, "Mercado Livre");
        assert_eq!(offers[0].price_cash_brl, Some(11184.0));
        assert_eq!(offers[0].price_installment_brl, Some(11180.0));
        assert_eq!(offers[0].installments_max, Some(10));
        assert_eq!(
            offers[0].installment_detail.as_deref(),
            Some("10x s/ juros de R$ 1.118,00")
        );
    }

    #[test]
    fn test_parse_samsung_vtex_json() {
        let sample = r#"[
          {
            "productName": "Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD",
            "link": "https://shop.samsung.com.br/book6-pro/p",
            "items": [
              {
                "itemId": "16017",
                "referenceId": [{"Key": "RefId", "Value": "NP960XJG-LG1BR"}],
                "sellers": [
                  {
                    "commertialOffer": {
                      "Price": 14299.0,
                      "ListPrice": 14299.0,
                      "AvailableQuantity": 50,
                      "Installments": [
                        {"PaymentSystemName": "Pix", "PaymentSystemGroupName": "pix", "NumberOfInstallments": 1, "InterestRate": 0.0, "TotalValuePlusInterestRate": 12869.1, "Value": 12869.1},
                        {"PaymentSystemName": "Visa", "PaymentSystemGroupName": "creditCardPaymentGroup", "NumberOfInstallments": 18, "InterestRate": 0.0, "TotalValuePlusInterestRate": 14299.0, "Value": 794.38}
                      ]
                    }
                  }
                ]
              }
            ]
          }
        ]"#;

        let offers = parse_samsung_vtex_json(sample, DEFAULT_TARGET_CEILING_BRL).unwrap();
        assert_eq!(offers.len(), 1);
        assert_eq!(offers[0].sku.as_deref(), Some("NP960XJG-LG1BR"));
        assert!(offers[0].in_stock);
        assert_eq!(offers[0].price_cash_brl, Some(12869.1));
        assert_eq!(offers[0].price_installment_brl, Some(14299.0));
        assert_eq!(offers[0].installments_max, Some(18));
        assert_eq!(
            offers[0].installment_detail.as_deref(),
            Some("18x s/ juros de R$ 794,38")
        );
    }

    #[test]
    fn test_semver_comparison() {
        assert!(compare_semver("1.0.0", "v1.0.1"));
        assert!(compare_semver("1.0.0", "1.1.0"));
        assert!(compare_semver("1.0.9", "2.0.0"));
        assert!(!compare_semver("1.0.0", "v1.0.0"));
        assert!(!compare_semver("1.2.0", "v1.1.9"));
    }

    #[test]
    fn test_buy_zone_notification_dedup_key() {
        let out_of_zone = serde_json::json!({
            "in_buy_zone": false,
            "latest_timestamp": "2026-12-12T18:00:00-03:00",
            "best_effective_brl": 10784.99,
            "target_ceiling_brl": 9080.17,
            "best_store": "Mercado Livre"
        });
        assert!(build_buy_zone_notification(&out_of_zone).is_none());

        let in_zone = serde_json::json!({
            "in_buy_zone": true,
            "latest_timestamp": "2026-12-13T10:00:00-03:00",
            "best_effective_brl": 8990.00,
            "target_ceiling_brl": 9080.17,
            "best_store": "Inter Shop"
        });
        let (key, title, body) = build_buy_zone_notification(&in_zone).unwrap();
        assert_eq!(key, "2026-12-13T10:00:00-03:00|8990.00");
        assert!(title.contains("R$ 8.990,00"));
        assert!(body.contains("Inter Shop"));
    }

    #[test]
    fn test_settings_sanitization() {
        let s = AppSettings {
            minimize_to_tray: false,
            notify_buy_zone: true,
            sync_interval_minutes: 45,
            theme: "purple".to_string(),
            last_notified_key: None,
        }
        .sanitized();
        assert_eq!(s.sync_interval_minutes, 60);
        assert_eq!(s.theme, "system");
    }

    #[test]
    fn test_parse_qnc_fallback_without_all_coupons_data() {
        let html = r#"
        <html><head><title>Samsung Galaxy Book6 Pro NP960XJG-LG1BR</title></head>
        <body>
          <div class="lowest-price"><a class="button">R$ 10.499,00</a></div>
          <p class="coupon-code copy">MEUDESCONTO</p>
        </body></html>
        "#;
        let (offers, _) = parse_qnc_html(html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(offers.len(), 1);
        assert_eq!(offers[0].price_cash_brl, Some(10499.0));
        assert_eq!(offers[0].coupon.as_deref(), Some("MEUDESCONTO"));
    }

    #[test]
    fn test_aggregate_live_report_and_out_of_stock_exclusion() {
        let src_ok = LiveSourceResult {
            source_id: "qnc".to_string(),
            source_name: "Qual Notebook Comprar".to_string(),
            source_url: QNC_URL.to_string(),
            status: "OK".to_string(),
            http_status: Some(200),
            elapsed_ms: 420,
            last_updated_text: None,
            message: "OK".to_string(),
            offers: vec![
                LiveOffer {
                    source: "Qual Notebook Comprar".to_string(),
                    store: "Loja Sem Estoque".to_string(),
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(7999.0),
                    price_list_brl: None,
                    price_installment_brl: None,
                    installments_max: None,
                    installment_detail: None,
                    coupon: None,
                    payment_summary: "Sem estoque".to_string(),
                    url: QNC_URL.to_string(),
                    in_stock: false,
                    in_buy_zone: false,
                },
                LiveOffer {
                    source: "Qual Notebook Comprar".to_string(),
                    store: "Samsung Shop Brasil".to_string(),
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(8990.0),
                    price_list_brl: Some(12869.0),
                    price_installment_brl: Some(9050.0),
                    installments_max: Some(10),
                    installment_detail: Some("10x s/ juros de R$ 905,00".to_string()),
                    coupon: Some("PROMO".to_string()),
                    payment_summary: "Promo".to_string(),
                    url: SAMSUNG_PRODUCT_URL.to_string(),
                    in_stock: true,
                    in_buy_zone: true,
                },
            ],
        };

        let report = aggregate_live_report(
            vec![src_ok],
            DEFAULT_TARGET_CEILING_BRL,
            DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL,
            "2026-12-13T10:00:00-03:00".to_string(),
        );
        assert_eq!(report.sources_ok, 1);
        assert_eq!(report.best_cash_brl, Some(8990.0));
        assert_eq!(report.best_cash_store.as_deref(), Some("Samsung Shop Brasil"));
        assert_eq!(report.best_installment_brl, Some(9050.0));
        assert!(report.in_buy_zone);
        assert_eq!(report.gap_to_ceiling_brl, Some(-90.17));
    }

    #[test]
    fn test_extract_thresholds_from_bundle() {
        let empty = CloudBundle {
            price_history: None,
            weekly_summary: None,
            latest_status: None,
            source_mode: "empty".to_string(),
            synced_at_iso: "2026-12-13T10:00:00-03:00".to_string(),
            warnings: vec![],
        };
        assert_eq!(
            extract_thresholds_from_bundle(&empty),
            (DEFAULT_TARGET_CEILING_BRL, DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL)
        );

        let with_ls = CloudBundle {
            price_history: None,
            weekly_summary: None,
            latest_status: Some(serde_json::json!({
                "target_ceiling_brl": 8800.0,
                "historical_low_effective_brl": 8000.0
            })),
            source_mode: "cloud".to_string(),
            synced_at_iso: "2026-12-13T10:00:00-03:00".to_string(),
            warnings: vec![],
        };
        assert_eq!(extract_thresholds_from_bundle(&with_ls), (8800.0, 8000.0));
    }

    #[tokio::test]
    #[ignore = "hits live internet endpoints; run manually with --ignored"]
    async fn test_live_sources_smoke_ignored() {
        let client = reqwest::Client::builder()
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
            .timeout(Duration::from_secs(15))
            .build()
            .unwrap();
        let report = run_live_check(
            &client,
            DEFAULT_TARGET_CEILING_BRL,
            DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL,
        )
        .await;
        println!(
            "LIVE SMOKE: {}/{} OK | best_cash={:?} ({:?}) | best_inst={:?} ({:?} / {:?})",
            report.sources_ok,
            report.sources_total,
            report.best_cash_brl,
            report.best_cash_store,
            report.best_installment_brl,
            report.best_installment_store,
            report.best_installment_detail
        );
        for s in &report.sources {
            println!(
                "  SOURCE {}: status={} http={:?} offers={} msg={}",
                s.source_name,
                s.status,
                s.http_status,
                s.offers.len(),
                s.message
            );
        }
        assert!(report.sources_ok >= 2, "Expected at least 2 live sources OK");
    }
}
