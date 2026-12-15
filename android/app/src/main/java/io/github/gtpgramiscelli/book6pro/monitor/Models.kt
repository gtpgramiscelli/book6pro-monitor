package io.github.gtpgramiscelli.book6pro.monitor

import org.json.JSONArray
import org.json.JSONObject

data class AppSettings(
    val theme: String = "system",
    val notifyBuyZone: Boolean = true,
    val syncIntervalMinutes: Int = 60,
    val lastNotifiedKey: String? = null
) {
    fun sanitized(): AppSettings {
        val safeTheme = if (theme in setOf("system", "light", "dark")) theme else "system"
        val safeInterval = if (syncIntervalMinutes in setOf(0, 30, 60, 120)) syncIntervalMinutes else 60
        return copy(theme = safeTheme, syncIntervalMinutes = safeInterval)
    }

    fun toJson(): JSONObject = JSONObject().apply {
        put("theme", theme)
        put("notify_buy_zone", notifyBuyZone)
        put("sync_interval_minutes", syncIntervalMinutes)
        if (lastNotifiedKey != null) put("last_notified_key", lastNotifiedKey) else put("last_notified_key", JSONObject.NULL)
    }

    companion object {
        fun fromJson(raw: String?): AppSettings {
            if (raw.isNullOrBlank()) return AppSettings()
            return try {
                val obj = JSONObject(raw)
                AppSettings(
                    theme = obj.optString("theme", "system"),
                    notifyBuyZone = obj.optBoolean("notify_buy_zone", true),
                    syncIntervalMinutes = obj.optInt("sync_interval_minutes", 60),
                    lastNotifiedKey = if (obj.isNull("last_notified_key")) null else obj.optString("last_notified_key")
                ).sanitized()
            } catch (_: Exception) {
                AppSettings()
            }
        }
    }
}

data class LiveOffer(
    val source: String,
    val corroboratedBy: List<String>,
    val store: String,
    val title: String,
    val sku: String?,
    val priceCashBrl: Double?,
    val priceEffectiveBrl: Double?,
    val priceListBrl: Double?,
    val priceInstallmentBrl: Double?,
    val installmentsMax: Int?,
    val installmentDetail: String?,
    val coupon: String?,
    val cashbackPct: Double,
    val cashbackBrl: Double,
    val paymentSummary: String,
    val url: String,
    val inStock: Boolean,
    val inBuyZone: Boolean
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("source", source)
        put("corroborated_by", JSONArray(corroboratedBy))
        put("store", store)
        put("title", title)
        put("sku", sku ?: JSONObject.NULL)
        put("price_cash_brl", priceCashBrl ?: JSONObject.NULL)
        put("price_effective_brl", priceEffectiveBrl ?: JSONObject.NULL)
        put("price_list_brl", priceListBrl ?: JSONObject.NULL)
        put("price_installment_brl", priceInstallmentBrl ?: JSONObject.NULL)
        put("installments_max", installmentsMax ?: JSONObject.NULL)
        put("installment_detail", installmentDetail ?: JSONObject.NULL)
        put("coupon", coupon ?: JSONObject.NULL)
        put("cashback_pct", cashbackPct)
        put("cashback_brl", cashbackBrl)
        put("payment_summary", paymentSummary)
        put("url", url)
        put("in_stock", inStock)
        put("in_buy_zone", inBuyZone)
    }
}

data class LiveSourceResult(
    val sourceId: String,
    val sourceName: String,
    val sourceUrl: String,
    val status: String, // "OK" | "Indisponível" | "Bloqueado" | "Erro"
    val httpStatus: Int?,
    val elapsedMs: Long,
    val lastUpdatedText: String?,
    val message: String,
    val offers: List<LiveOffer>
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("source_id", sourceId)
        put("source_name", sourceName)
        put("source_url", sourceUrl)
        put("status", status)
        put("http_status", httpStatus ?: JSONObject.NULL)
        put("elapsed_ms", elapsedMs)
        put("last_updated_text", lastUpdatedText ?: JSONObject.NULL)
        put("message", message)
        put("offers", JSONArray().apply { offers.forEach { put(it.toJson()) } })
    }
}

data class LiveCheckReport(
    val checkedAtIso: String,
    val targetCeilingBrl: Double,
    val historicalLowEffectiveBrl: Double,
    val sourcesOk: Int,
    val sourcesTotal: Int,
    val storesCount: Int,
    val bestCashBrl: Double?,
    val bestEffectiveBrl: Double?,
    val bestCashStore: String?,
    val bestEffectiveStore: String?,
    val bestEffectiveCoupon: String?,
    val bestEffectiveCashbackPct: Double?,
    val bestInstallmentBrl: Double?,
    val bestInstallmentStore: String?,
    val bestInstallmentDetail: String?,
    val inBuyZone: Boolean,
    val buyZoneTrigger: String?, // "effective" | "installment" | "both" | null
    val gapToCeilingBrl: Double?,
    val gapToCeilingPct: Double?,
    val sources: List<LiveSourceResult>,
    val consolidatedOffers: List<LiveOffer>,
    val allOffers: List<LiveOffer>
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("checked_at_iso", checkedAtIso)
        put("target_ceiling_brl", targetCeilingBrl)
        put("historical_low_effective_brl", historicalLowEffectiveBrl)
        put("sources_ok", sourcesOk)
        put("sources_total", sourcesTotal)
        put("stores_count", storesCount)
        put("best_cash_brl", bestCashBrl ?: JSONObject.NULL)
        put("best_effective_brl", bestEffectiveBrl ?: JSONObject.NULL)
        put("best_cash_store", bestCashStore ?: JSONObject.NULL)
        put("best_effective_store", bestEffectiveStore ?: JSONObject.NULL)
        put("best_effective_coupon", bestEffectiveCoupon ?: JSONObject.NULL)
        put("best_effective_cashback_pct", bestEffectiveCashbackPct ?: JSONObject.NULL)
        put("best_installment_brl", bestInstallmentBrl ?: JSONObject.NULL)
        put("best_installment_store", bestInstallmentStore ?: JSONObject.NULL)
        put("best_installment_detail", bestInstallmentDetail ?: JSONObject.NULL)
        put("in_buy_zone", inBuyZone)
        put("buy_zone_trigger", buyZoneTrigger ?: JSONObject.NULL)
        put("gap_to_ceiling_brl", gapToCeilingBrl ?: JSONObject.NULL)
        put("gap_to_ceiling_pct", gapToCeilingPct ?: JSONObject.NULL)
        put("sources", JSONArray().apply { sources.forEach { put(it.toJson()) } })
        put("consolidated_offers", JSONArray().apply { consolidatedOffers.forEach { put(it.toJson()) } })
        put("all_offers", JSONArray().apply { allOffers.forEach { put(it.toJson()) } })
    }
}

data class UpdateCheckResult(
    val currentVersion: String,
    val latestVersion: String?,
    val updateAvailable: Boolean,
    val releaseUrl: String,
    val apkUrl: String?,
    val releaseName: String?,
    val message: String
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("current_version", currentVersion)
        put("latest_version", latestVersion ?: JSONObject.NULL)
        put("update_available", updateAvailable)
        put("release_url", releaseUrl)
        put("apk_url", apkUrl ?: JSONObject.NULL)
        put("release_name", releaseName ?: JSONObject.NULL)
        put("message", message)
    }
}
