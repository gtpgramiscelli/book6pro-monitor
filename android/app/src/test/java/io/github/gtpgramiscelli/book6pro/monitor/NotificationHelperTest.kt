package io.github.gtpgramiscelli.book6pro.monitor

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationHelperTest {

    @Test
    fun cloudAlertTriggersAndDeduplicatesOnInstallmentBuyZone() {
        val status = JSONObject().apply {
            put("latest_audit_status", "OK")
            put("latest_timestamp", "2026-12-15T10:00:00-03:00")
            put("target_ceiling_brl", 9080.17)
            put("best_effective_brl", 9500.0)
            put("best_store", "Samsung Shop Brasil")
            put("best_installment_brl", 8999.0)
            put("best_installment_store", "Mercado Livre (Loja Oficial Samsung)")
            put("best_installment_detail", "10x s/ juros de R$ 899,90")
            put("offers", JSONArray().put(JSONObject().apply {
                put("store", "Mercado Livre (Loja Oficial Samsung)")
                put("url", "https://www.mercadolivre.com.br/p/MLB78224604")
            }))
        }

        val first = NotificationHelper.evaluateCloudBuyZoneAlert(status, null)
        assertNotNull(first)
        assertTrue(first!!.title.contains("Parcelado"))
        assertTrue(first.title.contains("8.999,00"))
        assertTrue(first.body.contains("Mercado Livre"))

        // Same dedup key must not alert again
        val second = NotificationHelper.evaluateCloudBuyZoneAlert(status, first.dedupKey)
        assertNull(second)
    }

    @Test
    fun cloudAlertIgnoresFailedAuditAndAboveCeiling() {
        val failed = JSONObject().apply {
            put("latest_audit_status", "FAILED")
            put("target_ceiling_brl", 9080.17)
            put("best_effective_brl", 8500.0)
        }
        assertNull(NotificationHelper.evaluateCloudBuyZoneAlert(failed, null))

        val above = JSONObject().apply {
            put("latest_audit_status", "OK")
            put("target_ceiling_brl", 9080.17)
            put("best_effective_brl", 10349.0)
            put("best_installment_brl", 10784.0)
        }
        assertNull(NotificationHelper.evaluateCloudBuyZoneAlert(above, null))
    }

    @Test
    fun liveAlertTriggersOnInstallmentAndDeduplicates() {
        val offer = LiveOffer(
            source = "Bench Promos",
            corroboratedBy = listOf("Bench Promos"),
            store = "Mercado Livre (Loja Oficial Samsung)",
            title = PriceUtils.PRODUCT_NAME,
            sku = PriceUtils.TARGET_SKU,
            priceCashBrl = 9400.0,
            priceEffectiveBrl = 9400.0,
            priceListBrl = 8990.0,
            priceInstallmentBrl = 8990.0,
            installmentsMax = 10,
            installmentDetail = "10x s/ juros de R$ 899,00",
            coupon = null,
            cashbackPct = 0.0,
            cashbackBrl = 0.0,
            paymentSummary = "10x s/ juros",
            url = "https://www.mercadolivre.com.br/p/MLB78224604",
            inStock = true,
            inBuyZone = true
        )
        val report = LivePriceChecker.aggregateLiveReport(
            sources = listOf(
                LiveSourceResult("bench", "Bench Promos", LivePriceChecker.BENCH_URL, "OK", 200, 320, null, "1 oferta", listOf(offer))
            ),
            targetCeilingBrl = 9080.17,
            historicalLowEffectiveBrl = 8254.70
        )

        val alert = NotificationHelper.evaluateLiveBuyZoneAlert(report, null)
        assertNotNull(alert)
        assertTrue(alert!!.title.contains("Ao Vivo"))
        assertTrue(alert.title.contains("Parcelado"))
        assertTrue(alert.title.contains("8.990,00"))
        assertNull(NotificationHelper.evaluateLiveBuyZoneAlert(report, alert.dedupKey))
    }
}
