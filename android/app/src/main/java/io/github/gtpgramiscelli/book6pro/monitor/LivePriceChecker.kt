package io.github.gtpgramiscelli.book6pro.monitor

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import kotlin.math.min

object LivePriceChecker {

    const val QNC_URL =
        "https://quenotebookcomprar.com.br/samsung-galaxy-book6-pro-np960xjg-lg1br/"
    const val BENCH_URL =
        "https://benchpromos.com.br/notebooks/notebook-samsung-galaxy-book6-pro-16-np960xjglg1br-intel-core-ultra-x7-358h-32gb-ram-1tb-ssd-windows-11-home"
    const val SAMSUNG_PRODUCT_URL =
        "https://shop.samsung.com/br/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p"
    const val INTER_SHOP_URL =
        "https://shopping.inter.co/Notebook-Samsung-Galaxy-Book6/pa/ea5c2894-1f2e-42d7-bccc-e6f340475679"
    const val BOLETANDO_URL =
        "https://boletando.com/notebook-ultrafino-samsung-galaxy-book6-pro-16-touch-amoled-2x-3k-intel-core-ultra-x7-358h-32gb-ram-1tb-ssd-intel-arc-b390-galaxy-ai-windows-11-home-1-59-kg-np960xjg-lg1br/"

    val SAMSUNG_VTEX_ENDPOINTS = listOf(
        "https://shop.samsung.com/br/api/catalog_system/pub/products/search?fq=alternateIds_RefId:NP960XJG-LG1BR",
        "https://shop.samsung.com/br/api/catalog_system/pub/products/search?fq=alternateIds_Ean:7892509150347",
        "https://shop.samsung.com/br/api/catalog_system/pub/products/search/samsung-galaxy-book6-pro-16-touch-amoled-2x-ultra-x7-358h-32gb-1tb-ssd-intel-arc-b390/p"
    )

    private const val CHROME_UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

    private val GENERAL_CREDIT_NETWORKS = setOf(
        "visa", "mastercard", "american express", "amex", "elo", "hipercard", "diners"
    )

    // Precompiled regexes
    private val QNC_COUPONS_JSON_RE = Regex("""var\s+allCouponsData\s*=\s*(\{.*?\});?\s*</script>""", RegexOption.DOT_MATCHES_ALL)
    private val QNC_UPDATED_RE = Regex("""(?i)[ÚU]ltima\s+atualiza[çc][ãa]o[^<\n]{0,60}""")
    private val QNC_STORE_TITLE_RE = Regex("""(?i)title="Ver na loja ([^"]+)"""")
    private val QNC_STORE_CLASS_RE = Regex("""(?i)class="store\s+([a-z0-9_-]+)"""")
    private val QNC_PRICE_RE = Regex("""(?i)lowest-price.*?R\$\s*</small>\s*([\d.,]+)|lowest-price.*?R\$\s*([\d.,]+)""", RegexOption.DOT_MATCHES_ALL)
    private val QNC_COUPON_RE = Regex("""(?i)class="[^"]*coupon-code[^"]*"[^>]*>([^<]+)<""")
    private val QNC_INST_RE = Regex("""(?i)has-installments.*?<b>(\d+)\s*x</b>\s*de\s*R\$\s*<b>([\d.,]+)</b>""", RegexOption.DOT_MATCHES_ALL)
    private val QNC_CTA_HREF_RE = Regex("""(?i)<div\s+class="cta"[^>]*>.*?href="([^"]+)"""", RegexOption.DOT_MATCHES_ALL)

    private val SCRIPT_TAG_RE = Regex("""<script[^>]*>.*?</script>""", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE))
    private val BENCH_STORE_RE = Regex("""^[^>]*>([^<]+)</span>""")
    private val BENCH_CASH_RE = Regex("""(?i)R\$\s*([\d.,]+)\s*(?:à\s*vista|no\s*pix)""")
    private val BENCH_INST_RE = Regex("""(?i)ou\s+R\$\s*([\d.,]+)\s+em\s+(\d+)\s*x\s+de\s+R\$\s*([\d.,]+)""")
    private val BENCH_HREF_RE = Regex("""(?i)<a[^>]*href="(https?://[^"]+)"[^>]*>.*?ACESSAR""", RegexOption.DOT_MATCHES_ALL)
    private val BENCH_COUPON_RE = Regex("""(?i)cupom[:\s]+([A-Z0-9_-]{3,24})""")
    private val BENCH_CASHBACK_RE = Regex("""(?i)(\d+(?:[.,]\d+)?)\s*%\s*(?:de\s*)?cashback""")

    private val NEXT_DATA_RE = Regex("""<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>""", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE))
    private val JSON_LD_RE = Regex("""<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>""", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE))
    private val BOLETANDO_VERIFIED_RE = Regex("""(?i)Pre[çc]o\s+verificado\s+em\s+\d{2}/\d{2}/\d{4}""")

    fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(16, TimeUnit.SECONDS)
        .callTimeout(22, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private fun fetchUrl(client: OkHttpClient, url: String, acceptJson: Boolean = false): Pair<Int, String> {
        val req = Request.Builder()
            .url(url)
            .header("User-Agent", CHROME_UA)
            .header("Accept", if (acceptJson) "application/json, text/plain, */*" else "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
            .header("Accept-Language", "pt-BR,pt;q=0.9,en-US;q=0.8")
            .build()
        client.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            return resp.code to body
        }
    }

    suspend fun runLiveCheck(
        client: OkHttpClient,
        targetCeilingBrl: Double = PriceUtils.DEFAULT_TARGET_CEILING_BRL,
        historicalLowEffectiveBrl: Double = PriceUtils.DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL
    ): LiveCheckReport = coroutineScope {
        val safeCeiling = if (targetCeilingBrl > 0.0) targetCeilingBrl else PriceUtils.DEFAULT_TARGET_CEILING_BRL
        val safeLow = if (historicalLowEffectiveBrl > 0.0) historicalLowEffectiveBrl else PriceUtils.DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL

        val tasks = listOf(
            async(Dispatchers.IO) { checkQnc(client, safeCeiling) },
            async(Dispatchers.IO) { checkBenchPromos(client, safeCeiling) },
            async(Dispatchers.IO) { checkSamsungVtex(client, safeCeiling) },
            async(Dispatchers.IO) { checkInterShop(client, safeCeiling) },
            async(Dispatchers.IO) { checkBoletando(client, safeCeiling) }
        )
        val results = tasks.awaitAll()
        aggregateLiveReport(results, safeCeiling, safeLow)
    }

    private fun checkQnc(client: OkHttpClient, ceiling: Double): LiveSourceResult {
        val t0 = System.currentTimeMillis()
        return try {
            val (code, html) = fetchUrl(client, QNC_URL)
            val elapsed = System.currentTimeMillis() - t0
            if (code == 403 || code == 429) {
                return LiveSourceResult("qnc", "Qual Notebook Comprar", QNC_URL, "Bloqueado", code, elapsed, null, "Bloqueio HTTP $code", emptyList())
            }
            if (code !in 200..299) {
                return LiveSourceResult("qnc", "Qual Notebook Comprar", QNC_URL, "Erro", code, elapsed, null, "HTTP $code", emptyList())
            }
            val (offers, updated) = parseQncHtml(html, ceiling)
            LiveSourceResult(
                sourceId = "qnc",
                sourceName = "Qual Notebook Comprar",
                sourceUrl = QNC_URL,
                status = if (offers.isNotEmpty()) "OK" else "Indisponível",
                httpStatus = code,
                elapsedMs = elapsed,
                lastUpdatedText = updated,
                message = if (offers.isNotEmpty()) "${offers.size} oferta(s) extraída(s)" else "Nenhuma oferta ativa encontrada",
                offers = offers
            )
        } catch (e: Exception) {
            LiveSourceResult("qnc", "Qual Notebook Comprar", QNC_URL, "Erro", null, System.currentTimeMillis() - t0, null, e.message ?: "Erro de rede", emptyList())
        }
    }

    private fun checkBenchPromos(client: OkHttpClient, ceiling: Double): LiveSourceResult {
        val t0 = System.currentTimeMillis()
        return try {
            val (code, html) = fetchUrl(client, BENCH_URL)
            val elapsed = System.currentTimeMillis() - t0
            if (code == 403 || code == 429) {
                return LiveSourceResult("bench", "Bench Promos", BENCH_URL, "Bloqueado", code, elapsed, null, "Bloqueio HTTP $code", emptyList())
            }
            if (code !in 200..299) {
                return LiveSourceResult("bench", "Bench Promos", BENCH_URL, "Erro", code, elapsed, null, "HTTP $code", emptyList())
            }
            val offers = parseBenchPromosHtml(html, ceiling)
            val inStockCount = offers.count { it.inStock }
            LiveSourceResult(
                sourceId = "bench",
                sourceName = "Bench Promos",
                sourceUrl = BENCH_URL,
                status = if (inStockCount > 0) "OK" else "Indisponível",
                httpStatus = code,
                elapsedMs = elapsed,
                lastUpdatedText = null,
                message = if (inStockCount > 0) "$inStockCount oferta(s) em estoque" else "Sem estoque listado",
                offers = offers
            )
        } catch (e: Exception) {
            LiveSourceResult("bench", "Bench Promos", BENCH_URL, "Erro", null, System.currentTimeMillis() - t0, null, e.message ?: "Erro de rede", emptyList())
        }
    }

    private fun checkSamsungVtex(client: OkHttpClient, ceiling: Double): LiveSourceResult {
        val t0 = System.currentTimeMillis()
        var lastCode: Int? = null
        var lastErr = "Produto não encontrado"
        for (ep in SAMSUNG_VTEX_ENDPOINTS) {
            try {
                val (code, body) = fetchUrl(client, ep, acceptJson = true)
                lastCode = code
                if (code in 200..299 && body.trimStart().startsWith("[")) {
                    val offers = parseSamsungVtexJson(body, ceiling)
                    if (offers.isNotEmpty()) {
                        val elapsed = System.currentTimeMillis() - t0
                        val hasStock = offers.any { it.inStock }
                        return LiveSourceResult(
                            sourceId = "samsung",
                            sourceName = "Samsung Shop VTEX",
                            sourceUrl = SAMSUNG_PRODUCT_URL,
                            status = if (hasStock) "OK" else "Indisponível",
                            httpStatus = code,
                            elapsedMs = elapsed,
                            lastUpdatedText = "API oficial em tempo real",
                            message = if (hasStock) "Estoque oficial confirmado" else "Sem estoque na API VTEX",
                            offers = offers
                        )
                    }
                } else {
                    lastErr = "HTTP $code"
                }
            } catch (e: Exception) {
                lastErr = e.message ?: "Erro de rede"
            }
        }
        val status = if (lastCode == 403 || lastCode == 429) "Bloqueado" else if (lastCode in 200..299) "Indisponível" else "Erro"
        return LiveSourceResult("samsung", "Samsung Shop VTEX", SAMSUNG_PRODUCT_URL, status, lastCode, System.currentTimeMillis() - t0, null, lastErr, emptyList())
    }

    private fun checkInterShop(client: OkHttpClient, ceiling: Double): LiveSourceResult {
        val t0 = System.currentTimeMillis()
        return try {
            val (code, html) = fetchUrl(client, INTER_SHOP_URL)
            val elapsed = System.currentTimeMillis() - t0
            if (code == 403 || code == 429) {
                return LiveSourceResult("inter", "Inter Shop", INTER_SHOP_URL, "Bloqueado", code, elapsed, null, "Bloqueio HTTP $code", emptyList())
            }
            if (code !in 200..299) {
                return LiveSourceResult("inter", "Inter Shop", INTER_SHOP_URL, "Erro", code, elapsed, null, "HTTP $code", emptyList())
            }
            val offers = parseInterShopHtml(html, ceiling)
            val hasStock = offers.any { it.inStock }
            val cbNote = offers.firstOrNull()?.let { "${it.cashbackPct}% cashback" }
            LiveSourceResult(
                sourceId = "inter",
                sourceName = "Inter Shop",
                sourceUrl = INTER_SHOP_URL,
                status = if (hasStock) "OK" else "Indisponível",
                httpStatus = code,
                elapsedMs = elapsed,
                lastUpdatedText = cbNote,
                message = if (hasStock) "Preço e cashback ao vivo ($cbNote)" else "SKU indisponível no Inter Shop",
                offers = offers
            )
        } catch (e: Exception) {
            LiveSourceResult("inter", "Inter Shop", INTER_SHOP_URL, "Erro", null, System.currentTimeMillis() - t0, null, e.message ?: "Erro de rede", emptyList())
        }
    }

    private fun checkBoletando(client: OkHttpClient, ceiling: Double): LiveSourceResult {
        val t0 = System.currentTimeMillis()
        return try {
            val (code, html) = fetchUrl(client, BOLETANDO_URL)
            val elapsed = System.currentTimeMillis() - t0
            if (code == 403 || code == 429) {
                return LiveSourceResult("boletando", "Boletando", BOLETANDO_URL, "Bloqueado", code, elapsed, null, "Bloqueio HTTP $code", emptyList())
            }
            if (code !in 200..299) {
                return LiveSourceResult("boletando", "Boletando", BOLETANDO_URL, "Erro", code, elapsed, null, "HTTP $code", emptyList())
            }
            val (offers, verifiedText) = parseBoletandoHtml(html, ceiling)
            val hasStock = offers.any { it.inStock }
            LiveSourceResult(
                sourceId = "boletando",
                sourceName = "Boletando",
                sourceUrl = BOLETANDO_URL,
                status = if (hasStock) "OK" else "Indisponível",
                httpStatus = code,
                elapsedMs = elapsed,
                lastUpdatedText = verifiedText,
                message = if (hasStock) verifiedText ?: "Oferta JSON-LD confirmada" else "Nenhuma oferta em estoque",
                offers = offers
            )
        } catch (e: Exception) {
            LiveSourceResult("boletando", "Boletando", BOLETANDO_URL, "Erro", null, System.currentTimeMillis() - t0, null, e.message ?: "Erro de rede", emptyList())
        }
    }

    // =========================================================================
    // Pure Deterministic Parsers (100% JVM Unit Testable)
    // =========================================================================

    fun parseQncHtml(html: String, ceiling: Double): Pair<List<LiveOffer>, String?> {
        val updatedText = QNC_UPDATED_RE.find(html)?.value?.let(PriceUtils::stripHtmlToText)

        // Parse optional allCouponsData map keyed by "#coupon-..."
        val couponsMap = mutableMapOf<String, JSONObject>()
        val couponsJsonMatch = QNC_COUPONS_JSON_RE.find(html)
        if (couponsJsonMatch != null) {
            try {
                val obj = JSONObject(couponsJsonMatch.groupValues[1])
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = obj.optJSONObject(k)
                    if (v != null) couponsMap[k] = v
                }
            } catch (_: Exception) {
                // ignore malformed script JSON
            }
        }

        val offers = mutableListOf<LiveOffer>()
        val usedCouponKeys = mutableSetOf<String>()
        val listIdx = html.indexOf("all-prices-list")
        if (listIdx >= 0) {
            val endIdx = html.indexOf("<!-- /.all-prices-list", listIdx).let {
                if (it > listIdx) it else min(html.length, listIdx + 20000)
            }
            val section = html.substring(listIdx, endIdx)
            val blocks = section.split("<div class=\"all-prices-item")
            for (block in blocks.drop(1)) {
                val ctaHref = QNC_CTA_HREF_RE.find(block)?.groupValues?.get(1)?.trim()
                val couponEntry = if (ctaHref != null && ctaHref.startsWith("#")) {
                    couponsMap[ctaHref]?.also { usedCouponKeys.add(ctaHref) }
                } else null

                val rawStore = couponEntry?.optString("storeName")?.takeIf { it.isNotBlank() }
                    ?: QNC_STORE_TITLE_RE.find(block)?.groupValues?.get(1)
                    ?: QNC_STORE_CLASS_RE.find(block)?.groupValues?.get(1)
                    ?: continue
                val store = PriceUtils.normalizeStoreName(rawStore)

                val priceMatch = QNC_PRICE_RE.find(block)
                val cardPriceStr = priceMatch?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
                    ?: priceMatch?.groupValues?.get(2)?.takeIf { it.isNotBlank() }
                val cashPrice = PriceUtils.parseBrlPrice(couponEntry?.optString("lowestPrice"))
                    ?: PriceUtils.parseBrlPrice(cardPriceStr)
                    ?: continue
                if (!PriceUtils.isSanePrice(cashPrice)) continue

                val normalPrice = PriceUtils.parseBrlPrice(couponEntry?.optString("lowestPriceWithoutDiscounts"))
                    ?.takeIf { PriceUtils.isSanePrice(it) }

                val coupon = couponEntry?.optString("couponCode")?.takeIf { it.isNotBlank() }
                    ?: QNC_COUPON_RE.find(block)?.groupValues?.get(1)?.trim()?.takeIf { it.isNotBlank() }

                val instMatch = QNC_INST_RE.find(block)
                var instCount: Int? = null
                var instTotal: Double? = null
                var instDetail: String? = null
                if (instMatch != null) {
                    val n = instMatch.groupValues[1].toIntOrNull()
                    val perVal = PriceUtils.parseBrlPrice(instMatch.groupValues[2])
                    if (n != null && n > 1 && perVal != null && perVal > 0.0) {
                        val computed = PriceUtils.round2(n * perVal)
                        if (PriceUtils.isSanePrice(computed)) {
                            instCount = n
                            // If computed differs only slightly due to QNC rounding centavos away from cashPrice when no discount, keep sane total
                            instTotal = if (kotlin.math.abs(computed - cashPrice) <= n.toDouble()) cashPrice else computed
                            instDetail = "${n}x s/ juros de ${PriceUtils.formatBrl(perVal)}"
                        }
                    }
                }

                val rawUrl = couponEntry?.optString("affiliateUrl")?.takeIf { it.isNotBlank() }
                    ?: ctaHref?.takeIf { !it.startsWith("#") }
                val url = PriceUtils.unwrapAffiliateUrl(rawUrl, QNC_URL)

                val summaryParts = mutableListOf<String>()
                summaryParts.add(
                    if (coupon != null) "À vista/Pix c/ cupom $coupon" else "À vista/Pix via QNC"
                )
                if (normalPrice != null && normalPrice > cashPrice + 1.0) {
                    summaryParts.add("sem cupom: ${PriceUtils.formatBrl(normalPrice)}")
                }
                if (instDetail != null) {
                    summaryParts.add("ou $instDetail")
                }

                val inZone = cashPrice <= ceiling + 1e-6 || (instTotal != null && instTotal <= ceiling + 1e-6)
                offers.add(
                    LiveOffer(
                        source = "Qual Notebook Comprar",
                        corroboratedBy = listOf("Qual Notebook Comprar"),
                        store = store,
                        title = PriceUtils.PRODUCT_NAME,
                        sku = PriceUtils.TARGET_SKU,
                        priceCashBrl = cashPrice,
                        priceEffectiveBrl = cashPrice,
                        priceListBrl = normalPrice,
                        priceInstallmentBrl = instTotal,
                        installmentsMax = instCount,
                        installmentDetail = instDetail,
                        coupon = coupon,
                        cashbackPct = 0.0,
                        cashbackBrl = 0.0,
                        paymentSummary = summaryParts.joinToString(" · "),
                        url = url,
                        inStock = true,
                        inBuyZone = inZone
                    )
                )
            }
        }

        // Emit any unconsumed allCouponsData entries (e.g., pages without .all-prices-list or extra modal coupons)
        for ((key, entry) in couponsMap) {
            if (key in usedCouponKeys) continue
            val store = PriceUtils.normalizeStoreName(entry.optString("storeName"))
            val cash = PriceUtils.parseBrlPrice(entry.optString("lowestPrice")) ?: continue
            if (!PriceUtils.isSanePrice(cash)) continue
            val normal = PriceUtils.parseBrlPrice(entry.optString("lowestPriceWithoutDiscounts"))
                ?.takeIf { PriceUtils.isSanePrice(it) }
            val coupon = entry.optString("couponCode").takeIf { it.isNotBlank() }
            val url = PriceUtils.unwrapAffiliateUrl(entry.optString("affiliateUrl"), QNC_URL)
            offers.add(
                LiveOffer(
                    source = "Qual Notebook Comprar",
                    corroboratedBy = listOf("Qual Notebook Comprar"),
                    store = store,
                    title = PriceUtils.PRODUCT_NAME,
                    sku = PriceUtils.TARGET_SKU,
                    priceCashBrl = cash,
                    priceEffectiveBrl = cash,
                    priceListBrl = normal,
                    priceInstallmentBrl = null,
                    installmentsMax = null,
                    installmentDetail = null,
                    coupon = coupon,
                    cashbackPct = 0.0,
                    cashbackBrl = 0.0,
                    paymentSummary = if (coupon != null) "À vista c/ cupom $coupon" else "À vista via QNC",
                    url = url,
                    inStock = true,
                    inBuyZone = cash <= ceiling + 1e-6
                )
            )
        }

        return offers to updatedText
    }

    fun parseBenchPromosHtml(html: String, ceiling: Double): List<LiveOffer> {
        val rendered = SCRIPT_TAG_RE.replace(html, "")
        val chunks = rendered.split("text-sm font-semibold text-muted-foreground")
        if (chunks.size <= 1) return emptyList()

        val offers = mutableListOf<LiveOffer>()
        val seenKeys = mutableSetOf<String>()

        for (rawChunk in chunks.drop(1)) {
            val specIdx = rawChunk.indexOf("Ficha técnica", ignoreCase = true)
            val bound = if (specIdx in 1..3600) specIdx else min(rawChunk.length, 3600)
            val chunk = rawChunk.substring(0, bound)
            val storeRaw = BENCH_STORE_RE.find(chunk)?.groupValues?.get(1)?.trim() ?: continue
            val store = PriceUtils.normalizeStoreName(storeRaw)
            val plain = PriceUtils.stripHtmlToText(chunk)

            val isOutOfStock = plain.contains("Indisponível", ignoreCase = true) ||
                plain.contains("Esgotado", ignoreCase = true)
            if (isOutOfStock) {
                continue
            }

            val cashPrice = BENCH_CASH_RE.find(plain)?.groupValues?.get(1)?.let(PriceUtils::parseBrlPrice)
                ?.takeIf(PriceUtils::isSanePrice)

            val instMatch = BENCH_INST_RE.find(plain)
            var instTotal: Double? = null
            var instCount: Int? = null
            var instDetail: String? = null
            if (instMatch != null) {
                val tot = PriceUtils.parseBrlPrice(instMatch.groupValues[1])
                val n = instMatch.groupValues[2].toIntOrNull()
                val per = PriceUtils.parseBrlPrice(instMatch.groupValues[3])
                if (tot != null && PriceUtils.isSanePrice(tot) && n != null && n > 1 && per != null) {
                    instTotal = tot
                    instCount = n
                    instDetail = "${n}x s/ juros de ${PriceUtils.formatBrl(per)}"
                }
            }

            if (cashPrice == null && instTotal == null) continue

            val coupon = BENCH_COUPON_RE.find(plain)?.groupValues?.get(1)?.trim()
            val cbPct = BENCH_CASHBACK_RE.find(plain)?.groupValues?.get(1)?.replace(',', '.')?.toDoubleOrNull() ?: 0.0
            val baseCash = cashPrice ?: instTotal!!
            val cbBrl = if (cbPct > 0.0) PriceUtils.round2(baseCash * cbPct / 100.0) else 0.0
            val effective = PriceUtils.round2(baseCash - cbBrl)
            if (!PriceUtils.isSanePrice(effective)) continue

            val rawHref = BENCH_HREF_RE.find(chunk)?.groupValues?.get(1)
            val url = PriceUtils.unwrapAffiliateUrl(rawHref, BENCH_URL)

            val dedupKey = "$store|$effective|$instTotal|$instCount"
            if (!seenKeys.add(dedupKey)) continue

            val summaryParts = mutableListOf<String>()
            if (cashPrice != null) summaryParts.add("À vista ${PriceUtils.formatBrl(cashPrice)}")
            if (instDetail != null) summaryParts.add(instDetail)
            if (coupon != null) summaryParts.add("Cupom $coupon")
            if (cbPct > 0.0) summaryParts.add("${cbPct}% cashback")

            val inZone = effective <= ceiling + 1e-6 || (instTotal != null && instTotal <= ceiling + 1e-6)
            offers.add(
                LiveOffer(
                    source = "Bench Promos",
                    corroboratedBy = listOf("Bench Promos"),
                    store = store,
                    title = PriceUtils.PRODUCT_NAME,
                    sku = PriceUtils.TARGET_SKU,
                    priceCashBrl = cashPrice,
                    priceEffectiveBrl = effective,
                    priceListBrl = instTotal,
                    priceInstallmentBrl = instTotal,
                    installmentsMax = instCount,
                    installmentDetail = instDetail,
                    coupon = coupon,
                    cashbackPct = cbPct,
                    cashbackBrl = cbBrl,
                    paymentSummary = summaryParts.joinToString(" · "),
                    url = url,
                    inStock = true,
                    inBuyZone = inZone
                )
            )
        }

        return offers
    }

    fun parseSamsungVtexJson(jsonBody: String, ceiling: Double): List<LiveOffer> {
        val arr = try {
            JSONArray(jsonBody)
        } catch (_: Exception) {
            return emptyList()
        }

        val offers = mutableListOf<LiveOffer>()
        for (pIdx in 0 until arr.length()) {
            val product = arr.optJSONObject(pIdx) ?: continue
            val productName = product.optString("productName", PriceUtils.PRODUCT_NAME)
            val productLink = product.optString("link").takeIf { it.startsWith("https://") } ?: SAMSUNG_PRODUCT_URL
            val items = product.optJSONArray("items") ?: continue

            for (iIdx in 0 until items.length()) {
                val item = items.optJSONObject(iIdx) ?: continue
                val itemName = item.optString("nameComplete", item.optString("name", productName))
                val ean = item.optString("ean")
                var refId: String? = null
                val refIds = item.optJSONArray("referenceId")
                if (refIds != null) {
                    for (r in 0 until refIds.length()) {
                        val v = refIds.optJSONObject(r)?.optString("Value")
                        if (!v.isNullOrBlank()) {
                            refId = v
                            break
                        }
                    }
                }
                if (!PriceUtils.matchesTargetModel(itemName, refId, ean)) continue

                val sellers = item.optJSONArray("sellers") ?: continue
                // Prefer an available seller rather than breaking early on OOS sellers[0]
                var chosenOffer: JSONObject? = null
                var chosenInStock = false
                for (sIdx in 0 until sellers.length()) {
                    val co = sellers.optJSONObject(sIdx)?.optJSONObject("commertialOffer") ?: continue
                    val avail = co.optInt("AvailableQuantity", 0) > 0
                    val price = co.optDouble("Price", 0.0)
                    if (avail && PriceUtils.isSanePrice(price)) {
                        chosenOffer = co
                        chosenInStock = true
                        break
                    }
                    if (chosenOffer == null && PriceUtils.isSanePrice(price)) {
                        chosenOffer = co
                        chosenInStock = avail
                    }
                }
                val co = chosenOffer ?: continue
                val listPrice = co.optDouble("ListPrice", co.optDouble("Price", 0.0)).let(PriceUtils::round2)
                val basePrice = co.optDouble("Price", listPrice).let(PriceUtils::round2)
                if (!PriceUtils.isSanePrice(basePrice)) continue

                var pixPrice: Double? = null
                var bestGeneralInstN = 0
                var bestGeneralInstVal = 0.0
                var bestGeneralInstTotal = 0.0
                var fallbackInstN = 0
                var fallbackInstVal = 0.0
                var fallbackInstTotal = 0.0

                val installments = co.optJSONArray("Installments")
                if (installments != null) {
                    for (k in 0 until installments.length()) {
                        val inst = installments.optJSONObject(k) ?: continue
                        val sysName = inst.optString("PaymentSystemName", "").lowercase()
                        val groupName = inst.optString("PaymentSystemGroupName", "").lowercase()
                        val num = inst.optInt("NumberOfInstallments", 0)
                        val interest = inst.optDouble("InterestRate", 0.0)
                        val totalVal = inst.optDouble("TotalValuePlusInterestRate", inst.optDouble("Value", 0.0) * num)
                        val perVal = inst.optDouble("Value", 0.0)

                        if (sysName.contains("pix") && num == 1 && PriceUtils.isSanePrice(totalVal)) {
                            if (pixPrice == null || totalVal < pixPrice) {
                                pixPrice = PriceUtils.round2(totalVal)
                            }
                        }

                        if (interest == 0.0 && num > 1 && PriceUtils.isSanePrice(totalVal) && perVal > 0.0) {
                            val isGeneralNetwork = GENERAL_CREDIT_NETWORKS.any { sysName.contains(it) }
                            val isCreditCardGroup = groupName.contains("credit")
                            if (isGeneralNetwork) {
                                if (num > bestGeneralInstN) {
                                    bestGeneralInstN = num
                                    bestGeneralInstVal = PriceUtils.round2(perVal)
                                    bestGeneralInstTotal = PriceUtils.round2(totalVal)
                                }
                            } else if (isCreditCardGroup && num > fallbackInstN) {
                                fallbackInstN = num
                                fallbackInstVal = PriceUtils.round2(perVal)
                                fallbackInstTotal = PriceUtils.round2(totalVal)
                            }
                        }
                    }
                }

                val instN = if (bestGeneralInstN > 0) bestGeneralInstN else fallbackInstN.takeIf { it > 0 }
                val instVal = if (bestGeneralInstN > 0) bestGeneralInstVal else fallbackInstVal
                val instTotal = if (bestGeneralInstN > 0) bestGeneralInstTotal else fallbackInstTotal.takeIf { it > 0.0 }

                val cashPrice = pixPrice ?: basePrice
                val instDetail = if (instN != null && instVal > 0.0) {
                    "${instN}x s/ juros de ${PriceUtils.formatBrl(instVal)}"
                } else null

                val summary = buildString {
                    append("Pix/à vista ${PriceUtils.formatBrl(cashPrice)}")
                    if (instDetail != null) append(" · ou $instDetail")
                    if (!chosenInStock) append(" (sem estoque)")
                }

                val inZone = chosenInStock && (cashPrice <= ceiling + 1e-6 || (instTotal != null && instTotal <= ceiling + 1e-6))
                offers.add(
                    LiveOffer(
                        source = "Samsung Shop VTEX",
                        corroboratedBy = listOf("Samsung Shop VTEX"),
                        store = "Samsung Shop Brasil",
                        title = itemName,
                        sku = refId ?: PriceUtils.TARGET_SKU,
                        priceCashBrl = cashPrice,
                        priceEffectiveBrl = cashPrice,
                        priceListBrl = listPrice,
                        priceInstallmentBrl = instTotal ?: basePrice,
                        installmentsMax = instN,
                        installmentDetail = instDetail,
                        coupon = null,
                        cashbackPct = 0.0,
                        cashbackBrl = 0.0,
                        paymentSummary = summary,
                        url = productLink,
                        inStock = chosenInStock,
                        inBuyZone = inZone
                    )
                )
            }
        }
        return offers
    }

    fun parseInterShopHtml(html: String, ceiling: Double): List<LiveOffer> {
        val nextMatch = NEXT_DATA_RE.find(html) ?: return emptyList()
        val root = try {
            JSONObject(nextMatch.groupValues[1])
        } catch (_: Exception) {
            return emptyList()
        }
        val prod = root.optJSONObject("props")
            ?.optJSONObject("pageProps")
            ?.optJSONObject("productDetailsRes") ?: return emptyList()

        val prodName = prod.optString("name", prod.optString("title", PriceUtils.PRODUCT_NAME))
        val skus = prod.optJSONArray("skus") ?: return emptyList()
        if (skus.length() == 0) return emptyList()

        val offers = mutableListOf<LiveOffer>()
        for (idx in 0 until skus.length()) {
            val sku = skus.optJSONObject(idx) ?: continue
            val title = sku.optString("fullName", sku.optString("name", prodName))
            if (!PriceUtils.matchesTargetModel("$prodName $title")) continue

            val directPrice = sku.optDouble("priceValue", Double.NaN)
                .takeIf { PriceUtils.isSanePrice(it) }
                ?.let(PriceUtils::round2)
                ?: continue
            val cbPct = sku.optDouble("fullCashbackPercentageValue", 0.0)
                .takeIf { it.isFinite() && it >= 0.0 && it <= 50.0 }
                ?.let(PriceUtils::round2)
                ?: 0.0
            val rawCbBrl = sku.optDouble("fullCashbackValue", Double.NaN)
            val cbBrl = if (rawCbBrl.isFinite() && rawCbBrl >= 0.0 && rawCbBrl < directPrice) {
                PriceUtils.round2(rawCbBrl)
            } else {
                PriceUtils.round2(directPrice * cbPct / 100.0)
            }
            val rawEffective = sku.optDouble("fullLiquidPriceValue", Double.NaN)
            val effectivePrice = if (rawEffective.isFinite() && PriceUtils.isSanePrice(rawEffective) && rawEffective <= directPrice + 0.01) {
                PriceUtils.round2(rawEffective)
            } else {
                PriceUtils.round2(directPrice - cbBrl)
            }
            if (!PriceUtils.isSanePrice(effectivePrice)) continue

            val inStock = if (sku.has("available") && !sku.isNull("available")) {
                sku.optBoolean("available", true)
            } else {
                true
            }

            val summary = when {
                !inStock -> "Indisponível no Inter Shop"
                cbPct > 0.0 -> "Paga ${PriceUtils.formatBrl(directPrice)} · ${cbPct}% cashback (-${PriceUtils.formatBrl(cbBrl)}) · Efetivo ${PriceUtils.formatBrl(effectivePrice)}"
                else -> "À vista no Inter Shop (${PriceUtils.formatBrl(directPrice)})"
            }

            offers.add(
                LiveOffer(
                    source = "Inter Shop",
                    corroboratedBy = listOf("Inter Shop"),
                    store = "Inter Shop (Parceiro Samsung)",
                    title = title,
                    sku = PriceUtils.TARGET_SKU,
                    priceCashBrl = directPrice,
                    priceEffectiveBrl = effectivePrice,
                    priceListBrl = directPrice,
                    priceInstallmentBrl = null,
                    installmentsMax = null,
                    installmentDetail = null,
                    coupon = null,
                    cashbackPct = cbPct,
                    cashbackBrl = cbBrl,
                    paymentSummary = summary,
                    url = INTER_SHOP_URL,
                    inStock = inStock,
                    inBuyZone = inStock && effectivePrice <= ceiling + 1e-6
                )
            )
            break
        }
        return offers
    }

    fun parseBoletandoHtml(html: String, ceiling: Double): Pair<List<LiveOffer>, String?> {
        val verifiedText = BOLETANDO_VERIFIED_RE.find(html)?.value?.trim()
        val offers = mutableListOf<LiveOffer>()

        for (m in JSON_LD_RE.findAll(html)) {
            val rawJson = m.groupValues[1].trim()
            if (!rawJson.contains("Product")) continue
            val productObj = try {
                val parsed = JSONObject(rawJson)
                if (parsed.optString("@type") == "Product") {
                    parsed
                } else {
                    val graph = parsed.optJSONArray("@graph")
                    var found: JSONObject? = null
                    if (graph != null) {
                        for (i in 0 until graph.length()) {
                            val item = graph.optJSONObject(i)
                            if (item?.optString("@type") == "Product") {
                                found = item
                                break
                            }
                        }
                    }
                    found
                }
            } catch (_: Exception) {
                null
            } ?: continue

            val name = productObj.optString("name", "")
            var modelProp: String? = null
            var eanProp: String? = null
            val props = productObj.optJSONArray("additionalProperty")
            if (props != null) {
                for (i in 0 until props.length()) {
                    val p = props.optJSONObject(i) ?: continue
                    val pName = p.optString("name", "").lowercase()
                    val pVal = p.optString("value", "")
                    if (pName == "modelo" || pName == "sku") modelProp = pVal
                    if (pName == "ean" || pName == "gtin" || pName == "gtin13") eanProp = pVal
                }
            }
            if (!PriceUtils.matchesTargetModel(name, modelProp, eanProp)) continue

            val offerNode = productObj.opt("offers") ?: continue
            val offerObjects = mutableListOf<JSONObject>()
            when (offerNode) {
                is JSONObject -> offerObjects.add(offerNode)
                is JSONArray -> {
                    for (i in 0 until offerNode.length()) {
                        offerNode.optJSONObject(i)?.let(offerObjects::add)
                    }
                }
            }

            for (o in offerObjects) {
                val price = PriceUtils.parseBrlPrice(o.opt("price")?.toString()) ?: continue
                if (!PriceUtils.isSanePrice(price)) continue
                val avail = o.optString("availability", "").lowercase()
                val inStock = !avail.contains("outofstock") &&
                    !avail.contains("discontinued") &&
                    !avail.contains("soldout")
                val sellerRaw = o.optJSONObject("seller")?.optString("name") ?: "Samsung Shop Brasil"
                val store = PriceUtils.normalizeStoreName(sellerRaw)
                val offerUrl = PriceUtils.unwrapAffiliateUrl(o.optString("url"), BOLETANDO_URL)

                offers.add(
                    LiveOffer(
                        source = "Boletando",
                        corroboratedBy = listOf("Boletando"),
                        store = store,
                        title = name.ifBlank { PriceUtils.PRODUCT_NAME },
                        sku = modelProp ?: PriceUtils.TARGET_SKU,
                        priceCashBrl = price,
                        priceEffectiveBrl = price,
                        priceListBrl = null,
                        priceInstallmentBrl = null,
                        installmentsMax = null,
                        installmentDetail = null,
                        coupon = null,
                        cashbackPct = 0.0,
                        cashbackBrl = 0.0,
                        paymentSummary = if (verifiedText != null) "À vista · $verifiedText (Boletando)" else "À vista via Boletando",
                        url = offerUrl,
                        inStock = inStock,
                        inBuyZone = inStock && price <= ceiling + 1e-6
                    )
                )
            }
        }

        return offers to verifiedText
    }

    // =========================================================================
    // Cross-Source Consolidation & Aggregation
    // =========================================================================

    fun consolidateOffers(allOffers: List<LiveOffer>, ceiling: Double): List<LiveOffer> {
        val grouped = linkedMapOf<String, MutableList<LiveOffer>>()
        for (offer in allOffers) {
            val canonical = PriceUtils.normalizeStoreName(offer.store)
            grouped.getOrPut(canonical) { mutableListOf() }.add(offer.copy(store = canonical))
        }

        val consolidated = mutableListOf<LiveOffer>()
        for ((store, items) in grouped) {
            val active = items.filter { it.inStock }.ifEmpty { items }
            val inStock = items.any { it.inStock }

            val bestEffOffer = active.minByOrNull { it.priceEffectiveBrl ?: it.priceCashBrl ?: Double.MAX_VALUE }
                ?: active.first()
            val bestInstOffer = active
                .filter { it.priceInstallmentBrl != null }
                .minByOrNull { it.priceInstallmentBrl!! }

            val effPrice = bestEffOffer.priceEffectiveBrl ?: bestEffOffer.priceCashBrl
            val cashPrice = bestEffOffer.priceCashBrl ?: effPrice
            val listPrice = active.mapNotNull { it.priceListBrl }.maxOrNull()
            val instPrice = bestInstOffer?.priceInstallmentBrl
            val instMax = bestInstOffer?.installmentsMax
            val instDetail = bestInstOffer?.installmentDetail
            val coupon = bestEffOffer.coupon ?: active.firstNotNullOfOrNull { it.coupon }
            val cashbackPct = bestEffOffer.cashbackPct
            val cashbackBrl = bestEffOffer.cashbackBrl
            val sources = items.map { it.source }.distinct()

            // Prefer direct retailer URL over aggregator redirect when available
            val preferredUrl = active
                .firstOrNull { !it.url.contains("quenotebookcomprar.com") && !it.url.contains("benchpromos.com") && !it.url.contains("boletando.com/ir/") }
                ?.url ?: bestEffOffer.url

            val summaryParts = mutableListOf<String>()
            if (effPrice != null) {
                when {
                    cashbackPct > 0.0 -> summaryParts.add("Efetivo ${PriceUtils.formatBrl(effPrice)} (${cashbackPct}% cashback)")
                    coupon != null -> summaryParts.add("À vista ${PriceUtils.formatBrl(effPrice)} c/ cupom $coupon")
                    else -> summaryParts.add("À vista ${PriceUtils.formatBrl(effPrice)}")
                }
            }
            if (instDetail != null) {
                summaryParts.add("ou $instDetail")
            }

            val inZone = inStock && (
                (effPrice != null && effPrice <= ceiling + 1e-6) ||
                    (instPrice != null && instPrice <= ceiling + 1e-6)
                )

            consolidated.add(
                LiveOffer(
                    source = bestEffOffer.source,
                    corroboratedBy = sources,
                    store = store,
                    title = bestEffOffer.title,
                    sku = bestEffOffer.sku ?: PriceUtils.TARGET_SKU,
                    priceCashBrl = cashPrice,
                    priceEffectiveBrl = effPrice,
                    priceListBrl = listPrice,
                    priceInstallmentBrl = instPrice,
                    installmentsMax = instMax,
                    installmentDetail = instDetail,
                    coupon = coupon,
                    cashbackPct = cashbackPct,
                    cashbackBrl = cashbackBrl,
                    paymentSummary = summaryParts.joinToString(" · "),
                    url = preferredUrl,
                    inStock = inStock,
                    inBuyZone = inZone
                )
            )
        }

        return consolidated.sortedWith(
            compareByDescending<LiveOffer> { it.inStock }
                .thenBy { offer ->
                    val a = offer.priceEffectiveBrl ?: Double.MAX_VALUE
                    val b = offer.priceInstallmentBrl ?: Double.MAX_VALUE
                    min(a, b)
                }
        )
    }

    fun aggregateLiveReport(
        sources: List<LiveSourceResult>,
        targetCeilingBrl: Double,
        historicalLowEffectiveBrl: Double
    ): LiveCheckReport {
        val allOffers = sources.flatMap { it.offers }
        val consolidated = consolidateOffers(allOffers, targetCeilingBrl)
        val inStockOffers = consolidated.filter { it.inStock }

        val bestCashOffer = inStockOffers
            .filter { it.priceCashBrl != null }
            .minByOrNull { it.priceCashBrl!! }
        val bestEffOffer = inStockOffers
            .filter { it.priceEffectiveBrl != null }
            .minByOrNull { it.priceEffectiveBrl!! }
        val bestInstOffer = inStockOffers
            .filter { it.priceInstallmentBrl != null }
            .minByOrNull { it.priceInstallmentBrl!! }

        val effPrice = bestEffOffer?.priceEffectiveBrl
        val instPrice = bestInstOffer?.priceInstallmentBrl
        val effInZone = effPrice != null && effPrice <= targetCeilingBrl + 1e-6
        val instInZone = instPrice != null && instPrice <= targetCeilingBrl + 1e-6
        val inZone = effInZone || instInZone
        val trigger = when {
            effInZone && instInZone -> "both"
            effInZone -> "effective"
            instInZone -> "installment"
            else -> null
        }

        val bestForZone = listOfNotNull(effPrice, instPrice).minOrNull()
        val zoneEval = bestForZone?.let { PriceUtils.computeBuyZone(it, targetCeilingBrl) }

        return LiveCheckReport(
            checkedAtIso = PriceUtils.nowBrtIso(),
            targetCeilingBrl = targetCeilingBrl,
            historicalLowEffectiveBrl = historicalLowEffectiveBrl,
            sourcesOk = sources.count { it.status == "OK" },
            sourcesTotal = sources.size,
            storesCount = inStockOffers.size,
            bestCashBrl = bestCashOffer?.priceCashBrl,
            bestEffectiveBrl = effPrice,
            bestCashStore = bestCashOffer?.store,
            bestEffectiveStore = bestEffOffer?.store,
            bestEffectiveCoupon = bestEffOffer?.coupon,
            bestEffectiveCashbackPct = bestEffOffer?.cashbackPct?.takeIf { it > 0.0 },
            bestInstallmentBrl = instPrice,
            bestInstallmentStore = bestInstOffer?.store,
            bestInstallmentDetail = bestInstOffer?.installmentDetail,
            inBuyZone = inZone,
            buyZoneTrigger = trigger,
            gapToCeilingBrl = zoneEval?.gapBrl,
            gapToCeilingPct = zoneEval?.gapPct,
            sources = sources,
            consolidatedOffers = consolidated,
            allOffers = allOffers.sortedWith(
                compareByDescending<LiveOffer> { it.inStock }
                    .thenBy { it.priceEffectiveBrl ?: it.priceInstallmentBrl ?: Double.MAX_VALUE }
            )
        )
    }
}
