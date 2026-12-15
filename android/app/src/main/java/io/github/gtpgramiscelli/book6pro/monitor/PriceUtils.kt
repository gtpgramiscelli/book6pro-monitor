package io.github.gtpgramiscelli.book6pro.monitor

import java.net.URLDecoder
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import kotlin.math.abs
import kotlin.math.roundToLong

object PriceUtils {
    const val TARGET_SKU = "NP960XJG-LG1BR"
    const val TARGET_EAN = "7892509150347"
    const val PRODUCT_NAME = "Samsung Galaxy Book6 Pro 16\" (Ultra X7 / 32 GB / 1 TB)"

    const val MIN_SANE_BRL = 5500.0
    const val MAX_SANE_BRL = 18000.0

    const val DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL = 8254.70
    const val DEFAULT_TARGET_CEILING_BRL = 9080.17

    const val CLOUD_RAW_BASE =
        "https://raw.githubusercontent.com/gtpgramiscelli/book6pro-monitor/main/data"
    const val REPO_URL = "https://github.com/gtpgramiscelli/book6pro-monitor"
    const val RELEASES_LATEST_API =
        "https://api.github.com/repos/gtpgramiscelli/book6pro-monitor/releases/latest"
    const val RELEASES_PAGE_URL =
        "https://github.com/gtpgramiscelli/book6pro-monitor/releases/latest"

    private val BLOCKED_KEYWORDS = listOf(
        "np940",
        "la1br",
        "la2br",
        "lg2br",
        "14\"",
        "14”",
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
        "325",
        "rtx 5060",
        "book3",
        "book 3",
        "book4",
        "book 4",
        "book5",
        "book 5",
        "book6 ultra",
        "book 6 ultra",
        "360",
        "buds",
        "caixa aberta",
        "open box",
        "usado",
        "seminovo",
        "seminova",
        "vitrine",
        "mostruário",
        "mostruario",
        "recondicionado",
        "ka1us",
        "kg1us",
        "ka2us"
    )

    private val SIZE_16_REGEX = Regex("""(?i)\b16(?:\s*(?:["”″']|pol|polegadas|amoled|touch)|\b\s*["”″'])""")
    private val HTML_TAG_REGEX = Regex("""<[^>]+>""")
    private val HTML_COMMENT_REGEX = Regex("""<!--.*?-->""", RegexOption.DOT_MATCHES_ALL)
    private val WHITESPACE_REGEX = Regex("""\s+""")
    private val AWIN_UED_REGEX = Regex("""[?&]ued=([^&]+)""")

    fun nowBrtIso(): String {
        val brt = ZoneOffset.ofHours(-3)
        return ZonedDateTime.now(brt).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
    }

    fun round2(v: Double): Double {
        if (!v.isFinite()) return 0.0
        return (v * 100.0).roundToLong() / 100.0
    }

    fun isSanePrice(price: Double?): Boolean {
        return price != null && price.isFinite() && price in MIN_SANE_BRL..MAX_SANE_BRL
    }

    data class BuyZoneEval(
        val inBuyZone: Boolean,
        val gapBrl: Double,
        val gapPct: Double
    )

    fun computeBuyZone(price: Double, ceiling: Double): BuyZoneEval {
        val safeCeiling = if (ceiling > 0.0) ceiling else DEFAULT_TARGET_CEILING_BRL
        val inZone = price <= safeCeiling + 1e-6
        val gapBrl = round2(price - safeCeiling)
        val gapPct = round2(((price - safeCeiling) / safeCeiling) * 100.0)
        return BuyZoneEval(inZone, gapBrl, gapPct)
    }

    fun formatBrl(value: Double?): String {
        if (value == null || !value.isFinite()) return "—"
        val neg = value < 0.0
        val absCents = (abs(value) * 100.0).roundToLong()
        val reais = absCents / 100L
        val cents = absCents % 100L
        val digits = reais.toString()
        val grouped = StringBuilder(digits.length + digits.length / 3)
        for (idx in digits.indices) {
            val fromRight = digits.length - idx
            if (idx > 0 && fromRight % 3 == 0) grouped.append('.')
            grouped.append(digits[idx])
        }
        val centsStr = cents.toString().padStart(2, '0')
        return if (neg) "-R$ $grouped,$centsStr" else "R$ $grouped,$centsStr"
    }

    /**
     * Parses Brazilian and JSON price strings like:
     * "R$ 10.784,99", "10.349", "R$\u00a012.869,10", "14299.00", "8254.7".
     */
    fun parseBrlPrice(raw: String?): Double? {
        if (raw.isNullOrBlank()) return null
        val cleaned = buildString {
            for (ch in raw) {
                if (ch.isDigit() || ch == '.' || ch == ',') append(ch)
            }
        }
        if (cleaned.isEmpty()) return null

        val normalized = when {
            ',' in cleaned -> cleaned.replace(".", "").replace(',', '.')
            '.' in cleaned -> {
                val parts = cleaned.split('.')
                if (parts.size > 2 || (parts.size == 2 && parts[1].length == 3)) {
                    cleaned.replace(".", "")
                } else {
                    cleaned
                }
            }
            else -> cleaned
        }

        return normalized.toDoubleOrNull()?.let(::round2)
    }

    fun matchesTargetModel(text: String?, sku: String? = null, ean: String? = null): Boolean {
        val combined = listOfNotNull(text, sku, ean).joinToString(" ").lowercase()
        if (combined.isBlank()) return false
        if (BLOCKED_KEYWORDS.any { combined.contains(it) }) return false
        if (combined.contains(TARGET_SKU.lowercase()) || combined.contains(TARGET_EAN)) {
            return true
        }
        val hasBook6Pro = combined.contains("book6 pro") || combined.contains("book 6 pro")
        val has16 = SIZE_16_REGEX.containsMatchIn(combined) || combined.contains("16\"") || combined.contains("16″")
        val hasSpecs = (combined.contains("32gb") || combined.contains("32 gb")) &&
            (combined.contains("1tb") || combined.contains("1 tb"))
        return hasBook6Pro && (has16 || hasSpecs)
    }

    fun normalizeStoreName(raw: String?): String {
        val trimmed = raw?.trim().orEmpty()
        val low = trimmed.lowercase()
        return when {
            low.contains("mercado livre") || low.contains("mercadolivre") || low == "ml" ->
                "Mercado Livre (Loja Oficial Samsung)"
            low.contains("magazine") || low.contains("magalu") ->
                "Magazine Luiza (Loja Oficial Samsung)"
            low.contains("amazon") -> "Amazon Brasil"
            low.contains("inter") -> "Inter Shop (Parceiro Samsung)"
            low.contains("clube samsung") -> "Clube Samsung"
            low.contains("samsung") -> "Samsung Shop Brasil"
            low.contains("kabum") -> "KaBuM!"
            low.contains("fast shop") || low.contains("fastshop") -> "Fast Shop"
            low.contains("casas bahia") -> "Casas Bahia"
            trimmed.isEmpty() -> "Loja Verificada"
            else -> trimmed
        }
    }

    fun decodeHtmlEntities(input: String): String {
        return input
            .replace("&#038;", "&")
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&nbsp;", " ")
            .replace("\u00a0", " ")
            .replace("\\/", "/")
    }

    fun stripHtmlToText(html: String): String {
        val noComments = HTML_COMMENT_REGEX.replace(html, " ")
        val noTags = HTML_TAG_REGEX.replace(noComments, " ")
        return WHITESPACE_REGEX.replace(decodeHtmlEntities(noTags), " ").trim()
    }

    fun unwrapAffiliateUrl(rawUrl: String?, fallbackUrl: String): String {
        if (rawUrl.isNullOrBlank()) return fallbackUrl
        var url = decodeHtmlEntities(rawUrl.trim())

        // Fix QNC double-? bug on Amazon URLs: "...?smid=X&th=1?tag=..."
        val firstQ = url.indexOf('?')
        if (firstQ >= 0) {
            val secondQ = url.indexOf('?', firstQ + 1)
            if (secondQ > firstQ) {
                url = url.substring(0, secondQ) + "&" + url.substring(secondQ + 1)
            }
        }

        val awinMatch = AWIN_UED_REGEX.find(url)
        if (awinMatch != null) {
            try {
                val decoded = URLDecoder.decode(awinMatch.groupValues[1], "UTF-8")
                if (decoded.startsWith("https://") || decoded.startsWith("http://")) {
                    return decoded
                }
            } catch (_: Exception) {
                // fall through
            }
        }

        return if (url.startsWith("https://") || url.startsWith("http://")) url else fallbackUrl
    }

    /**
     * Semantic version comparison respecting prereleases:
     * 2.0.0 > 2.0.0-beta.1 > 1.9.9
     * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
     */
    fun compareSemver(a: String, b: String): Int {
        fun parse(v: String): Pair<List<Int>, String?> {
            val clean = v.trim().removePrefix("v").removePrefix("V")
            val dashIdx = clean.indexOf('-')
            val core = if (dashIdx >= 0) clean.substring(0, dashIdx) else clean
            val pre = if (dashIdx >= 0) clean.substring(dashIdx + 1) else null
            val nums = core.split('.').map { it.toIntOrNull() ?: 0 }
            val padded = List(3) { idx -> nums.getOrElse(idx) { 0 } }
            return padded to pre
        }

        val (aNums, aPre) = parse(a)
        val (bNums, bPre) = parse(b)
        for (i in 0 until 3) {
            if (aNums[i] != bNums[i]) return aNums[i].compareTo(bNums[i])
        }
        return when {
            aPre == null && bPre == null -> 0
            aPre == null && bPre != null -> 1 // stable > prerelease
            aPre != null && bPre == null -> -1 // prerelease < stable
            else -> aPre!!.compareTo(bPre!!)
        }
    }
}
