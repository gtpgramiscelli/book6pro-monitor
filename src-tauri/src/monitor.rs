use chrono::{FixedOffset, Utc};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const TARGET_SKU: &str = "NP960XJG-LG1BR";
pub const TARGET_EAN: &str = "7892509150347";
pub const PRODUCT_NAME: &str = "Samsung Galaxy Book6 Pro 16\" (Ultra X7 / 32 GB / 1 TB)";

pub const MIN_SANE_BRL: f64 = 5500.0;
pub const MAX_SANE_BRL: f64 = 18000.0;

pub const DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL: f64 = 8254.70;
pub const DEFAULT_HISTORICAL_LOW_DIRECT_BRL: f64 = 8893.00;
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
pub const INTER_SHOP_URL: &str =
    "https://shopping.inter.co/Notebook-Samsung-Galaxy-Book6/pa/ea5c2894-1f2e-42d7-bccc-e6f340475679";
pub const BOLETANDO_URL: &str = "https://boletando.com/notebook-ultrafino-samsung-galaxy-book6-pro-16-touch-amoled-2x-3k-intel-core-ultra-x7-358h-32gb-ram-1tb-ssd-intel-arc-b390-galaxy-ai-windows-11-home-1-59-kg-np960xjg-lg1br/";

pub const SAMSUNG_VTEX_ENDPOINTS: &[&str] = &[
    "https://shop.samsung.com/br/api/catalog_system/pub/products/search?fq=alternateIds_RefId:NP960XJG-LG1BR",
    "https://shop.samsung.com/br/api/catalog_system/pub/products/search?fq=alternateIds_Ean:7892509150347",
    "https://shop.samsung.com/br/api/catalog_system/pub/products/search/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p",
];

pub const BLOCKED_KEYWORDS: &[&str] = &[
    "np940",
    "la2br",
    "la1br",
    "lg2br",
    "14\"",
    "14”",
    "14'",
    "14 pol",
    "14,0",
    "14.0",
    "14 amoled",
    "16gb",
    "16 gb",
    "512gb",
    "512 gb",
    "ultra 5",
    "ultra 7 355",
    "356h",
    "5-325",
    "5 325",
    "325h",
    "325u",
    "rtx 5060",
    "book4",
    "book 4",
    "book5",
    "book 5",
    "book6 ultra",
    "book 6 ultra",
    "360",
    "buds",
    "caixa aberta",
    "usado",
    "recondicionado",
    "seminovo",
    "seminova",
    "vitrine",
    "mostruário",
    "mostruario",
    "open box",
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
    pub source_mode: String, // "cloud" | "partial" | "cache" | "empty"
    pub synced_at_iso: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveOffer {
    pub source: String,
    #[serde(default)]
    pub corroborated_by: Vec<String>,
    pub store: String,
    pub title: String,
    pub sku: Option<String>,
    pub price_cash_brl: Option<f64>,
    pub price_effective_brl: Option<f64>,
    pub price_list_brl: Option<f64>,
    pub price_installment_brl: Option<f64>,
    pub installments_max: Option<u32>,
    pub installment_detail: Option<String>,
    pub coupon: Option<String>,
    pub cashback_pct: Option<f64>,
    pub cashback_brl: Option<f64>,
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
    pub stores_count: usize,
    pub best_cash_brl: Option<f64>,
    pub best_effective_brl: Option<f64>,
    pub best_cash_store: Option<String>,
    pub best_effective_store: Option<String>,
    pub best_effective_coupon: Option<String>,
    pub best_effective_cashback_pct: Option<f64>,
    pub best_installment_brl: Option<f64>,
    pub best_installment_store: Option<String>,
    pub best_installment_detail: Option<String>,
    pub in_buy_zone: bool,
    pub buy_zone_trigger: Option<String>,
    pub gap_to_ceiling_brl: Option<f64>,
    pub gap_to_ceiling_pct: Option<f64>,
    pub sources: Vec<LiveSourceResult>,
    pub consolidated_offers: Vec<LiveOffer>,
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

// ---------------------------------------------------------------------------
// Cached compiled regular expressions (OnceLock)
// ---------------------------------------------------------------------------

fn re_html_comments() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?s)<!--.*?-->").expect("valid comment regex"))
}

fn re_qnc_updated() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)[ÚU]ltima atualiza[çc][ãa]o:\s*([^<\n\r]{3,48})")
            .expect("valid qnc updated regex")
    })
}

fn re_qnc_store_class() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?i)<div[^>]*class="[^"]*\bstore\s+([a-z0-9_-]+)[^"]*""#)
            .expect("valid qnc store class regex")
    })
}

fn re_qnc_store_title() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?i)title="(?:Ver na loja|Abrir o link da loja)\s+([^"]+)""#)
            .expect("valid qnc store title regex")
    })
}

fn re_qnc_lowest_price() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)class="[^"]*lowest-price[^"]*"[^>]*>.*?R\$\s*(?:</[^>]+>\s*)*([\d\.,]+)"#,
        )
        .expect("valid qnc lowest price regex")
    })
}

fn re_qnc_coupon() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?is)class="[^"]*coupon-code[^"]*"[^>]*>([^<]{2,36})<"#)
            .expect("valid qnc coupon regex")
    })
}

fn re_qnc_installments() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)class="[^"]*has-installments[^"]*"[^>]*>.*?(\d{1,2})\s*x\s*(?:</[^>]+>\s*)*de\s*R\$\s*(?:<[^>]+>\s*)*([\d\.,]+)"#,
        )
        .expect("valid qnc installments regex")
    })
}

fn re_qnc_cta_href() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?is)<div[^>]*class="[^"]*\bcta\b[^"]*"[^>]*>.*?href="([^"]+)""#)
            .expect("valid qnc cta href regex")
    })
}

fn re_bench_cash_hero() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)menor pre[çc]o [àa] vista via\s*<strong[^>]*>([^<]{2,60})</strong>.*?R\$\s*([\d\.,]+)"#,
        )
        .expect("valid bench cash regex")
    })
}

fn re_bench_inst_hero() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)menor pre[çc]o parcelado via\s*<strong[^>]*>([^<]{2,60})</strong>.*?R\$\s*([\d\.,]+).*?em\s*<strong[^>]*>\s*(\d{1,2})\s*x\s*</strong>\s*de\s*<strong[^>]*>\s*R\$\s*([\d\.,]+)\s*</strong>"#,
        )
        .expect("valid bench inst regex")
    })
}

fn re_bench_rsc_inst_hero() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)menor pre[çc]o parcelado via.{0,120}"children":"([^"]{2,60})".{0,260}R\$\s*([\d\.,]+).{0,200}\[(\d{1,2}),"x\s*"\].{0,160}R\$\s*([\d\.,]+)"#,
        )
        .expect("valid bench rsc inst hero regex")
    })
}

fn re_bench_rsc_cash() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?is)"className":"text-lg","children":"R\$\s*([\d\.,]+)""#)
            .expect("valid bench rsc cash regex")
    })
}

fn re_bench_rsc_card_inst() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?is)"ou".{0,80}"children":"R\$\s*([\d\.,]+)".{0,120}\[(\d{1,2}),"x\s*"\].{0,120}"children":"R\$\s*([\d\.,]+)""#,
        )
        .expect("valid bench rsc card inst regex")
    })
}

fn re_bench_rsc_deal_url() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#""dealUrl":"([^"]+)""#).expect("valid bench dealUrl regex")
    })
}

fn re_bench_rsc_coupon() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#""coupon":"([^"]{2,40})""#).expect("valid bench coupon regex")
    })
}

fn re_bench_rsc_cashback_num() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#""cashback":\s*(?:\{[^{}]{0,120}"(?:value|percentage)":\s*)?(\d+(?:\.\d+)?)"#)
            .expect("valid bench cashback regex")
    })
}

fn re_next_data() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?is)<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>"#)
            .expect("valid next_data regex")
    })
}

fn re_json_ld() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?is)<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>"#)
            .expect("valid json-ld regex")
    })
}

fn re_boletando_verified() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)Pre[çc]o verificado em\s*(\d{2}/\d{2}/\d{4})")
            .expect("valid boletando verified date regex")
    })
}

// ---------------------------------------------------------------------------
// Formatting, Math, Validation & Normalization
// ---------------------------------------------------------------------------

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

pub fn format_pct_br(pct: f64) -> String {
    if (pct.fract()).abs() < 0.01 {
        format!("{:.0}", pct)
    } else {
        format!("{:.1}", pct).replace('.', ",")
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
        || lower.contains("16”")
        || lower.contains("16″")
        || lower.contains("16 pol")
        || lower.contains("tela 16")
        || lower.contains("pro 16")
        || lower.contains("pro, 16")
        || lower.contains("16,0")
        || lower.contains("16.0");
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

fn fix_double_query_marks(url: &str) -> String {
    if let Some(first_q) = url.find('?') {
        let (head, rest) = url.split_at(first_q + 1);
        if rest.contains('?') {
            return format!("{}{}", head, rest.replace('?', "&"));
        }
    }
    url.to_string()
}

pub fn unwrap_affiliate_url(raw_url: &str, fallback_url: &str) -> String {
    let unescaped = raw_url
        .trim()
        .replace("\\/", "/")
        .replace("\\u0026", "&")
        .replace("&#038;", "&")
        .replace("&#38;", "&")
        .replace("&amp;", "&");

    let ued_start = unescaped
        .find("?ued=")
        .map(|i| i + 5)
        .or_else(|| unescaped.find("&ued=").map(|i| i + 5));

    if let Some(start) = ued_start {
        let rest = &unescaped[start..];
        let encoded = rest.split('&').next().unwrap_or(rest);
        let decoded = fix_double_query_marks(&percent_decode(encoded));
        if decoded.starts_with("https://") {
            return decoded;
        }
    }

    let cleaned = fix_double_query_marks(&unescaped);
    if cleaned.starts_with("https://") {
        cleaned
    } else {
        fallback_url.to_string()
    }
}

pub fn normalize_store_name(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_lowercase();
    if lower.is_empty() {
        return "Loja parceira".to_string();
    }
    if lower.contains("clube samsung") {
        return "Clube Samsung".to_string();
    }
    if lower.contains("inter") {
        return "Inter Shop".to_string();
    }
    if lower.contains("magazine") || lower.contains("magalu") {
        return "Magazine Luiza".to_string();
    }
    if lower.contains("mercado livre") || lower.contains("mercadolivre") {
        return "Mercado Livre".to_string();
    }
    if lower.contains("amazon") {
        return "Amazon Brasil".to_string();
    }
    if lower.contains("samsung") {
        return "Samsung Shop Brasil".to_string();
    }
    if lower.contains("kabum") {
        return "KaBuM!".to_string();
    }
    if lower.contains("fast shop") || lower.contains("fastshop") {
        return "Fast Shop".to_string();
    }
    if lower.contains("casas bahia") {
        return "Casas Bahia".to_string();
    }
    trimmed.to_string()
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
    let no_comments = re_html_comments().replace_all(html, "");
    no_comments
        .replace('\u{00a0}', " ")
        .replace("&nbsp;", " ")
        .replace("&#038;", "&")
        .replace("&#38;", "&")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#34;", "\"")
        .replace("&#8211;", "–")
        .replace("&ndash;", "–")
        .replace("&#8243;", "\"")
}

fn offer_best_effective(offer: &LiveOffer) -> Option<f64> {
    offer
        .price_effective_brl
        .or(offer.price_cash_brl)
        .filter(|p| is_sane_price(*p))
}

fn offer_best_comparable(offer: &LiveOffer) -> Option<f64> {
    let eff = offer_best_effective(offer);
    let inst = offer.price_installment_brl.filter(|p| is_sane_price(*p));
    match (eff, inst) {
        (Some(e), Some(i)) => Some(e.min(i)),
        (Some(e), None) => Some(e),
        (None, Some(i)) => Some(i),
        (None, None) => None,
    }
}

fn is_direct_retailer_url(url: &str) -> bool {
    let lower = url.to_lowercase();
    lower.contains("shop.samsung.com")
        || lower.contains("samsung.com/br/")
        || lower.contains("shopping.inter.co")
        || lower.contains("mercadolivre.com.br")
        || lower.contains("magazineluiza.com.br")
        || lower.contains("magazinevoce.com.br")
        || lower.contains("amazon.com.br")
}

// ---------------------------------------------------------------------------
// Parser 1: Qual Notebook Comprar (full .all-prices-list + allCouponsData)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct QncCouponEntry {
    store: String,
    lowest: Option<f64>,
    normal: Option<f64>,
    coupon: Option<String>,
    url: String,
    used: bool,
}

fn build_qnc_summary(
    price_cash: f64,
    normal: Option<f64>,
    coupon: Option<&str>,
    installment_detail: Option<&str>,
    price_inst: Option<f64>,
) -> String {
    let mut parts = Vec::new();
    match (coupon, normal) {
        (Some(c), Some(n)) if (n - price_cash).abs() >= 1.0 => {
            parts.push(format!("À vista c/ cupom {} (normal {})", c, format_brl(n)));
        }
        (Some(c), _) => parts.push(format!("À vista c/ cupom {}", c)),
        (None, Some(n)) if (n - price_cash).abs() >= 1.0 => {
            parts.push(format!("À vista (normal {})", format_brl(n)));
        }
        (None, _) => parts.push(format!("{} à vista", format_brl(price_cash))),
    }
    if let Some(det) = installment_detail {
        if let Some(inst_total) = price_inst {
            if (inst_total - price_cash).abs() >= 10.0 {
                parts.push(format!("ou {} ({})", format_brl(inst_total), det));
            } else {
                parts.push(format!("ou {}", det));
            }
        } else {
            parts.push(format!("ou {}", det));
        }
    }
    parts.join(" · ")
}

/// Parses Qual Notebook Comprar product page HTML for NP960XJG-LG1BR.
/// Extracts ALL listed stores from `.all-prices-list` (with and without coupons,
/// including `.has-installments`) and enriches them from `var allCouponsData`.
pub fn parse_qnc_html(html: &str, ceiling: f64) -> (Vec<LiveOffer>, Option<String>) {
    let normalized = strip_html_comments_and_spaces(html);

    let last_updated = re_qnc_updated()
        .captures(&normalized)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string());

    let lower = normalized.to_lowercase();
    if !lower.contains("np960xjg-lg1br") && !lower.contains("book6 pro") {
        return (Vec::new(), last_updated);
    }

    // 1. Parse `var allCouponsData = {...}` into a keyed map for enrichment & fallback
    let mut coupon_entries: BTreeMap<String, QncCouponEntry> = BTreeMap::new();
    let mut store_to_coupon_key: HashMap<String, String> = HashMap::new();

    if let Some(marker) = normalized.find("allCouponsData") {
        if let Some(eq_rel) = normalized[marker..].find('{') {
            let brace_pos = marker + eq_rel;
            if let Some(json_slice) = extract_balanced_json_object(&normalized, brace_pos) {
                if let Ok(map) = serde_json::from_str::<BTreeMap<String, Value>>(json_slice) {
                    for (key, item) in map {
                        let store_raw = item
                            .get("storeName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Loja parceira");
                        let store = normalize_store_name(store_raw);
                        let lowest = item
                            .get("lowestPrice")
                            .and_then(|v| v.as_str())
                            .and_then(parse_brl_price)
                            .filter(|p| is_sane_price(*p));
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
                            .map(|u| unwrap_affiliate_url(u, QNC_URL))
                            .unwrap_or_else(|| QNC_URL.to_string());

                        store_to_coupon_key
                            .entry(store.to_lowercase())
                            .or_insert_with(|| key.clone());
                        coupon_entries.insert(
                            key,
                            QncCouponEntry {
                                store,
                                lowest,
                                normal,
                                coupon,
                                url,
                                used: false,
                            },
                        );
                    }
                }
            }
        }
    }

    let mut offers = Vec::new();

    // 2. Primary strategy: parse ALL `.all-prices-item` blocks inside `.all-prices-list`
    if let Some(list_start) = normalized.find("all-prices-list") {
        let tail = &normalized[list_start..];
        let list_end = tail
            .find("class=\"buy-box")
            .or_else(|| tail.find("class=\"price-history"))
            .unwrap_or(tail.len());
        let list_section = &tail[..list_end];

        for item_block in list_section.split("all-prices-item").skip(1) {
            let store_raw = re_qnc_store_class()
                .captures(item_block)
                .and_then(|c| c.get(1))
                .map(|m| m.as_str())
                .or_else(|| {
                    re_qnc_store_title()
                        .captures(item_block)
                        .and_then(|c| c.get(1))
                        .map(|m| m.as_str())
                })
                .unwrap_or("Loja parceira");
            let mut store = normalize_store_name(store_raw);

            let mut price_cash = re_qnc_lowest_price()
                .captures(item_block)
                .and_then(|c| c.get(1))
                .and_then(|m| parse_brl_price(m.as_str()))
                .filter(|p| is_sane_price(*p));

            let mut coupon = re_qnc_coupon()
                .captures(item_block)
                .and_then(|c| c.get(1))
                .map(|m| m.as_str().trim().to_string())
                .filter(|s| !s.is_empty());

            let cta_href = re_qnc_cta_href()
                .captures(item_block)
                .and_then(|c| c.get(1))
                .map(|m| m.as_str().trim().to_string());

            let mut normal_price: Option<f64> = None;
            let mut resolved_url = QNC_URL.to_string();

            // Cross-enrich from allCouponsData via CTA hash key or store match
            let matched_key = cta_href
                .as_deref()
                .filter(|h| h.starts_with('#') && coupon_entries.contains_key(*h))
                .map(|h| h.to_string())
                .or_else(|| {
                    if coupon.is_some() {
                        store_to_coupon_key.get(&store.to_lowercase()).cloned()
                    } else {
                        None
                    }
                });

            if let Some(key) = matched_key {
                if let Some(ce) = coupon_entries.get_mut(&key) {
                    ce.used = true;
                    if !ce.store.is_empty() {
                        store = ce.store.clone();
                    }
                    if price_cash.is_none() {
                        price_cash = ce.lowest;
                    }
                    normal_price = ce.normal;
                    if coupon.is_none() {
                        coupon = ce.coupon.clone();
                    }
                    resolved_url = ce.url.clone();
                }
            } else if let Some(href) = cta_href.as_deref() {
                if !href.starts_with('#') && !href.starts_with("javascript:") {
                    resolved_url = unwrap_affiliate_url(href, QNC_URL);
                }
            }

            // Parse optional `.has-installments` ("10x de R$ 1.189", "12x de R$ 991")
            let mut price_inst: Option<f64> = None;
            let mut inst_max: Option<u32> = None;
            let mut inst_detail: Option<String> = None;

            if let Some(cap) = re_qnc_installments().captures(item_block) {
                let n = cap.get(1).and_then(|m| m.as_str().parse::<u32>().ok());
                let per = cap.get(2).and_then(|m| parse_brl_price(m.as_str()));
                if let (Some(count), Some(per_val)) = (n, per) {
                    if count > 1 && per_val > 0.0 {
                        let raw_total = round2(count as f64 * per_val);
                        // QNC truncates centavos in installment display (e.g. 12x R$ 991 = 11.892 vs R$ 11.899).
                        // If raw_total is within R$1/installment of cash price, total equals cash price.
                        let total = match price_cash {
                            Some(c) if (raw_total - c).abs() <= count as f64 => c,
                            _ => raw_total,
                        };
                        if is_sane_price(total) {
                            price_inst = Some(total);
                            inst_max = Some(count);
                            inst_detail =
                                Some(format!("{}x s/ juros de {}", count, format_brl(per_val)));
                        }
                    }
                }
            }

            if let Some(cash) = price_cash {
                let best_cmp = price_inst.map_or(cash, |i| cash.min(i));
                let (in_zone, _, _) = compute_buy_zone(best_cmp, ceiling);
                let summary = build_qnc_summary(
                    cash,
                    normal_price,
                    coupon.as_deref(),
                    inst_detail.as_deref(),
                    price_inst,
                );

                offers.push(LiveOffer {
                    source: "Qual Notebook Comprar".to_string(),
                    corroborated_by: vec!["Qual Notebook Comprar".to_string()],
                    store,
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(cash),
                    price_effective_brl: Some(cash),
                    price_list_brl: normal_price.or(price_inst),
                    price_installment_brl: price_inst,
                    installments_max: inst_max,
                    installment_detail: inst_detail,
                    coupon,
                    cashback_pct: None,
                    cashback_brl: None,
                    payment_summary: summary,
                    url: resolved_url,
                    in_stock: true,
                    in_buy_zone: in_zone,
                });
            }
        }
    }

    // 3. Emit any unconsumed `allCouponsData` entries (e.g., pages without `.all-prices-list`)
    for ce in coupon_entries.into_values() {
        if ce.used {
            continue;
        }
        if let Some(cash) = ce.lowest {
            let (in_zone, _, _) = compute_buy_zone(cash, ceiling);
            let summary = build_qnc_summary(cash, ce.normal, ce.coupon.as_deref(), None, None);
            offers.push(LiveOffer {
                source: "Qual Notebook Comprar".to_string(),
                corroborated_by: vec!["Qual Notebook Comprar".to_string()],
                store: ce.store,
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: Some(cash),
                price_effective_brl: Some(cash),
                price_list_brl: ce.normal,
                price_installment_brl: None,
                installments_max: None,
                installment_detail: None,
                coupon: ce.coupon,
                cashback_pct: None,
                cashback_brl: None,
                payment_summary: summary,
                url: ce.url,
                in_stock: true,
                in_buy_zone: in_zone,
            });
        }
    }

    // 4. Last-resort fallback: parse top-level lowest-price button if neither structure was found
    if offers.is_empty() {
        let coupon = re_qnc_coupon()
            .captures(&normalized)
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim().to_string())
            .filter(|s| !s.is_empty());

        for cap in re_qnc_lowest_price().captures_iter(&normalized) {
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
                    corroborated_by: vec!["Qual Notebook Comprar".to_string()],
                    store: "Qual Notebook Comprar".to_string(),
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(price),
                    price_effective_brl: Some(price),
                    price_list_brl: None,
                    price_installment_brl: None,
                    installments_max: None,
                    installment_detail: None,
                    coupon: coupon.clone(),
                    cashback_pct: None,
                    cashback_brl: None,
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
        offer_best_comparable(a)
            .unwrap_or(f64::MAX)
            .partial_cmp(&offer_best_comparable(b).unwrap_or(f64::MAX))
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.store.cmp(&b.store))
    });

    (offers, last_updated)
}

// ---------------------------------------------------------------------------
// Parser 2: Bench Promos (full RSC retailer cards + SSR hero fallback)
// ---------------------------------------------------------------------------

/// Parses Bench Promos HTML + Next.js RSC payload, returning `(active_offers, unavailable_count)`.
pub fn parse_bench_promos_detailed(html: &str, ceiling: f64) -> (Vec<LiveOffer>, usize) {
    let normalized = strip_html_comments_and_spaces(html);
    let lower = normalized.to_lowercase();
    if !lower.contains("np960xjg") && !lower.contains("book6 pro") {
        return (Vec::new(), 0);
    }

    let unescaped = normalized
        .replace("\\\"", "\"")
        .replace("\\u0026", "&")
        .replace("\\\\", "\\");

    let mut card_offers: Vec<LiveOffer> = Vec::new();
    let mut unavailable_count: usize = 0;

    // 1. Primary strategy: parse ALL retailer cards in the Next.js RSC payload
    let marker = r#"text-sm font-semibold text-muted-foreground","children":""#;
    if unescaped.contains(marker) {
        let mut seen_by_store: HashMap<String, usize> = HashMap::new();

        for chunk in unescaped.split(marker).skip(1) {
            let store_end = match chunk.find('"') {
                Some(idx) if idx > 0 && idx <= 60 => idx,
                _ => continue,
            };
            let store_raw = &chunk[..store_end];
            let store = normalize_store_name(store_raw);

            // Bound chunk to this single card
            let card_limit = chunk
                .find("rounded-xl border bg-card")
                .unwrap_or_else(|| chunk.len().min(3600));
            let card = &chunk[..card_limit];

            let deal_url = re_bench_rsc_deal_url()
                .captures(card)
                .and_then(|c| c.get(1))
                .map(|m| unwrap_affiliate_url(m.as_str(), BENCH_URL))
                .unwrap_or_else(|| BENCH_URL.to_string());

            let coupon = re_bench_rsc_coupon()
                .captures(card)
                .and_then(|c| c.get(1))
                .map(|m| m.as_str().trim().to_string())
                .filter(|s| !s.is_empty() && !s.starts_with('$'));

            let cashback_pct = re_bench_rsc_cashback_num()
                .captures(card)
                .and_then(|c| c.get(1))
                .and_then(|m| m.as_str().parse::<f64>().ok())
                .filter(|pct| *pct > 0.0 && *pct <= 50.0);

            let cash_price = re_bench_rsc_cash()
                .captures(card)
                .and_then(|c| c.get(1))
                .and_then(|m| parse_brl_price(m.as_str()))
                .filter(|p| is_sane_price(*p));

            let inst_match = re_bench_rsc_card_inst().captures(card).and_then(|c| {
                let total = parse_brl_price(c.get(1)?.as_str()).filter(|p| is_sane_price(*p))?;
                let count = c.get(2)?.as_str().trim().parse::<u32>().ok()?;
                let per = parse_brl_price(c.get(3)?.as_str())?;
                if count > 1 && per > 0.0 {
                    Some((total, count, per))
                } else {
                    None
                }
            });

            if cash_price.is_none() && inst_match.is_none() {
                if card.contains("Indisponível") {
                    unavailable_count += 1;
                }
                continue;
            }

            let (cashback_brl, effective_price) = match (cash_price, cashback_pct) {
                (Some(c), Some(pct)) => {
                    let cb = round2(c * (pct / 100.0));
                    let eff = round2(c - cb);
                    if is_sane_price(eff) {
                        (Some(cb), Some(eff))
                    } else {
                        (None, Some(c))
                    }
                }
                (Some(c), None) => (None, Some(c)),
                (None, _) => (None, None),
            };

            let (inst_total, inst_count, inst_detail) = match inst_match {
                Some((t, n, per)) => (
                    Some(t),
                    Some(n),
                    Some(format!("{}x s/ juros de {}", n, format_brl(per))),
                ),
                None => (None, None, None),
            };

            let best_cmp = match (effective_price, inst_total) {
                (Some(e), Some(i)) => e.min(i),
                (Some(e), None) => e,
                (None, Some(i)) => i,
                (None, None) => continue,
            };
            let (in_zone, _, _) = compute_buy_zone(best_cmp, ceiling);

            let payment_summary = match (cash_price, effective_price, cashback_pct, inst_total, &inst_detail, &coupon) {
                (Some(c), Some(e), Some(pct), Some(t), Some(det), _) if (c - e).abs() >= 1.0 => {
                    format!(
                        "{} ({}% cashback → {}) ou {} ({})",
                        format_brl(c),
                        format_pct_br(pct),
                        format_brl(e),
                        format_brl(t),
                        det
                    )
                }
                (Some(c), _, _, Some(t), Some(det), Some(cp)) => format!(
                    "{} à vista (cupom {}) ou {} ({})",
                    format_brl(c),
                    cp,
                    format_brl(t),
                    det
                ),
                (Some(c), _, _, Some(t), Some(det), None) => format!(
                    "{} à vista ou {} ({})",
                    format_brl(c),
                    format_brl(t),
                    det
                ),
                (Some(c), _, _, None, _, Some(cp)) => {
                    format!("{} à vista (cupom {})", format_brl(c), cp)
                }
                (Some(c), _, _, None, _, None) => format!("{} à vista", format_brl(c)),
                (None, _, _, Some(t), Some(det), _) => {
                    format!("Parcelado: {} ({})", format_brl(t), det)
                }
                _ => "Oferta coletada no Bench Promos".to_string(),
            };

            let offer = LiveOffer {
                source: "Bench Promos".to_string(),
                corroborated_by: vec!["Bench Promos".to_string()],
                store: store.clone(),
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: cash_price,
                price_effective_brl: effective_price,
                price_list_brl: inst_total,
                price_installment_brl: inst_total,
                installments_max: inst_count,
                installment_detail: inst_detail,
                coupon,
                cashback_pct,
                cashback_brl,
                payment_summary,
                url: deal_url,
                in_stock: true,
                in_buy_zone: in_zone,
            };

            // Deduplicate identical retailer cards within Bench Promos (e.g. two Samsung affiliate links)
            let store_key = store.to_lowercase();
            if let Some(&existing_idx) = seen_by_store.get(&store_key) {
                let existing = &card_offers[existing_idx];
                let existing_score = offer_best_comparable(existing).unwrap_or(f64::MAX);
                let new_score = offer_best_comparable(&offer).unwrap_or(f64::MAX);
                let better_price = new_score + 0.01 < existing_score;
                let same_price_better_url = (new_score - existing_score).abs() <= 0.50
                    && is_direct_retailer_url(&offer.url)
                    && !is_direct_retailer_url(&existing.url);
                if better_price || same_price_better_url {
                    card_offers[existing_idx] = offer;
                }
            } else {
                seen_by_store.insert(store_key, card_offers.len());
                card_offers.push(offer);
            }
        }
    }

    if !card_offers.is_empty() {
        card_offers.sort_by(|a, b| {
            offer_best_comparable(a)
                .unwrap_or(f64::MAX)
                .partial_cmp(&offer_best_comparable(b).unwrap_or(f64::MAX))
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.store.cmp(&b.store))
        });
        return (card_offers, unavailable_count);
    }

    // 2. Fallback: SSR hero cash + installment summary (used when RSC retailer cards aren't present)
    let cash_match = re_bench_cash_hero().captures(&normalized).and_then(|c| {
        let store = normalize_store_name(c.get(1)?.as_str());
        let price = parse_brl_price(c.get(2)?.as_str()).filter(|p| is_sane_price(*p))?;
        Some((store, price))
    });

    let mut inst_match = re_bench_inst_hero().captures(&normalized).and_then(|c| {
        let store = normalize_store_name(c.get(1)?.as_str());
        let total = parse_brl_price(c.get(2)?.as_str()).filter(|p| is_sane_price(*p))?;
        let count = c.get(3)?.as_str().trim().parse::<u32>().ok()?;
        let per_inst = parse_brl_price(c.get(4)?.as_str())?;
        Some((store, total, count, per_inst))
    });

    if inst_match.is_none() {
        inst_match = re_bench_rsc_inst_hero().captures(&unescaped).and_then(|c| {
            let store = normalize_store_name(c.get(1)?.as_str());
            let total = parse_brl_price(c.get(2)?.as_str()).filter(|p| is_sane_price(*p))?;
            let count = c.get(3)?.as_str().trim().parse::<u32>().ok()?;
            let per_inst = parse_brl_price(c.get(4)?.as_str())?;
            Some((store, total, count, per_inst))
        });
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
                corroborated_by: vec!["Bench Promos".to_string()],
                store: c_store,
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: Some(c_price),
                price_effective_brl: Some(c_price),
                price_list_brl: Some(i_total),
                price_installment_brl: Some(i_total),
                installments_max: Some(i_count),
                installment_detail: Some(detail.clone()),
                coupon: None,
                cashback_pct: None,
                cashback_brl: None,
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
                    corroborated_by: vec!["Bench Promos".to_string()],
                    store: c_store,
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(c_price),
                    price_effective_brl: Some(c_price),
                    price_list_brl: None,
                    price_installment_brl: None,
                    installments_max: None,
                    installment_detail: None,
                    coupon: None,
                    cashback_pct: None,
                    cashback_brl: None,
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
                    corroborated_by: vec!["Bench Promos".to_string()],
                    store: i_store,
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: None,
                    price_effective_brl: None,
                    price_list_brl: Some(i_total),
                    price_installment_brl: Some(i_total),
                    installments_max: Some(i_count),
                    installment_detail: Some(detail.clone()),
                    coupon: None,
                    cashback_pct: None,
                    cashback_brl: None,
                    payment_summary: format!("Menor parcelado: {} ({})", format_brl(i_total), detail),
                    url: BENCH_URL.to_string(),
                    in_stock: true,
                    in_buy_zone: in_zone,
                });
            }
        }
    }

    (offers, unavailable_count)
}

/// Parses Bench Promos SSR/RSC HTML for NP960XJG-LG1BR.
pub fn parse_bench_promos_html(html: &str, ceiling: f64) -> Vec<LiveOffer> {
    parse_bench_promos_detailed(html, ceiling).0
}

// ---------------------------------------------------------------------------
// Parser 3: Samsung Shop Brasil VTEX Catalog API
// ---------------------------------------------------------------------------

fn is_general_credit_card_network(sys_name_lower: &str) -> bool {
    const GENERAL_NETWORKS: &[&str] = &[
        "visa",
        "mastercard",
        "elo",
        "american express",
        "amex",
        "hipercard",
        "diners",
    ];
    GENERAL_NETWORKS
        .iter()
        .any(|net| sys_name_lower.contains(net))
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

            let item_ean = item
                .get("ean")
                .and_then(|v| v.as_str())
                .map(|s| s.trim());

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

            // Strict SKU/EAN & blocked-keyword validation
            let sku_matches = ref_sku
                .as_deref()
                .map(|s| s.eq_ignore_ascii_case(TARGET_SKU))
                .unwrap_or(false);
            let ean_matches = item_ean == Some(TARGET_EAN);
            if contains_blocked_keyword(check_title).is_some()
                || contains_blocked_keyword(&item_name).is_some()
            {
                continue;
            }
            if !sku_matches
                && !ean_matches
                && !matches_target_model(check_title, ref_sku.as_deref())
            {
                continue;
            }
            if let Some(ref s) = ref_sku {
                if !s.eq_ignore_ascii_case(TARGET_SKU) && !ean_matches {
                    continue;
                }
            }

            let sellers = match item.get("sellers").and_then(|v| v.as_array()) {
                Some(arr) => arr,
                None => continue,
            };

            // Prioritize in-stock & default sellers rather than blindly stopping at sellers[0]
            let mut ordered_sellers: Vec<&Value> = sellers.iter().collect();
            ordered_sellers.sort_by_key(|s| {
                let qty = s
                    .get("commertialOffer")
                    .and_then(|co| co.get("AvailableQuantity"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let is_default = s
                    .get("sellerDefault")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                (if qty > 0 { 0 } else { 1 }, if is_default { 0 } else { 1 })
            });

            for seller in ordered_sellers {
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
                let mut general_cc: Option<(u32, f64, f64)> = None;
                let mut fallback_cc: Option<(u32, f64, f64, String)> = None;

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
                        let sys_raw = inst
                            .get("PaymentSystemName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("");
                        let sys_name = sys_raw.to_lowercase();
                        let group_name = inst
                            .get("PaymentSystemGroupName")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_lowercase();

                        if num == 1
                            && (sys_name.contains("pix") || group_name.contains("instant"))
                        {
                            if let Some(t) = total.filter(|p| is_sane_price(*p)) {
                                pix_price = Some(pix_price.map_or(t, |curr| curr.min(t)));
                            }
                        }

                        // Strict credit card group check (excludes boleto parcelado / non-card wallets)
                        if group_name.contains("credit") && num > 1 {
                            if let (Some(t), Some(v)) = (total.filter(|p| is_sane_price(*p)), val) {
                                if is_general_credit_card_network(&sys_name) {
                                    let better = match general_cc {
                                        None => true,
                                        Some((cn, ct, _)) => num > cn || (num == cn && t < ct),
                                    };
                                    if better {
                                        general_cc = Some((num, t, v));
                                    }
                                } else {
                                    let better = match &fallback_cc {
                                        None => true,
                                        Some((cn, ct, _, _)) => num > *cn || (num == *cn && t < *ct),
                                    };
                                    if better {
                                        fallback_cc = Some((num, t, v, sys_raw.trim().to_string()));
                                    }
                                }
                            }
                        }
                    }
                }

                let (best_no_int_count, best_no_int_total, installment_detail) =
                    if let Some((n, t, v)) = general_cc {
                        (
                            n,
                            Some(t),
                            Some(format!("{}x s/ juros de {}", n, format_brl(v))),
                        )
                    } else if let Some((n, t, v, card_name)) = fallback_cc {
                        let label = if card_name.is_empty() {
                            format!("{}x s/ juros de {}", n, format_brl(v))
                        } else {
                            format!("{}x s/ juros de {} ({})", n, format_brl(v), card_name)
                        };
                        (n, Some(t), Some(label))
                    } else {
                        (0, None, None)
                    };

                let valid_price = price.filter(|p| is_sane_price(*p));
                let cash_price = pix_price.or(spot_price).or(valid_price);

                if cash_price.is_none() && best_no_int_total.is_none() {
                    continue;
                }

                let effective_for_zone = match (cash_price, best_no_int_total) {
                    (Some(c), Some(t)) => c.min(t),
                    (Some(c), None) => c,
                    (None, Some(t)) => t,
                    (None, None) => MAX_SANE_BRL + 1.0,
                };
                let (in_zone, _, _) = if in_stock {
                    compute_buy_zone(effective_for_zone, ceiling)
                } else {
                    (false, 0.0, 0.0)
                };

                let teaser_name = co
                    .get("Teasers")
                    .or_else(|| co.get("PromotionTeasers"))
                    .and_then(|v| v.as_array())
                    .and_then(|arr| arr.first())
                    .and_then(|t| t.get("name").or_else(|| t.get("Name")))
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());

                let mut payment_summary = if !in_stock {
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
                if let Some(promo) = teaser_name {
                    payment_summary.push_str(&format!(" · {}", promo));
                }

                offers.push(LiveOffer {
                    source: "Samsung Shop Brasil (API VTEX)".to_string(),
                    corroborated_by: vec!["Samsung Shop Brasil (API VTEX)".to_string()],
                    store: "Samsung Shop Brasil".to_string(),
                    title: check_title.to_string(),
                    sku: ref_sku.clone().or_else(|| Some(TARGET_SKU.to_string())),
                    price_cash_brl: cash_price,
                    price_effective_brl: cash_price,
                    price_list_brl: list_price.or(valid_price),
                    price_installment_brl: best_no_int_total,
                    installments_max: if best_no_int_count > 1 {
                        Some(best_no_int_count)
                    } else {
                        None
                    },
                    installment_detail,
                    coupon: None,
                    cashback_pct: None,
                    cashback_brl: None,
                    payment_summary,
                    url: prod_link.clone(),
                    in_stock,
                    in_buy_zone: in_zone,
                });
                break; // Best prioritized seller is enough
            }
        }
    }

    Ok(offers)
}

// ---------------------------------------------------------------------------
// Parser 4: Inter Shop (__NEXT_DATA__ JSON with live cashback & net price)
// ---------------------------------------------------------------------------

/// Parses Inter Shop SSR HTML (`__NEXT_DATA__`) for live price + cashback percentage.
pub fn parse_inter_shop_html(html: &str, ceiling: f64) -> Result<Vec<LiveOffer>, String> {
    let cap = re_next_data()
        .captures(html)
        .and_then(|c| c.get(1))
        .ok_or_else(|| "Bloco __NEXT_DATA__ não encontrado no Inter Shop.".to_string())?;

    let root: Value = serde_json::from_str(cap.as_str())
        .map_err(|e| format!("JSON __NEXT_DATA__ inválido no Inter Shop: {}", e))?;

    let details = root
        .pointer("/props/pageProps/productDetailsRes")
        .ok_or_else(|| "productDetailsRes ausente na resposta do Inter Shop.".to_string())?;

    let prod_name = details
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();

    let skus = details
        .get("skus")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Lista de SKUs ausente no Inter Shop.".to_string())?;

    let mut offers = Vec::new();

    for sku in skus {
        let title = sku
            .get("fullName")
            .or_else(|| sku.get("name"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(prod_name);

        // Reject any SKU carrying a blocked variant keyword (14", 16GB, 512GB, Buds, etc.)
        // even when the parent product name matches the 16" 32GB/1TB model.
        if contains_blocked_keyword(title).is_some()
            || contains_blocked_keyword(prod_name).is_some()
        {
            continue;
        }
        if !matches_target_model(title, None) && !matches_target_model(prod_name, None) {
            continue;
        }

        let price_direct = sku
            .get("priceValue")
            .and_then(|v| v.as_f64())
            .map(round2)
            .or_else(|| {
                sku.get("price")
                    .and_then(|v| v.as_str())
                    .and_then(parse_brl_price)
            })
            .filter(|p| is_sane_price(*p));

        let Some(direct) = price_direct else {
            continue;
        };

        let raw_cb_pct = sku
            .get("fullCashbackPercentageValue")
            .and_then(|v| v.as_f64())
            .map(round2)
            .filter(|p| *p > 0.0 && *p <= 50.0);

        let raw_cb_brl = sku
            .get("fullCashbackValue")
            .and_then(|v| v.as_f64())
            .map(round2)
            .filter(|v| *v > 0.0 && *v < direct);

        let raw_liquid = sku
            .get("fullLiquidPriceValue")
            .and_then(|v| v.as_f64())
            .map(round2)
            .or_else(|| {
                sku.get("fullLiquidPrice")
                    .and_then(|v| v.as_str())
                    .and_then(parse_brl_price)
            })
            .filter(|p| is_sane_price(*p) && *p <= direct + 0.01);

        let cashback_brl = raw_cb_brl.or_else(|| {
            raw_cb_pct
                .map(|pct| round2(direct * (pct / 100.0)))
                .filter(|v| *v > 0.0)
        });

        let effective = raw_liquid
            .or_else(|| cashback_brl.map(|cb| round2(direct - cb)))
            .filter(|p| is_sane_price(*p) && *p <= direct + 0.01)
            .unwrap_or(direct);

        let cashback_pct = raw_cb_pct.or_else(|| {
            let diff = round2(direct - effective);
            if diff > 0.50 {
                Some(round2((diff / direct) * 100.0))
            } else {
                None
            }
        });

        let in_stock = sku
            .get("available")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);

        let (in_zone, _, _) = if in_stock {
            compute_buy_zone(effective, ceiling)
        } else {
            (false, 0.0, 0.0)
        };

        let payment_summary = match (cashback_pct, cashback_brl) {
            (Some(pct), Some(cb)) if cb >= 1.0 => format!(
                "{} com {}% cashback (-{}) → {} efetivo",
                format_brl(direct),
                format_pct_br(pct),
                format_brl(cb),
                format_brl(effective)
            ),
            _ => format!("{} via Inter Shop", format_brl(direct)),
        };

        offers.push(LiveOffer {
            source: "Inter Shop".to_string(),
            corroborated_by: vec!["Inter Shop".to_string()],
            store: "Inter Shop".to_string(),
            title: title.to_string(),
            sku: Some(TARGET_SKU.to_string()),
            price_cash_brl: Some(direct),
            price_effective_brl: Some(effective),
            price_list_brl: Some(direct),
            price_installment_brl: None,
            installments_max: None,
            installment_detail: None,
            coupon: None,
            cashback_pct,
            cashback_brl,
            payment_summary,
            url: INTER_SHOP_URL.to_string(),
            in_stock,
            in_buy_zone: in_zone,
        });
        break;
    }

    Ok(offers)
}

// ---------------------------------------------------------------------------
// Parser 5: Boletando (Schema.org Product JSON-LD, SKU/EAN verified)
// ---------------------------------------------------------------------------

/// Parses Boletando exact-SKU page Schema.org Product JSON-LD.
/// Strictly ignores historical summary prices ("Menor R$ 8.893").
pub fn parse_boletando_html(html: &str, ceiling: f64) -> (Vec<LiveOffer>, Option<String>) {
    let normalized = strip_html_comments_and_spaces(html);

    let last_updated = re_boletando_verified()
        .captures(&normalized)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string());

    let mut offers = Vec::new();

    for cap in re_json_ld().captures_iter(&normalized) {
        let raw_json = cap.get(1).map(|m| m.as_str().trim()).unwrap_or("");
        if raw_json.is_empty() || !raw_json.contains("Product") {
            continue;
        }
        let Ok(val) = serde_json::from_str::<Value>(raw_json) else {
            continue;
        };

        let candidates: Vec<&Value> = if let Some(graph) = val.get("@graph").and_then(|v| v.as_array())
        {
            graph.iter().collect()
        } else {
            vec![&val]
        };

        for node in candidates {
            let is_product = node
                .get("@type")
                .and_then(|v| v.as_str())
                .map(|t| t.eq_ignore_ascii_case("Product"))
                .unwrap_or(false);
            if !is_product {
                continue;
            }

            let title = node
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();

            let mut prop_sku: Option<String> = None;
            let mut prop_ean: Option<String> = None;
            if let Some(props) = node.get("additionalProperty").and_then(|v| v.as_array()) {
                for p in props {
                    let pname = p
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_lowercase();
                    let pval = p
                        .get("value")
                        .and_then(|v| v.as_str())
                        .map(|s| s.trim().to_string());
                    if pname == "modelo" || pname == "sku" {
                        prop_sku = pval;
                    } else if pname == "ean" || pname == "gtin" || pname == "gtin13" {
                        prop_ean = pval;
                    }
                }
            }

            let sku_ok = prop_sku
                .as_deref()
                .map(|s| s.eq_ignore_ascii_case(TARGET_SKU))
                .unwrap_or(false);
            let ean_ok = prop_ean.as_deref() == Some(TARGET_EAN);
            if !sku_ok && !ean_ok && !matches_target_model(title, prop_sku.as_deref()) {
                continue;
            }
            if contains_blocked_keyword(title).is_some() {
                continue;
            }

            let raw_offers: Vec<&Value> = match node.get("offers") {
                Some(Value::Array(arr)) => arr.iter().collect(),
                Some(obj @ Value::Object(_)) => vec![obj],
                _ => continue,
            };

            for offer_node in raw_offers {
                let price = offer_node
                    .get("price")
                    .and_then(|v| {
                        v.as_f64()
                            .map(round2)
                            .or_else(|| v.as_str().and_then(parse_brl_price))
                    })
                    .filter(|p| is_sane_price(*p));
                let Some(cash) = price else {
                    continue;
                };

                let availability = offer_node
                    .get("availability")
                    .and_then(|v| v.as_str())
                    .unwrap_or("InStock")
                    .to_lowercase();
                let in_stock = !availability.contains("outofstock")
                    && !availability.contains("discontinued")
                    && !availability.contains("soldout");

                let seller_raw = offer_node
                    .pointer("/seller/name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Loja parceira");
                let store = normalize_store_name(seller_raw);

                let url = offer_node
                    .get("url")
                    .and_then(|v| v.as_str())
                    .map(|u| unwrap_affiliate_url(u, BOLETANDO_URL))
                    .unwrap_or_else(|| BOLETANDO_URL.to_string());

                let (in_zone, _, _) = if in_stock {
                    compute_buy_zone(cash, ceiling)
                } else {
                    (false, 0.0, 0.0)
                };

                let payment_summary = match &last_updated {
                    Some(dt) => format!("{} à vista (verificado em {})", format_brl(cash), dt),
                    None => format!("{} à vista (Boletando)", format_brl(cash)),
                };

                offers.push(LiveOffer {
                    source: "Boletando".to_string(),
                    corroborated_by: vec!["Boletando".to_string()],
                    store,
                    title: if title.is_empty() {
                        PRODUCT_NAME.to_string()
                    } else {
                        title.to_string()
                    },
                    sku: prop_sku.clone().or_else(|| Some(TARGET_SKU.to_string())),
                    price_cash_brl: Some(cash),
                    price_effective_brl: Some(cash),
                    price_list_brl: None,
                    price_installment_brl: None,
                    installments_max: None,
                    installment_detail: None,
                    coupon: None,
                    cashback_pct: None,
                    cashback_brl: None,
                    payment_summary,
                    url,
                    in_stock,
                    in_buy_zone: in_zone,
                });
            }
        }
    }

    (offers, last_updated)
}

// ---------------------------------------------------------------------------
// Cross-Source Consolidation & Live Report Aggregation
// ---------------------------------------------------------------------------

fn build_consolidated_summary(offer: &LiveOffer) -> String {
    if !offer.in_stock {
        return format!("Produto fora de estoque em {}", offer.store);
    }

    let mut parts = Vec::new();

    match (
        offer.price_cash_brl,
        offer.price_effective_brl,
        offer.cashback_pct,
        offer.cashback_brl,
        offer.coupon.as_deref(),
    ) {
        (Some(cash), Some(eff), Some(cb_pct), Some(cb_brl), _) if (cash - eff).abs() >= 1.0 => {
            parts.push(format!(
                "{} com {}% cashback (-{}) → {} efetivo",
                format_brl(cash),
                format_pct_br(cb_pct),
                format_brl(cb_brl),
                format_brl(eff)
            ));
        }
        (Some(cash), _, _, _, Some(cp)) => {
            if let Some(list) = offer.price_list_brl {
                if (list - cash).abs() >= 1.0 && offer.price_installment_brl != Some(list) {
                    parts.push(format!(
                        "{} à vista c/ cupom {} (normal {})",
                        format_brl(cash),
                        cp,
                        format_brl(list)
                    ));
                } else {
                    parts.push(format!("{} à vista c/ cupom {}", format_brl(cash), cp));
                }
            } else {
                parts.push(format!("{} à vista c/ cupom {}", format_brl(cash), cp));
            }
        }
        (Some(cash), _, _, _, None) => {
            parts.push(format!("{} à vista", format_brl(cash)));
        }
        _ => {}
    }

    if let (Some(inst_total), Some(det)) =
        (offer.price_installment_brl, offer.installment_detail.as_deref())
    {
        if let Some(cash) = offer.price_cash_brl {
            if (inst_total - cash).abs() >= 10.0 {
                parts.push(format!("ou {} ({})", format_brl(inst_total), det));
            } else {
                parts.push(format!("ou {}", det));
            }
        } else {
            parts.push(format!("{} ({})", format_brl(inst_total), det));
        }
    }

    if parts.is_empty() {
        offer.payment_summary.clone()
    } else {
        parts.join(" · ")
    }
}

fn consolidate_offers_by_store(all_offers: &[LiveOffer], ceiling: f64) -> Vec<LiveOffer> {
    let mut grouped: BTreeMap<String, Vec<&LiveOffer>> = BTreeMap::new();
    for offer in all_offers {
        let canonical = normalize_store_name(&offer.store);
        grouped.entry(canonical).or_default().push(offer);
    }

    let mut consolidated = Vec::with_capacity(grouped.len());

    for (store, group) in grouped {
        let any_in_stock = group.iter().any(|o| o.in_stock);
        let active: Vec<&LiveOffer> = if any_in_stock {
            group.into_iter().filter(|o| o.in_stock).collect()
        } else {
            group
        };

        let mut corroborated: Vec<String> = Vec::new();
        for o in &active {
            for src in &o.corroborated_by {
                if !corroborated.contains(src) {
                    corroborated.push(src.clone());
                }
            }
            if !corroborated.contains(&o.source) {
                corroborated.push(o.source.clone());
            }
        }

        // Best effective/cash offer in this store group
        let best_cash_offer = active
            .iter()
            .filter(|o| offer_best_effective(o).is_some())
            .min_by(|a, b| {
                let pa = offer_best_effective(a).unwrap_or(f64::MAX);
                let pb = offer_best_effective(b).unwrap_or(f64::MAX);
                pa.partial_cmp(&pb)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| {
                        let da = is_direct_retailer_url(&a.url);
                        let db = is_direct_retailer_url(&b.url);
                        db.cmp(&da)
                    })
                    .then_with(|| {
                        // Prefer offer that also carries coupon or cashback detail on exact tie
                        let sa = a.coupon.is_some() || a.cashback_pct.is_some();
                        let sb = b.coupon.is_some() || b.cashback_pct.is_some();
                        sb.cmp(&sa)
                    })
            })
            .copied();

        // Best no-interest installment offer in this store group
        let best_inst_offer = active
            .iter()
            .filter(|o| o.price_installment_brl.filter(|p| is_sane_price(*p)).is_some())
            .min_by(|a, b| {
                let pa = a.price_installment_brl.unwrap_or(f64::MAX);
                let pb = b.price_installment_brl.unwrap_or(f64::MAX);
                pa.partial_cmp(&pb)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| {
                        b.installments_max
                            .unwrap_or(0)
                            .cmp(&a.installments_max.unwrap_or(0))
                    })
            })
            .copied();

        let primary = match best_cash_offer.or(best_inst_offer).or_else(|| active.first().copied())
        {
            Some(o) => o,
            None => continue,
        };

        let price_cash_brl = best_cash_offer.and_then(|o| o.price_cash_brl);
        let price_effective_brl = best_cash_offer.and_then(offer_best_effective);
        let coupon = best_cash_offer.and_then(|o| o.coupon.clone());
        let cashback_pct = best_cash_offer.and_then(|o| o.cashback_pct);
        let cashback_brl = best_cash_offer.and_then(|o| o.cashback_brl);

        let price_installment_brl = best_inst_offer.and_then(|o| o.price_installment_brl);
        let installments_max = best_inst_offer.and_then(|o| o.installments_max);
        let installment_detail = best_inst_offer.and_then(|o| o.installment_detail.clone());

        let price_list_brl = active
            .iter()
            .filter_map(|o| o.price_list_brl.filter(|p| is_sane_price(*p)))
            .reduce(f64::max)
            .or(price_installment_brl);

        // Prefer direct URL from winning cash offer, or fallback to direct URL from any offer in group
        let url = if is_direct_retailer_url(&primary.url) {
            primary.url.clone()
        } else {
            active
                .iter()
                .find(|o| is_direct_retailer_url(&o.url))
                .map(|o| o.url.clone())
                .unwrap_or_else(|| primary.url.clone())
        };

        let best_cmp = match (price_effective_brl, price_installment_brl) {
            (Some(e), Some(i)) => Some(e.min(i)),
            (Some(e), None) => Some(e),
            (None, Some(i)) => Some(i),
            (None, None) => None,
        };
        let in_buy_zone = if any_in_stock {
            best_cmp
                .map(|p| compute_buy_zone(p, ceiling).0)
                .unwrap_or(false)
        } else {
            false
        };

        let mut merged = LiveOffer {
            source: primary.source.clone(),
            corroborated_by: corroborated,
            store,
            title: primary.title.clone(),
            sku: primary.sku.clone().or_else(|| Some(TARGET_SKU.to_string())),
            price_cash_brl,
            price_effective_brl,
            price_list_brl,
            price_installment_brl,
            installments_max,
            installment_detail,
            coupon,
            cashback_pct,
            cashback_brl,
            payment_summary: primary.payment_summary.clone(),
            url,
            in_stock: any_in_stock,
            in_buy_zone,
        };
        merged.payment_summary = build_consolidated_summary(&merged);
        consolidated.push(merged);
    }

    consolidated.sort_by(|a, b| {
        b.in_stock
            .cmp(&a.in_stock)
            .then_with(|| {
                offer_best_comparable(a)
                    .unwrap_or(f64::MAX)
                    .partial_cmp(&offer_best_comparable(b).unwrap_or(f64::MAX))
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .then_with(|| a.store.cmp(&b.store))
    });

    consolidated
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
        b.in_stock
            .cmp(&a.in_stock)
            .then_with(|| {
                offer_best_comparable(a)
                    .unwrap_or(f64::MAX)
                    .partial_cmp(&offer_best_comparable(b).unwrap_or(f64::MAX))
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .then_with(|| a.store.cmp(&b.store))
    });

    let consolidated_offers = consolidate_offers_by_store(&all_offers, ceiling);
    let stores_count = consolidated_offers.iter().filter(|o| o.in_stock).count();

    let mut best_cash: Option<(f64, String)> = None;
    let mut best_eff: Option<(f64, String, Option<String>, Option<f64>)> = None;
    let mut best_inst: Option<(f64, String, Option<String>)> = None;

    for offer in &consolidated_offers {
        if !offer.in_stock {
            continue;
        }
        if let Some(c) = offer.price_cash_brl.filter(|p| is_sane_price(*p)) {
            if best_cash.as_ref().is_none_or(|(curr, _)| c < *curr) {
                best_cash = Some((c, offer.store.clone()));
            }
        }
        if let Some(e) = offer_best_effective(offer) {
            if best_eff.as_ref().is_none_or(|(curr, _, _, _)| e < *curr) {
                best_eff = Some((
                    e,
                    offer.store.clone(),
                    offer.coupon.clone(),
                    offer.cashback_pct,
                ));
            }
        }
        if let Some(i) = offer.price_installment_brl.filter(|p| is_sane_price(*p)) {
            if best_inst.as_ref().is_none_or(|(curr, _, _)| i < *curr) {
                best_inst = Some((i, offer.store.clone(), offer.installment_detail.clone()));
            }
        }
    }

    let best_overall = match (&best_eff, &best_inst) {
        (Some((e, _, _, _)), Some((i, _, _))) => Some(e.min(*i)),
        (Some((e, _, _, _)), None) => Some(*e),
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

    let eff_in_zone = best_eff
        .as_ref()
        .is_some_and(|(e, _, _, _)| compute_buy_zone(*e, ceiling).0);
    let inst_in_zone = best_inst
        .as_ref()
        .is_some_and(|(i, _, _)| compute_buy_zone(*i, ceiling).0);
    let buy_zone_trigger = match (eff_in_zone, inst_in_zone) {
        (true, true) => Some("both".to_string()),
        (true, false) => Some("effective".to_string()),
        (false, true) => Some("installment".to_string()),
        (false, false) => None,
    };

    LiveCheckReport {
        checked_at_iso,
        target_ceiling_brl: round2(ceiling),
        historical_low_effective_brl: round2(hist_low),
        sources_ok,
        sources_total,
        stores_count,
        best_cash_brl: best_cash.as_ref().map(|(p, _)| *p),
        best_effective_brl: best_eff.as_ref().map(|(p, _, _, _)| *p),
        best_cash_store: best_cash.map(|(_, s)| s),
        best_effective_store: best_eff.as_ref().map(|(_, s, _, _)| s.clone()),
        best_effective_coupon: best_eff.as_ref().and_then(|(_, _, c, _)| c.clone()),
        best_effective_cashback_pct: best_eff.and_then(|(_, _, _, cb)| cb),
        best_installment_brl: best_inst.as_ref().map(|(p, _, _)| *p),
        best_installment_store: best_inst.as_ref().map(|(_, s, _)| s.clone()),
        best_installment_detail: best_inst.and_then(|(_, _, d)| d),
        in_buy_zone,
        buy_zone_trigger,
        gap_to_ceiling_brl,
        gap_to_ceiling_pct,
        sources,
        consolidated_offers,
        all_offers,
    }
}

// ---------------------------------------------------------------------------
// Live HTTP Fetchers (5 parallel sources)
// ---------------------------------------------------------------------------

fn classify_http_error(status: u16) -> (&'static str, String) {
    match status {
        403 | 429 => (
            "Bloqueado",
            format!(
                "Acesso temporariamente bloqueado pela fonte (HTTP {})",
                status
            ),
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
        || lower.contains("suspicious-traffic-frontend")
        || lower.contains("access denied"))
        && body.len() < 60_000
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
                            message: "Nenhuma oferta válida dentro da faixa de auditoria encontrada."
                                .to_string(),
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
                                "{} loja(s) auditada(s) para {}",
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
                    let (offers, unavail) = parse_bench_promos_detailed(&html, ceiling);
                    if offers.is_empty() {
                        LiveSourceResult {
                            source_id: "bench".to_string(),
                            source_name: "Bench Promos".to_string(),
                            source_url: BENCH_URL.to_string(),
                            status: "Indisponível".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: "Sem preços válidos identificados na página no momento."
                                .to_string(),
                            offers,
                        }
                    } else {
                        let count = offers.len();
                        let msg = if unavail > 0 {
                            format!(
                                "{} oferta(s) ativa(s) · {} indisponível(is)",
                                count, unavail
                            )
                        } else {
                            format!("{} oferta(s) à vista / parcelada(s) coletada(s)", count)
                        };
                        LiveSourceResult {
                            source_id: "bench".to_string(),
                            source_name: "Bench Promos".to_string(),
                            source_url: BENCH_URL.to_string(),
                            status: "OK".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: msg,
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

pub async fn fetch_live_inter(client: &reqwest::Client, ceiling: f64) -> LiveSourceResult {
    let started = Instant::now();
    let resp = tokio::time::timeout(
        Duration::from_secs(12),
        client
            .get(INTER_SHOP_URL)
            .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
            .send(),
    )
    .await;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match resp {
        Err(_) => LiveSourceResult {
            source_id: "inter".to_string(),
            source_name: "Inter Shop".to_string(),
            source_url: INTER_SHOP_URL.to_string(),
            status: "Indisponível".to_string(),
            http_status: None,
            elapsed_ms,
            last_updated_text: None,
            message: "Tempo limite excedido (12s) ao consultar Inter Shop.".to_string(),
            offers: Vec::new(),
        },
        Ok(Err(e)) => LiveSourceResult {
            source_id: "inter".to_string(),
            source_name: "Inter Shop".to_string(),
            source_url: INTER_SHOP_URL.to_string(),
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
                    source_id: "inter".to_string(),
                    source_name: "Inter Shop".to_string(),
                    source_url: INTER_SHOP_URL.to_string(),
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
                    source_id: "inter".to_string(),
                    source_name: "Inter Shop".to_string(),
                    source_url: INTER_SHOP_URL.to_string(),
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
                            source_id: "inter".to_string(),
                            source_name: "Inter Shop".to_string(),
                            source_url: INTER_SHOP_URL.to_string(),
                            status: "Bloqueado".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: "Proteção antibot detectada na página.".to_string(),
                            offers: Vec::new(),
                        };
                    }
                    match parse_inter_shop_html(&html, ceiling) {
                        Ok(offers) if !offers.is_empty() => {
                            let in_stock = offers.iter().any(|o| o.in_stock);
                            let cb_note = offers[0]
                                .cashback_pct
                                .map(|p| format!(" ({}% cashback)", format_pct_br(p)))
                                .unwrap_or_default();
                            LiveSourceResult {
                                source_id: "inter".to_string(),
                                source_name: "Inter Shop".to_string(),
                                source_url: INTER_SHOP_URL.to_string(),
                                status: if in_stock {
                                    "OK".to_string()
                                } else {
                                    "Indisponível".to_string()
                                },
                                http_status: Some(code),
                                elapsed_ms,
                                last_updated_text: Some("Tempo real (Inter Shop)".to_string()),
                                message: if in_stock {
                                    format!("Preço + cashback ao vivo{}", cb_note)
                                } else {
                                    "Produto sem estoque no Inter Shop no momento.".to_string()
                                },
                                offers,
                            }
                        }
                        Ok(_) => LiveSourceResult {
                            source_id: "inter".to_string(),
                            source_name: "Inter Shop".to_string(),
                            source_url: INTER_SHOP_URL.to_string(),
                            status: "Indisponível".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: "SKU sem preço válido disponível no Inter Shop.".to_string(),
                            offers: Vec::new(),
                        },
                        Err(err) => LiveSourceResult {
                            source_id: "inter".to_string(),
                            source_name: "Inter Shop".to_string(),
                            source_url: INTER_SHOP_URL.to_string(),
                            status: "Erro".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: err,
                            offers: Vec::new(),
                        },
                    }
                }
            }
        }
    }
}

pub async fn fetch_live_boletando(client: &reqwest::Client, ceiling: f64) -> LiveSourceResult {
    let started = Instant::now();
    let resp = tokio::time::timeout(
        Duration::from_secs(12),
        client
            .get(BOLETANDO_URL)
            .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
            .send(),
    )
    .await;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match resp {
        Err(_) => LiveSourceResult {
            source_id: "boletando".to_string(),
            source_name: "Boletando".to_string(),
            source_url: BOLETANDO_URL.to_string(),
            status: "Indisponível".to_string(),
            http_status: None,
            elapsed_ms,
            last_updated_text: None,
            message: "Tempo limite excedido (12s) ao consultar Boletando.".to_string(),
            offers: Vec::new(),
        },
        Ok(Err(e)) => LiveSourceResult {
            source_id: "boletando".to_string(),
            source_name: "Boletando".to_string(),
            source_url: BOLETANDO_URL.to_string(),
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
                    source_id: "boletando".to_string(),
                    source_name: "Boletando".to_string(),
                    source_url: BOLETANDO_URL.to_string(),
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
                    source_id: "boletando".to_string(),
                    source_name: "Boletando".to_string(),
                    source_url: BOLETANDO_URL.to_string(),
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
                            source_id: "boletando".to_string(),
                            source_name: "Boletando".to_string(),
                            source_url: BOLETANDO_URL.to_string(),
                            status: "Bloqueado".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: None,
                            message: "Proteção antibot detectada na página.".to_string(),
                            offers: Vec::new(),
                        };
                    }
                    let (offers, updated) = parse_boletando_html(&html, ceiling);
                    if offers.is_empty() {
                        LiveSourceResult {
                            source_id: "boletando".to_string(),
                            source_name: "Boletando".to_string(),
                            source_url: BOLETANDO_URL.to_string(),
                            status: "Indisponível".to_string(),
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: updated,
                            message: "Nenhuma oferta ativa validada para o SKU.".to_string(),
                            offers,
                        }
                    } else {
                        let in_stock = offers.iter().any(|o| o.in_stock);
                        LiveSourceResult {
                            source_id: "boletando".to_string(),
                            source_name: "Boletando".to_string(),
                            source_url: BOLETANDO_URL.to_string(),
                            status: if in_stock {
                                "OK".to_string()
                            } else {
                                "Indisponível".to_string()
                            },
                            http_status: Some(code),
                            elapsed_ms,
                            last_updated_text: updated,
                            message: if in_stock {
                                format!(
                                    "{} oferta(s) verificada(s) (EAN {})",
                                    offers.len(),
                                    TARGET_EAN
                                )
                            } else {
                                format!("SKU sem estoque no Boletando (EAN {})", TARGET_EAN)
                            },
                            offers,
                        }
                    }
                }
            }
        }
    }
}

pub async fn run_live_check(
    client: &reqwest::Client,
    ceiling: f64,
    hist_low: f64,
) -> LiveCheckReport {
    let (qnc, bench, samsung, inter, boletando) = tokio::join!(
        fetch_live_qnc(client, ceiling),
        fetch_live_bench(client, ceiling),
        fetch_live_samsung(client, ceiling),
        fetch_live_inter(client, ceiling),
        fetch_live_boletando(client, ceiling),
    );
    aggregate_live_report(
        vec![qnc, bench, samsung, inter, boletando],
        ceiling,
        hist_low,
        now_brt_iso(),
    )
}

// ---------------------------------------------------------------------------
// Semver, Thresholds, Notifications & Tray Helpers
// ---------------------------------------------------------------------------

fn compare_prerelease(cur_pre: &str, lat_pre: &str) -> std::cmp::Ordering {
    let cur_parts: Vec<&str> = cur_pre.split('.').collect();
    let lat_parts: Vec<&str> = lat_pre.split('.').collect();
    for i in 0..cur_parts.len().max(lat_parts.len()) {
        match (cur_parts.get(i), lat_parts.get(i)) {
            (Some(c), Some(l)) => {
                let ord = match (c.parse::<u64>(), l.parse::<u64>()) {
                    (Ok(cn), Ok(ln)) => ln.cmp(&cn),
                    // Per SemVer 2.0.0 §11.4.3, numeric identifiers always have lower precedence
                    // than non-numeric identifiers.
                    (Ok(_), Err(_)) => std::cmp::Ordering::Greater,
                    (Err(_), Ok(_)) => std::cmp::Ordering::Less,
                    (Err(_), Err(_)) => l.cmp(c),
                };
                if ord != std::cmp::Ordering::Equal {
                    return ord;
                }
            }
            (None, Some(_)) => return std::cmp::Ordering::Greater,
            (Some(_), None) => return std::cmp::Ordering::Less,
            (None, None) => break,
        }
    }
    std::cmp::Ordering::Equal
}

/// Returns true iff `latest` is strictly newer than `current` using semver rules
/// including prerelease ordering (`2.0.0 > 2.0.0-beta.1`).
pub fn compare_semver(current: &str, latest: &str) -> bool {
    let parse_ver = |s: &str| -> ((u64, u64, u64), Option<String>) {
        let trimmed = s.trim().trim_start_matches(['v', 'V']);
        let no_build = trimmed.split('+').next().unwrap_or(trimmed);
        let mut split = no_build.splitn(2, '-');
        let main_part = split.next().unwrap_or(no_build);
        let pre = split
            .next()
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty());
        let mut nums = main_part.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
        let core = (
            nums.next().unwrap_or(0),
            nums.next().unwrap_or(0),
            nums.next().unwrap_or(0),
        );
        (core, pre)
    };

    let (cur_core, cur_pre) = parse_ver(current);
    let (lat_core, lat_pre) = parse_ver(latest);

    if lat_core != cur_core {
        return lat_core > cur_core;
    }

    match (cur_pre.as_deref(), lat_pre.as_deref()) {
        (Some(_), None) => true,  // stable beats prerelease of same core
        (None, Some(_)) => false, // prerelease does not beat stable of same core
        (None, None) => false,
        (Some(cp), Some(lp)) => compare_prerelease(cp, lp) == std::cmp::Ordering::Greater,
    }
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
        if let Some(l) = ls
            .get("historical_low_effective_brl")
            .and_then(|v| v.as_f64())
        {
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

/// Builds deduplication key + notification copy if `latest_status.json` indicates Buy Zone,
/// accurately handling both effective/cash and installment-triggered alerts.
pub fn build_buy_zone_notification(latest_status: &Value) -> Option<(String, String, String)> {
    let ceiling = latest_status
        .get("target_ceiling_brl")
        .and_then(|v| v.as_f64())
        .filter(|v| *v > 0.0)
        .unwrap_or(DEFAULT_TARGET_CEILING_BRL);

    let best_eff = latest_status
        .get("best_effective_brl")
        .and_then(|v| v.as_f64())
        .filter(|p| is_sane_price(*p));
    let best_inst = latest_status
        .get("best_installment_brl")
        .and_then(|v| v.as_f64())
        .filter(|p| is_sane_price(*p));

    let eff_in = best_eff.is_some_and(|p| compute_buy_zone(p, ceiling).0);
    let inst_in = best_inst.is_some_and(|p| compute_buy_zone(p, ceiling).0);
    let flag_in = latest_status
        .get("in_buy_zone")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    if !flag_in && !eff_in && !inst_in {
        return None;
    }

    let inst_triggered = match (best_eff, best_inst) {
        (Some(e), Some(i)) => inst_in && (!eff_in || i < e),
        (None, Some(_)) => inst_in || flag_in,
        _ => false,
    };

    let (trigger_price, store, mode_note) = if inst_triggered {
        let p = best_inst?;
        let st = latest_status
            .get("best_installment_store")
            .or_else(|| latest_status.get("best_store"))
            .and_then(|v| v.as_str())
            .unwrap_or("Loja verificada");
        let detail = latest_status
            .get("best_installment_detail")
            .and_then(|v| v.as_str())
            .map(|d| format!(" ({})", d))
            .unwrap_or_else(|| " (parcelado s/ juros)".to_string());
        (p, st, detail)
    } else {
        let p = best_eff.or(best_inst)?;
        let st = latest_status
            .get("best_store")
            .and_then(|v| v.as_str())
            .unwrap_or("Loja verificada");
        (p, st, String::new())
    };

    let ts = latest_status
        .get("latest_timestamp")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown");

    let key = format!("{}|{:.2}", ts, trigger_price);
    let title = format!("Zona de Compra ativa — {}", format_brl(trigger_price));
    let body = format!(
        "Book6 Pro 16\" (NP960XJG-LG1BR) por {}{} em {} (teto +10%: {}).",
        format_brl(trigger_price),
        mode_note,
        store,
        format_brl(ceiling)
    );
    Some((key, title, body))
}

/// Builds deduplication key + notification copy when a Live Check hits the Buy Zone.
pub fn build_live_buy_zone_notification(
    report: &LiveCheckReport,
) -> Option<(String, String, String)> {
    if !report.in_buy_zone {
        return None;
    }

    let inst_triggered = report.buy_zone_trigger.as_deref() == Some("installment")
        || (report.buy_zone_trigger.as_deref() == Some("both")
            && report.best_installment_brl.unwrap_or(f64::MAX)
                < report.best_effective_brl.unwrap_or(f64::MAX));

    let (price, store, detail) = if inst_triggered {
        let p = report.best_installment_brl?;
        let st = report
            .best_installment_store
            .as_deref()
            .unwrap_or("Loja verificada");
        let det = report
            .best_installment_detail
            .as_deref()
            .map(|d| format!(" ({})", d))
            .unwrap_or_default();
        (p, st, det)
    } else {
        let p = report.best_effective_brl.or(report.best_cash_brl)?;
        let st = report
            .best_effective_store
            .as_deref()
            .or(report.best_cash_store.as_deref())
            .unwrap_or("Loja verificada");
        let det = match (
            report.best_effective_coupon.as_deref(),
            report.best_effective_cashback_pct,
        ) {
            (Some(c), _) => format!(" (cupom {})", c),
            (None, Some(cb)) if cb > 0.0 => format!(" ({}% cashback)", format_pct_br(cb)),
            _ => String::new(),
        };
        (p, st, det)
    };

    let day_key = report
        .checked_at_iso
        .get(..10)
        .unwrap_or("live");
    let key = format!("live|{}|{:.2}|{}", day_key, price, store);
    let title = format!("Ao Vivo na Zona de Compra — {}", format_brl(price));
    let body = format!(
        "Book6 Pro 16\" por {}{} em {} (teto +10%: {}).",
        format_brl(price),
        detail,
        store,
        format_brl(report.target_ceiling_brl)
    );
    Some((key, title, body))
}

/// Picks the lowest available price among effective cash vs. no-interest installment
/// together with its matching store name, preventing store/price mismatches in tooltips.
pub fn select_best_price_and_store<'a>(
    eff_price: Option<f64>,
    eff_store: Option<&'a str>,
    inst_price: Option<f64>,
    inst_store: Option<&'a str>,
) -> (Option<f64>, Option<&'a str>) {
    let eff = eff_price.filter(|p| is_sane_price(*p));
    let inst = inst_price.filter(|p| is_sane_price(*p));
    match (eff, inst) {
        (Some(e), Some(i)) if i < e => (Some(i), inst_store.or(eff_store)),
        (Some(e), _) => (Some(e), eff_store.or(inst_store)),
        (None, Some(i)) => (Some(i), inst_store.or(eff_store)),
        (None, None) => (None, None),
    }
}

/// Formats dynamic Windows system tray tooltip reflecting latest price & Buy Zone distance.
pub fn format_tray_tooltip(
    best_price: Option<f64>,
    store: Option<&str>,
    ceiling: f64,
    in_buy_zone: bool,
    is_live: bool,
) -> String {
    let Some(price) = best_price.filter(|p| is_sane_price(*p)) else {
        return "Book6 Pro 16\" Monitor — Aguardando dados".to_string();
    };
    let (_, _, gap_pct) = compute_buy_zone(price, ceiling);
    let origin = if is_live { "Ao vivo" } else { "Nuvem" };
    let store_part = store
        .filter(|s| !s.trim().is_empty())
        .map(|s| format!(" · {}", s))
        .unwrap_or_default();

    if in_buy_zone {
        format!(
            "ZONA DE COMPRA ({}) — {}{} (teto {})",
            origin,
            format_brl(price),
            store_part,
            format_brl(ceiling)
        )
    } else {
        format!(
            "Book6 Pro 16\" ({}) — {} (+{:.1}% acima do teto){}",
            origin,
            format_brl(price),
            gap_pct.abs(),
            store_part
        )
    }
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

        // Blocked models & bundles must be rejected
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 14\" NP940XJG 32GB 1TB",
            Some("NP940XJG-LG1BR")
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 14 AMOLED 32GB 1TB",
            None
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 16\" 16GB 512GB",
            Some("NP960XJG-LA2BR")
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 16\" 32GB 512GB SSD",
            None
        ));
        assert!(!matches_target_model(
            "Galaxy Book6 Pro 16\" Ultra X7 + Buds4 Pro - Preto",
            None
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 360 16\" 32GB 1TB",
            None
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book5 Pro 16\" 32GB 1TB",
            None
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Ultra 16\" RTX 5060 32GB",
            None
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro 16\" NP960XJG-LG1BR Seminovo Vitrine",
            Some("NP960XJG-LG1BR")
        ));
        assert!(!matches_target_model(
            "Samsung Galaxy Book4 Pro 16\" 32GB",
            None
        ));
        // Loose "16 " (e.g. "16 horas bateria") without actual 16" screen must NOT match
        assert!(!matches_target_model(
            "Samsung Galaxy Book6 Pro AMOLED 32GB 16 horas bateria",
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
        assert_eq!(offers[0].price_effective_brl, Some(10349.0));
        assert_eq!(offers[0].price_list_brl, Some(12869.0));
        assert_eq!(offers[0].coupon.as_deref(), Some("LIVE1212"));
        assert_eq!(offers[0].url, "https://shop.samsung.com/br/book6/p");
        assert_eq!(offers[1].store, "Mercado Livre");
        assert_eq!(offers[1].price_cash_brl, Some(10784.0));
    }

    #[test]
    fn test_parse_qnc_html_full_all_prices_list_with_installments() {
        let html = r##"
        <html><head><title>Samsung Galaxy Book6 Pro NP960XJG-LG1BR</title></head>
        <body>
        <p class="update-time">Última atualização: 14/dez às 14h28</p>
        <div class="all-prices-list">
            <div class="all-prices-item">
                <div class="store samsung"><a title="Ver na loja Samsung" href="javascript:void(0);">Ir</a></div>
                <div class="price-infos"><div class="lowest-price"><p><b><small>R$</small> 10.889</b></p></div></div>
                <div class="payment-details"><p class="coupon-code copy">MEUDESCONTO</p></div>
                <div class="cta"><a class="button small" href="#coupon-213658-new-samsung">VER</a></div>
            </div>
            <div class="all-prices-item">
                <div class="store magazine"><a title="Ver na loja Magazine" href="javascript:void(0);">Ir</a></div>
                <div class="price-infos"><div class="lowest-price"><p><b><small>R$</small> 11.066</b></p></div></div>
                <div class="payment-details"><div class="has-installments"><p><b>10x</b> de R$ <b>1.189</b></p></div></div>
                <div class="cta"><a class="button small" href="https://www.magazinevoce.com.br/magazinequalnotebook/book6/p/je85dd67k9/in/nsbo/?seller_id=samsung">VER</a></div>
            </div>
            <div class="all-prices-item">
                <div class="store mercadolivre"><a title="Ver na loja Mercado Livre" href="javascript:void(0);">Ir</a></div>
                <div class="price-infos"><div class="lowest-price"><p><b><small>R$</small> 11.519</b></p></div></div>
                <div class="payment-details"><p class="coupon-code copy">400 OFF</p></div>
                <div class="cta"><a class="button small" href="#coupon-213658-new-mercadolivre">VER</a></div>
            </div>
            <div class="all-prices-item">
                <div class="store amazon"><a title="Ver na loja Amazon" href="javascript:void(0);">Ir</a></div>
                <div class="price-infos"><div class="lowest-price"><p><b><small>R$</small> 11.899</b></p></div></div>
                <div class="payment-details"><div class="has-installments"><p><b>12x</b> de R$ <b>991</b></p></div></div>
                <div class="cta"><a class="button small" href="https://www.amazon.com.br/Samsung-Galaxy-Book6-AMOLED-Windows/dp/B0HFQJ122F?smid=AYL0JDS9UIFWO&#038;th=1?tag=notebook0154-20">VER</a></div>
            </div>
        </div>
        <div class="buy-box in-stock"></div>
        <script>
        var allCouponsData = {
            "#coupon-213658-new-samsung":{"storeName":"Samsung","lowestPriceWithoutDiscounts":"12.869","lowestPrice":"10.889","couponCode":"MEUDESCONTO","affiliateUrl":"https:\/\/www.awin1.com\/cread.php?awinmid=25539&ued=https%3A%2F%2Fshop.samsung.com%2Fbr%2Fbook6%2Fp"},
            "#coupon-213658-new-mercadolivre":{"storeName":"Mercado Livre","lowestPriceWithoutDiscounts":"11.899","lowestPrice":"11.519","couponCode":"400 OFF","affiliateUrl":"https:\/\/www.mercadolivre.com.br\/p\/MLB78224604"}
        };
        </script>
        </body></html>
        "##;

        let (offers, updated) = parse_qnc_html(html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(updated.as_deref(), Some("14/dez às 14h28"));
        assert_eq!(offers.len(), 4);

        assert_eq!(offers[0].store, "Samsung Shop Brasil");
        assert_eq!(offers[0].price_cash_brl, Some(10889.0));
        assert_eq!(offers[0].price_list_brl, Some(12869.0));
        assert_eq!(offers[0].coupon.as_deref(), Some("MEUDESCONTO"));
        assert_eq!(offers[0].url, "https://shop.samsung.com/br/book6/p");

        assert_eq!(offers[1].store, "Magazine Luiza");
        assert_eq!(offers[1].price_cash_brl, Some(11066.0));
        assert_eq!(offers[1].price_installment_brl, Some(11890.0));
        assert_eq!(offers[1].installments_max, Some(10));
        assert_eq!(
            offers[1].installment_detail.as_deref(),
            Some("10x s/ juros de R$ 1.189,00")
        );

        assert_eq!(offers[2].store, "Mercado Livre");
        assert_eq!(offers[2].price_cash_brl, Some(11519.0));
        assert_eq!(offers[2].coupon.as_deref(), Some("400 OFF"));

        assert_eq!(offers[3].store, "Amazon Brasil");
        assert_eq!(offers[3].price_cash_brl, Some(11899.0));
        assert_eq!(offers[3].price_installment_brl, Some(11899.0)); // 12*991=11892 snapped to 11899 within R$12
        assert_eq!(offers[3].installments_max, Some(12));
        assert_eq!(
            offers[3].url,
            "https://www.amazon.com.br/Samsung-Galaxy-Book6-AMOLED-Windows/dp/B0HFQJ122F?smid=AYL0JDS9UIFWO&th=1&tag=notebook0154-20"
        );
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
    fn test_parse_bench_promos_rsc_multi_cards() {
        let html = r#"
        <html><head><title>Notebook Samsung Galaxy Book6 Pro 16 NP960XJG-LG1BR</title></head>
        <body><script>
        self.__next_f.push([1,"[\"$\",\"div\",null,{\"className\":\"rounded-xl border bg-card\",\"children\":[[\"$\",\"span\",null,{\"className\":\"h-fit w-20 break-words text-sm font-semibold text-muted-foreground\",\"children\":\"Mercado Livre\"}],[\"$\",\"strong\",null,{\"className\":\"text-lg\",\"children\":\"R$ 11.184,00\"}],[\"$\",\"span\",null,{\"children\":[\"ou\",[\"$\",\"strong\",null,{\"children\":\"R$ 11.180,00\"}],\"em\",[\"$\",\"strong\",null,{\"children\":[10,\"x\"]}],\"de\",[\"$\",\"strong\",null,{\"children\":\"R$ 1.118,00\"}]]}],{\"dealUrl\":\"https://meli.la/2vN7BfL\",\"coupon\":\"$undefined\",\"cashback\":null}]}],[\"$\",\"div\",null,{\"className\":\"rounded-xl border bg-card\",\"children\":[[\"$\",\"span\",null,{\"className\":\"h-fit w-20 break-words text-sm font-semibold text-muted-foreground\",\"children\":\"Samsung\"}],[\"$\",\"strong\",null,{\"className\":\"text-lg\",\"children\":\"R$ 12.869,10\"}],[\"$\",\"span\",null,{\"children\":[\"ou\",[\"$\",\"strong\",null,{\"children\":\"R$ 14.298,84\"}],\"em\",[\"$\",\"strong\",null,{\"children\":[18,\"x\"]}],\"de\",[\"$\",\"strong\",null,{\"children\":\"R$ 794,38\"}]]}],{\"dealUrl\":\"https://www.awin1.com/cread.php?awinmid=25539\\u0026ued=https%3A%2F%2Fshop.samsung.com%2Fbr%2Fbook6%2Fp\",\"coupon\":\"$undefined\",\"cashback\":null}]}],[\"$\",\"div\",null,{\"className\":\"rounded-xl border bg-card\",\"children\":[[\"$\",\"span\",null,{\"className\":\"h-fit w-20 break-words text-sm font-semibold text-muted-foreground\",\"children\":\"Magalu\"}],[\"$\",\"strong\",null,{\"children\":\"Indisponível\"}],{\"dealUrl\":\"https://magazineluiza.onelink.me/123\",\"coupon\":\"$undefined\",\"cashback\":null}]}]"]);
        </script></body></html>
        "#;

        let (offers, unavail) = parse_bench_promos_detailed(html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(offers.len(), 2);
        assert_eq!(unavail, 1);
        assert_eq!(offers[0].store, "Mercado Livre");
        assert_eq!(offers[0].price_cash_brl, Some(11184.0));
        assert_eq!(offers[0].price_installment_brl, Some(11180.0));
        assert_eq!(offers[0].url, "https://meli.la/2vN7BfL");
        assert_eq!(offers[1].store, "Samsung Shop Brasil");
        assert_eq!(offers[1].price_cash_brl, Some(12869.1));
        assert_eq!(offers[1].price_installment_brl, Some(14298.84));
        assert_eq!(offers[1].installments_max, Some(18));
        assert_eq!(offers[1].url, "https://shop.samsung.com/br/book6/p");
    }

    #[test]
    fn test_parse_samsung_vtex_json_filters_credit_networks_and_sellers() {
        let sample = r#"[
          {
            "productName": "Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD",
            "link": "https://shop.samsung.com.br/book6-pro/p",
            "items": [
              {
                "itemId": "16017",
                "ean": "7892509150347",
                "referenceId": [{"Key": "RefId", "Value": "NP960XJG-LG1BR"}],
                "sellers": [
                  {
                    "sellerDefault": false,
                    "commertialOffer": {
                      "Price": 14299.0,
                      "ListPrice": 14299.0,
                      "AvailableQuantity": 0,
                      "Installments": []
                    }
                  },
                  {
                    "sellerDefault": true,
                    "commertialOffer": {
                      "Price": 14299.0,
                      "ListPrice": 14299.0,
                      "AvailableQuantity": 50,
                      "Installments": [
                        {"PaymentSystemName": "Pix", "PaymentSystemGroupName": "instantPaymentPaymentGroup", "NumberOfInstallments": 1, "InterestRate": 0.0, "TotalValuePlusInterestRate": 12869.1, "Value": 12869.1},
                        {"PaymentSystemName": "Boleto Parcelado", "PaymentSystemGroupName": "bankInvoicePaymentGroup", "NumberOfInstallments": 24, "InterestRate": 0.0, "TotalValuePlusInterestRate": 14299.0, "Value": 595.79},
                        {"PaymentSystemName": "Cartão Samsung Itaú", "PaymentSystemGroupName": "creditCardPaymentGroup", "NumberOfInstallments": 21, "InterestRate": 0.0, "TotalValuePlusInterestRate": 14299.0, "Value": 680.90},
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
        // Must pick general Visa 18x instead of Boleto 24x or co-branded Samsung Itaú 21x
        assert_eq!(offers[0].installments_max, Some(18));
        assert_eq!(
            offers[0].installment_detail.as_deref(),
            Some("18x s/ juros de R$ 794,38")
        );
    }

    #[test]
    fn test_parse_inter_shop_html_normal_and_buy_zone_cashback() {
        let html_1pct = r#"
        <html><body><script id="__NEXT_DATA__" type="application/json">
        {"props":{"pageProps":{"productDetailsRes":{"name":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD Grafite","skus":[{"id":"1","fullName":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD Grafite","priceValue":12869.1,"fullLiquidPriceValue":12740.41,"fullCashbackValue":128.69,"fullCashbackPercentageValue":1}]}}}}
        </script></body></html>
        "#;
        let offers1 = parse_inter_shop_html(html_1pct, DEFAULT_TARGET_CEILING_BRL).unwrap();
        assert_eq!(offers1.len(), 1);
        assert_eq!(offers1[0].store, "Inter Shop");
        assert_eq!(offers1[0].price_cash_brl, Some(12869.1));
        assert_eq!(offers1[0].price_effective_brl, Some(12740.41));
        assert_eq!(offers1[0].cashback_pct, Some(1.0));
        assert_eq!(offers1[0].cashback_brl, Some(128.69));
        assert!(!offers1[0].in_buy_zone);

        let html_21pct = r#"
        <html><body><script id="__NEXT_DATA__" type="application/json">
        {"props":{"pageProps":{"productDetailsRes":{"name":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD Grafite","skus":[{"id":"1","fullName":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD Grafite","priceValue":10449.0,"fullLiquidPriceValue":8254.71,"fullCashbackValue":2194.29,"fullCashbackPercentageValue":21}]}}}}
        </script></body></html>
        "#;
        let offers21 = parse_inter_shop_html(html_21pct, DEFAULT_TARGET_CEILING_BRL).unwrap();
        assert_eq!(offers21.len(), 1);
        assert_eq!(offers21[0].price_effective_brl, Some(8254.71));
        assert_eq!(offers21[0].cashback_pct, Some(21.0));
        assert!(offers21[0].in_buy_zone);
    }

    #[test]
    fn test_parse_boletando_html_json_ld() {
        let html = r#"
        <html><head>
        <script type="application/ld+json">
        {
          "@context":"https://schema.org",
          "@type":"Product",
          "name":"Notebook Ultrafino Samsung Galaxy Book6 Pro, 16\", Intel Core Ultra X7 358H, 32GB RAM, 1TB SSD – NP960XJG-LG1BR",
          "additionalProperty":[
            {"name":"Modelo","value":"NP960XJG-LG1BR"},
            {"name":"EAN","value":"7892509150347"}
          ],
          "offers":{
            "@type":"Offer",
            "price":"12869.10",
            "availability":"https://schema.org/InStock",
            "url":"https://boletando.com/ir/261310/501/",
            "seller":{"@type":"Organization","name":"Samsung BR"}
          }
        }
        </script>
        </head><body>
          <div>R$ 12.869,10 - na loja Samsung BR · Preço verificado em 14/12/2026</div>
          <div class="phc-summary">Menor R$ 8.893 · Médio R$ 9.387</div>
        </body></html>
        "#;

        let (offers, updated) = parse_boletando_html(html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(updated.as_deref(), Some("14/12/2026"));
        assert_eq!(offers.len(), 1);
        assert_eq!(offers[0].store, "Samsung Shop Brasil");
        assert_eq!(offers[0].price_cash_brl, Some(12869.1));
        assert_eq!(offers[0].price_effective_brl, Some(12869.1));
        assert!(offers[0].in_stock);
    }

    #[test]
    fn test_cross_source_consolidation_merges_coupon_and_installment() {
        let qnc = LiveSourceResult {
            source_id: "qnc".to_string(),
            source_name: "Qual Notebook Comprar".to_string(),
            source_url: QNC_URL.to_string(),
            status: "OK".to_string(),
            http_status: Some(200),
            elapsed_ms: 800,
            last_updated_text: Some("14/dez às 14h28".to_string()),
            message: "OK".to_string(),
            offers: vec![LiveOffer {
                source: "Qual Notebook Comprar".to_string(),
                corroborated_by: vec!["Qual Notebook Comprar".to_string()],
                store: "Samsung Shop Brasil".to_string(),
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: Some(10889.0),
                price_effective_brl: Some(10889.0),
                price_list_brl: Some(12869.0),
                price_installment_brl: None,
                installments_max: None,
                installment_detail: None,
                coupon: Some("MEUDESCONTO".to_string()),
                cashback_pct: None,
                cashback_brl: None,
                payment_summary: "À vista c/ cupom MEUDESCONTO".to_string(),
                url: SAMSUNG_PRODUCT_URL.to_string(),
                in_stock: true,
                in_buy_zone: false,
            }],
        };

        let vtex = LiveSourceResult {
            source_id: "samsung".to_string(),
            source_name: "Samsung Shop Brasil (API VTEX)".to_string(),
            source_url: SAMSUNG_PRODUCT_URL.to_string(),
            status: "OK".to_string(),
            http_status: Some(200),
            elapsed_ms: 90,
            last_updated_text: Some("Tempo real".to_string()),
            message: "OK".to_string(),
            offers: vec![LiveOffer {
                source: "Samsung Shop Brasil (API VTEX)".to_string(),
                corroborated_by: vec!["Samsung Shop Brasil (API VTEX)".to_string()],
                store: "Samsung Shop Brasil".to_string(),
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: Some(12869.1),
                price_effective_brl: Some(12869.1),
                price_list_brl: Some(14299.0),
                price_installment_brl: Some(14299.0),
                installments_max: Some(18),
                installment_detail: Some("18x s/ juros de R$ 794,38".to_string()),
                coupon: None,
                cashback_pct: None,
                cashback_brl: None,
                payment_summary: "Pix ou 18x".to_string(),
                url: SAMSUNG_PRODUCT_URL.to_string(),
                in_stock: true,
                in_buy_zone: false,
            }],
        };

        let report = aggregate_live_report(
            vec![qnc, vtex],
            DEFAULT_TARGET_CEILING_BRL,
            DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL,
            "2026-12-14T15:00:00-03:00".to_string(),
        );
        assert_eq!(report.all_offers.len(), 2);
        assert_eq!(report.consolidated_offers.len(), 1);
        assert_eq!(report.stores_count, 1);

        let merged = &report.consolidated_offers[0];
        assert_eq!(merged.store, "Samsung Shop Brasil");
        assert_eq!(merged.price_cash_brl, Some(10889.0));
        assert_eq!(merged.price_effective_brl, Some(10889.0));
        assert_eq!(merged.coupon.as_deref(), Some("MEUDESCONTO"));
        assert_eq!(merged.price_installment_brl, Some(14299.0));
        assert_eq!(merged.installments_max, Some(18));
        assert_eq!(merged.corroborated_by.len(), 2);
    }

    #[test]
    fn test_semver_comparison_with_prereleases() {
        assert!(compare_semver("1.0.0", "v1.0.1"));
        assert!(compare_semver("1.0.0", "1.1.0"));
        assert!(compare_semver("1.0.9", "2.0.0"));
        assert!(compare_semver("2.0.0-beta.1", "2.0.0"));
        assert!(compare_semver("2.0.0-beta.1", "v2.0.0-beta.2"));
        assert!(compare_semver("2.0.0-beta.2", "2.0.0-rc.1"));
        assert!(!compare_semver("2.0.0", "v2.0.0-rc.1"));
        assert!(!compare_semver("1.0.0", "v1.0.0"));
        assert!(!compare_semver("1.2.0", "v1.1.9"));
    }

    #[test]
    fn test_buy_zone_notification_effective_and_installment_triggered() {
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

        // Installment-only trigger when cash is above ceiling
        let inst_zone = serde_json::json!({
            "in_buy_zone": true,
            "latest_timestamp": "2026-12-15T10:00:00-03:00",
            "best_effective_brl": 9500.00,
            "best_store": "Samsung Shop Brasil",
            "best_installment_brl": 8950.00,
            "best_installment_store": "Mercado Livre",
            "best_installment_detail": "10x s/ juros de R$ 895,00",
            "target_ceiling_brl": 9080.17
        });
        let (ikey, ititle, ibody) = build_buy_zone_notification(&inst_zone).unwrap();
        assert_eq!(ikey, "2026-12-15T10:00:00-03:00|8950.00");
        assert!(ititle.contains("R$ 8.950,00"));
        assert!(ibody.contains("Mercado Livre"));
        assert!(ibody.contains("10x s/ juros de R$ 895,00"));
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
                    corroborated_by: vec!["Qual Notebook Comprar".to_string()],
                    store: "Loja Sem Estoque".to_string(),
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(7999.0),
                    price_effective_brl: Some(7999.0),
                    price_list_brl: None,
                    price_installment_brl: None,
                    installments_max: None,
                    installment_detail: None,
                    coupon: None,
                    cashback_pct: None,
                    cashback_brl: None,
                    payment_summary: "Sem estoque".to_string(),
                    url: QNC_URL.to_string(),
                    in_stock: false,
                    in_buy_zone: false,
                },
                LiveOffer {
                    source: "Qual Notebook Comprar".to_string(),
                    corroborated_by: vec!["Qual Notebook Comprar".to_string()],
                    store: "Samsung Shop Brasil".to_string(),
                    title: PRODUCT_NAME.to_string(),
                    sku: Some(TARGET_SKU.to_string()),
                    price_cash_brl: Some(8990.0),
                    price_effective_brl: Some(8990.0),
                    price_list_brl: Some(12869.0),
                    price_installment_brl: Some(9050.0),
                    installments_max: Some(10),
                    installment_detail: Some("10x s/ juros de R$ 905,00".to_string()),
                    coupon: Some("PROMO".to_string()),
                    cashback_pct: None,
                    cashback_brl: None,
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
        assert_eq!(report.stores_count, 1);
        assert_eq!(report.best_cash_brl, Some(8990.0));
        assert_eq!(report.best_effective_brl, Some(8990.0));
        assert_eq!(report.best_cash_store.as_deref(), Some("Samsung Shop Brasil"));
        assert_eq!(report.best_installment_brl, Some(9050.0));
        assert!(report.in_buy_zone);
        assert_eq!(report.buy_zone_trigger.as_deref(), Some("both"));
        assert_eq!(report.gap_to_ceiling_brl, Some(-90.17));
        // In-stock offer must sort before out-of-stock offer
        assert!(report.all_offers[0].in_stock);
        assert!(!report.all_offers[1].in_stock);
        assert!(report.consolidated_offers[0].in_stock);
        assert!(!report.consolidated_offers[1].in_stock);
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
            (
                DEFAULT_TARGET_CEILING_BRL,
                DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL
            )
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

    #[test]
    fn test_live_buy_zone_notification_and_tray_tooltip() {
        let inter_src = LiveSourceResult {
            source_id: "inter".to_string(),
            source_name: "Inter Shop".to_string(),
            source_url: INTER_SHOP_URL.to_string(),
            status: "OK".to_string(),
            http_status: Some(200),
            elapsed_ms: 900,
            last_updated_text: Some("Tempo real".to_string()),
            message: "OK".to_string(),
            offers: vec![LiveOffer {
                source: "Inter Shop".to_string(),
                corroborated_by: vec!["Inter Shop".to_string()],
                store: "Inter Shop".to_string(),
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: Some(10449.0),
                price_effective_brl: Some(8254.71),
                price_list_brl: Some(10449.0),
                price_installment_brl: None,
                installments_max: None,
                installment_detail: None,
                coupon: None,
                cashback_pct: Some(21.0),
                cashback_brl: Some(2194.29),
                payment_summary: "21% cashback".to_string(),
                url: INTER_SHOP_URL.to_string(),
                in_stock: true,
                in_buy_zone: true,
            }],
        };

        let report = aggregate_live_report(
            vec![inter_src],
            DEFAULT_TARGET_CEILING_BRL,
            DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL,
            "2026-12-14T15:00:00-03:00".to_string(),
        );
        assert!(report.in_buy_zone);
        assert_eq!(report.buy_zone_trigger.as_deref(), Some("effective"));
        let (key, title, body) = build_live_buy_zone_notification(&report).unwrap();
        assert_eq!(key, "live|2026-12-14|8254.71|Inter Shop");
        assert!(title.contains("R$ 8.254,71"));
        assert!(body.contains("21% cashback"));

        let tip_zone = format_tray_tooltip(
            Some(8254.71),
            Some("Inter Shop"),
            DEFAULT_TARGET_CEILING_BRL,
            true,
            true,
        );
        assert!(tip_zone.contains("ZONA DE COMPRA"));
        assert!(tip_zone.contains("R$ 8.254,71"));

        let tip_above = format_tray_tooltip(
            Some(10349.0),
            Some("Samsung Shop Brasil"),
            DEFAULT_TARGET_CEILING_BRL,
            false,
            false,
        );
        assert!(tip_above.contains("acima do teto"));
        assert!(tip_above.contains("R$ 10.349,00"));
    }

    #[test]
    fn test_normalize_store_name_aliases() {
        assert_eq!(normalize_store_name("Samsung BR"), "Samsung Shop Brasil");
        assert_eq!(normalize_store_name("Clube Samsung"), "Clube Samsung");
        assert_eq!(
            normalize_store_name("Magazine Luiza (Loja Oficial Samsung)"),
            "Magazine Luiza"
        );
        assert_eq!(
            normalize_store_name("Mercado Livre (Loja Oficial Samsung)"),
            "Mercado Livre"
        );
        assert_eq!(normalize_store_name("Inter Shop (Parceiro)"), "Inter Shop");
        assert_eq!(normalize_store_name("Amazon"), "Amazon Brasil");
    }

    #[test]
    fn test_bench_promos_different_cash_and_inst_stores_no_leak() {
        let html = r#"
        <html><head><title>Notebook Samsung Galaxy Book6 Pro 16 NP960XJG-LG1BR</title></head>
        <body>
          <div>
            <p>menor preço à vista via <strong>Samsung</strong></p>
            <p><strong class="text-3xl">R$&nbsp;10.889,00</strong> <span>à vista</span></p>
          </div>
          <div>
            <p>menor preço parcelado via <strong>Mercado Livre</strong></p>
            <p><strong class="text-3xl">R$&nbsp;11.180,00</strong> <span>em <strong>10x</strong> de <strong>R$&nbsp;1.118,00</strong></span></p>
          </div>
        </body></html>
        "#;

        let offers = parse_bench_promos_html(html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(offers.len(), 2);
        let samsung = offers.iter().find(|o| o.store == "Samsung Shop Brasil").unwrap();
        let ml = offers.iter().find(|o| o.store == "Mercado Livre").unwrap();
        assert_eq!(samsung.price_cash_brl, Some(10889.0));
        assert_eq!(samsung.price_installment_brl, None);
        assert_eq!(ml.price_cash_brl, None);
        assert_eq!(ml.price_installment_brl, Some(11180.0));
        assert_eq!(ml.installments_max, Some(10));
    }

    #[test]
    fn test_live_buy_zone_notification_installment_only_trigger() {
        let bench_src = LiveSourceResult {
            source_id: "bench".to_string(),
            source_name: "Bench Promos".to_string(),
            source_url: BENCH_URL.to_string(),
            status: "OK".to_string(),
            http_status: Some(200),
            elapsed_ms: 410,
            last_updated_text: None,
            message: "OK".to_string(),
            offers: vec![LiveOffer {
                source: "Bench Promos".to_string(),
                corroborated_by: vec!["Bench Promos".to_string()],
                store: "Mercado Livre".to_string(),
                title: PRODUCT_NAME.to_string(),
                sku: Some(TARGET_SKU.to_string()),
                price_cash_brl: Some(9600.0),
                price_effective_brl: Some(9600.0),
                price_list_brl: Some(9600.0),
                price_installment_brl: Some(8990.0),
                installments_max: Some(10),
                installment_detail: Some("10x s/ juros de R$ 899,00".to_string()),
                coupon: None,
                cashback_pct: None,
                cashback_brl: None,
                payment_summary: "10x s/ juros".to_string(),
                url: BENCH_URL.to_string(),
                in_stock: true,
                in_buy_zone: true,
            }],
        };

        let report = aggregate_live_report(
            vec![bench_src],
            DEFAULT_TARGET_CEILING_BRL,
            DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL,
            "2026-12-15T09:00:00-03:00".to_string(),
        );
        assert!(report.in_buy_zone);
        assert_eq!(report.buy_zone_trigger.as_deref(), Some("installment"));
        let (key, title, body) = build_live_buy_zone_notification(&report).unwrap();
        assert_eq!(key, "live|2026-12-15|8990.00|Mercado Livre");
        assert!(title.contains("R$ 8.990,00"));
        assert!(body.contains("Mercado Livre"));
        assert!(body.contains("10x s/ juros de R$ 899,00"));
    }

    #[test]
    fn test_boletando_rejects_wrong_sku_blocked_bundle_and_out_of_stock() {
        let wrong_and_bundle = r#"
        <html><head>
        <script type="application/ld+json">
        {
          "@type":"Product",
          "name":"Notebook Samsung Galaxy Book6 Pro 16\" + Buds4 Pro",
          "additionalProperty":[{"name":"Modelo","value":"NP960XJG-LG1BR"}],
          "offers":{"@type":"Offer","price":"9999.00","availability":"https://schema.org/InStock","seller":{"name":"Samsung BR"}}
        }
        </script>
        <script type="application/ld+json">
        {
          "@type":"Product",
          "name":"Notebook Samsung Galaxy Book6 Pro 14\" 16GB 512GB",
          "additionalProperty":[{"name":"Modelo","value":"NP940XJG-LA2BR"}],
          "offers":{"@type":"Offer","price":"8500.00","availability":"https://schema.org/InStock","seller":{"name":"Samsung BR"}}
        }
        </script>
        </head><body>
          <div class="phc-summary">Menor R$ 8.893</div>
        </body></html>
        "#;
        let (offers, _) = parse_boletando_html(wrong_and_bundle, DEFAULT_TARGET_CEILING_BRL);
        assert!(offers.is_empty());

        let oos_html = r#"
        <html><head>
        <script type="application/ld+json">
        {
          "@type":"Product",
          "name":"Notebook Ultrafino Samsung Galaxy Book6 Pro 16\" 32GB 1TB",
          "additionalProperty":[{"name":"EAN","value":"7892509150347"}],
          "offers":{"@type":"Offer","price":"8800.00","availability":"https://schema.org/OutOfStock","seller":{"name":"Clube Samsung"}}
        }
        </script>
        </head><body>Preço verificado em 15/12/2026</body></html>
        "#;
        let (oos_offers, updated) = parse_boletando_html(oos_html, DEFAULT_TARGET_CEILING_BRL);
        assert_eq!(updated.as_deref(), Some("15/12/2026"));
        assert_eq!(oos_offers.len(), 1);
        assert_eq!(oos_offers[0].store, "Clube Samsung");
        assert!(!oos_offers[0].in_stock);
        assert!(!oos_offers[0].in_buy_zone);
    }

    #[test]
    fn test_inter_shop_out_of_stock_and_blocked_model() {
        let html = r#"
        <html><body><script id="__NEXT_DATA__" type="application/json">
        {"props":{"pageProps":{"productDetailsRes":{"name":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD","skus":[
          {"id":"bad","fullName":"Notebook Samsung Galaxy Book6 Pro 14\" 16GB 512GB","priceValue":7999.0,"fullCashbackPercentageValue":15,"available":true},
          {"id":"ok-oos","fullName":"Notebook Samsung Galaxy Book6 Pro 16\" AMOLED Ultra X7, 32GB, 1TB SSD","priceValue":10449.0,"fullLiquidPriceValue":8881.65,"fullCashbackValue":1567.35,"fullCashbackPercentageValue":15,"available":false}
        ]}}}}
        </script></body></html>
        "#;
        let offers = parse_inter_shop_html(html, DEFAULT_TARGET_CEILING_BRL).unwrap();
        assert_eq!(offers.len(), 1);
        assert_eq!(offers[0].price_effective_brl, Some(8881.65));
        assert!(!offers[0].in_stock);
        assert!(!offers[0].in_buy_zone);
    }

    #[test]
    fn test_samsung_vtex_ean_match_teasers_and_out_of_stock() {
        let sample = r#"[
          {
            "productName": "Samsung Galaxy Book6 Pro 16\" Grafite",
            "link": "https://shop.samsung.com/br/book6-pro/p",
            "items": [
              {
                "itemId": "16017",
                "ean": "7892509150347",
                "referenceId": [],
                "sellers": [
                  {
                    "sellerDefault": true,
                    "commertialOffer": {
                      "Price": 14299.0,
                      "ListPrice": 14299.0,
                      "spotPrice": 12869.1,
                      "AvailableQuantity": 12,
                      "Teasers": [{"name": "Pix 10% OFF"}],
                      "Installments": [
                        {"PaymentSystemName": "Mastercard", "PaymentSystemGroupName": "creditCardPaymentGroup", "NumberOfInstallments": 18, "InterestRate": 0.0, "TotalValuePlusInterestRate": 14299.0, "Value": 794.38}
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
        assert!(offers[0].in_stock);
        assert_eq!(offers[0].price_cash_brl, Some(12869.1));
        assert_eq!(offers[0].installments_max, Some(18));
        assert!(offers[0].payment_summary.contains("Pix 10% OFF"));
    }

    #[test]
    fn test_unwrap_affiliate_url_fallback_and_double_query_fix() {
        assert_eq!(
            unwrap_affiliate_url("javascript:void(0);", BENCH_URL),
            BENCH_URL
        );
        assert_eq!(
            unwrap_affiliate_url(
                "https://www.amazon.com.br/dp/B0HFQJ122F?smid=AYL&#038;th=1?tag=abc-20",
                QNC_URL
            ),
            "https://www.amazon.com.br/dp/B0HFQJ122F?smid=AYL&th=1&tag=abc-20"
        );
        assert_eq!(
            unwrap_affiliate_url(
                "https:\\/\\/www.awin1.com\\/cread.php?awinmid=25539\\u0026ued=https%3A%2F%2Fshop.samsung.com%2Fbr%2Fp%3Fa%3D1%3Fb%3D2",
                QNC_URL
            ),
            "https://shop.samsung.com/br/p?a=1&b=2"
        );
    }

    #[test]
    fn test_semver_numeric_vs_alpha_prerelease() {
        assert!(compare_semver("2.0.0-beta.2", "2.0.0-beta.10"));
        assert!(compare_semver("2.0.0-1", "2.0.0-alpha"));
        assert!(!compare_semver("2.0.0-alpha", "2.0.0-1"));
        assert!(compare_semver("2.0.0-alpha", "2.0.0-alpha.1"));
        assert!(!compare_semver("2.0.0-alpha.1", "2.0.0-alpha"));
        assert!(!compare_semver("2.0.0", "2.0.0+build.99"));
    }

    #[test]
    fn test_select_best_price_and_store_consistency() {
        let (price, store) = select_best_price_and_store(
            Some(11519.0),
            Some("Samsung Shop Brasil"),
            Some(11180.0),
            Some("Mercado Livre"),
        );
        assert_eq!(price, Some(11180.0));
        assert_eq!(store, Some("Mercado Livre"));

        let (price2, store2) = select_best_price_and_store(
            Some(10889.0),
            Some("Samsung Shop Brasil"),
            Some(11890.0),
            Some("Magazine Luiza"),
        );
        assert_eq!(price2, Some(10889.0));
        assert_eq!(store2, Some("Samsung Shop Brasil"));

        let tip = format_tray_tooltip(price, store, DEFAULT_TARGET_CEILING_BRL, false, true);
        assert!(tip.contains("R$ 11.180,00"));
        assert!(tip.contains("Mercado Livre"));
        assert!(!tip.contains("Samsung Shop Brasil"));

        assert_eq!(format_pct_br(1.0), "1");
        assert_eq!(format_pct_br(1.5), "1,5");
        assert_eq!(format_pct_br(21.0), "21");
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
            "LIVE SMOKE: {}/{} OK | {} stores | best_eff={:?} ({:?}) | best_inst={:?} ({:?} / {:?})",
            report.sources_ok,
            report.sources_total,
            report.stores_count,
            report.best_effective_brl,
            report.best_effective_store,
            report.best_installment_brl,
            report.best_installment_store,
            report.best_installment_detail
        );
        for s in &report.sources {
            println!(
                "  SOURCE [{}] {}: status={} http={:?} {}ms offers={} msg={}",
                s.source_id,
                s.source_name,
                s.status,
                s.http_status,
                s.elapsed_ms,
                s.offers.len(),
                s.message
            );
        }
        println!("  CONSOLIDATED STORES ({}):", report.consolidated_offers.len());
        for o in &report.consolidated_offers {
            println!(
                "    - {} | eff={:?} cash={:?} inst={:?} ({:?}) coupon={:?} cb={:?}% | sources={:?}",
                o.store,
                o.price_effective_brl,
                o.price_cash_brl,
                o.price_installment_brl,
                o.installment_detail,
                o.coupon,
                o.cashback_pct,
                o.corroborated_by
            );
        }
        assert_eq!(report.sources_total, 5);
        assert!(report.sources_ok >= 4, "Expected at least 4 of 5 live sources OK");
        assert!(report.stores_count >= 4, "Expected at least 4 distinct stores consolidated");
    }
}
