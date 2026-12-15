package io.github.gtpgramiscelli.book6pro.monitor

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

data class BuyZoneAlertPayload(
    val dedupKey: String,
    val title: String,
    val body: String,
    val offerUrl: String?
)

object NotificationHelper {
    const val CHANNEL_BUY_ZONE = "book6pro_buy_zone_alerts"
    private const val NOTIF_ID_BUY_ZONE = 6001
    private const val NOTIF_ID_TEST = 6002

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_BUY_ZONE,
                context.getString(R.string.notif_channel_buyzone_name),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = context.getString(R.string.notif_channel_buyzone_desc)
                enableVibration(true)
            }
            val nm = context.getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(channel)
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
    }

    /**
     * Pure testable Buy Zone notification evaluator from latest_status.json.
     * Accurately handles BOTH effective-price and installment-triggered Buy Zones.
     */
    fun evaluateCloudBuyZoneAlert(
        latestStatus: JSONObject,
        lastNotifiedKey: String?
    ): BuyZoneAlertPayload? {
        val auditStatus = latestStatus.optString("latest_audit_status", "OK").uppercase()
        if (auditStatus == "FAILED") return null

        val ceiling = latestStatus.optDouble("target_ceiling_brl", PriceUtils.DEFAULT_TARGET_CEILING_BRL)
            .takeIf { it.isFinite() && it > 0.0 } ?: PriceUtils.DEFAULT_TARGET_CEILING_BRL

        val bestEff = latestStatus.optDouble("best_effective_brl", Double.NaN).takeIf { it.isFinite() && it > 0.0 }
        val bestInst = latestStatus.optDouble("best_installment_brl", Double.NaN).takeIf { it.isFinite() && it > 0.0 }
        val effInZone = bestEff != null && bestEff <= ceiling + 1e-6
        val instInZone = bestInst != null && bestInst <= ceiling + 1e-6
        if (!effInZone && !instInZone) return null

        val timestamp = latestStatus.optString("offers_timestamp")
            .takeIf { it.isNotBlank() }
            ?: latestStatus.optString("latest_timestamp", "now")

        val useInstallment = instInZone && (!effInZone || (bestInst!! <= bestEff!!))
        val triggerPrice = if (useInstallment) bestInst!! else bestEff!!
        val triggerStore = if (useInstallment) {
            latestStatus.optString("best_installment_store").ifBlank {
                latestStatus.optString("best_store", "Loja verificada")
            }
        } else {
            latestStatus.optString("best_store", "Loja verificada")
        }
        val instDetail = latestStatus.optString("best_installment_detail").takeIf { it.isNotBlank() }

        // Find matching offer URL if available
        var offerUrl: String? = null
        val offers = latestStatus.optJSONArray("offers")
        if (offers != null) {
            for (i in 0 until offers.length()) {
                val o = offers.optJSONObject(i) ?: continue
                if (o.optString("store").equals(triggerStore, ignoreCase = true)) {
                    offerUrl = o.optString("url").takeIf { it.startsWith("https://") }
                    break
                }
            }
            if (offerUrl == null && offers.length() > 0) {
                offerUrl = offers.optJSONObject(0)?.optString("url")?.takeIf { it.startsWith("https://") }
            }
        }

        val dedupKey = "cloud|$timestamp|${PriceUtils.round2(triggerPrice)}|$triggerStore|${if (useInstallment) "inst" else "eff"}"
        if (dedupKey == lastNotifiedKey) return null

        val title = if (useInstallment) {
            "Zona de Compra (Parcelado): ${PriceUtils.formatBrl(triggerPrice)}"
        } else {
            "Zona de Compra: ${PriceUtils.formatBrl(triggerPrice)}"
        }

        val body = buildString {
            append("Galaxy Book6 Pro 16\" em $triggerStore")
            if (useInstallment && instDetail != null) {
                append(" ($instDetail)")
            }
            append(" · Teto +10%: ${PriceUtils.formatBrl(ceiling)}.")
        }

        return BuyZoneAlertPayload(
            dedupKey = dedupKey,
            title = title,
            body = body,
            offerUrl = offerUrl
        )
    }

    /**
     * Pure testable Buy Zone notification evaluator from LiveCheckReport.
     */
    fun evaluateLiveBuyZoneAlert(
        report: LiveCheckReport,
        lastNotifiedKey: String?
    ): BuyZoneAlertPayload? {
        if (!report.inBuyZone) return null
        val useInst = report.buyZoneTrigger == "installment" ||
            (report.bestInstallmentBrl != null && (report.bestEffectiveBrl == null || report.bestInstallmentBrl <= report.bestEffectiveBrl))
        val triggerPrice = if (useInst) report.bestInstallmentBrl else report.bestEffectiveBrl
        if (triggerPrice == null) return null

        val triggerStore = (if (useInst) report.bestInstallmentStore else report.bestEffectiveStore)
            ?: "Loja verificada"
        val offerUrl = report.consolidatedOffers
            .firstOrNull { it.store.equals(triggerStore, ignoreCase = true) }?.url
            ?: report.consolidatedOffers.firstOrNull()?.url

        val dayBucket = report.checkedAtIso.take(13) // YYYY-MM-DDTHH
        val dedupKey = "live|$dayBucket|${PriceUtils.round2(triggerPrice)}|$triggerStore|${if (useInst) "inst" else "eff"}"
        if (dedupKey == lastNotifiedKey) return null

        val title = if (useInst) {
            "Ao Vivo · Zona de Compra (Parcelado): ${PriceUtils.formatBrl(triggerPrice)}"
        } else {
            "Ao Vivo · Zona de Compra: ${PriceUtils.formatBrl(triggerPrice)}"
        }
        val body = buildString {
            append("Galaxy Book6 Pro 16\" em $triggerStore")
            if (useInst && !report.bestInstallmentDetail.isNullOrBlank()) {
                append(" (${report.bestInstallmentDetail})")
            } else if (!report.bestEffectiveCoupon.isNullOrBlank()) {
                append(" · Cupom ${report.bestEffectiveCoupon}")
            }
            append(" · Teto +10%: ${PriceUtils.formatBrl(report.targetCeilingBrl)}.")
        }

        return BuyZoneAlertPayload(dedupKey, title, body, offerUrl)
    }

    fun postBuyZoneNotification(context: Context, payload: BuyZoneAlertPayload): Boolean {
        if (!hasNotificationPermission(context)) return false
        ensureChannels(context)

        val openAppIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val contentPi = PendingIntent.getActivity(
            context,
            101,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val builder = NotificationCompat.Builder(context, CHANNEL_BUY_ZONE)
            .setSmallIcon(R.drawable.ic_stat_monitor)
            .setContentTitle(payload.title)
            .setContentText(payload.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(payload.body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            .setAutoCancel(true)
            .setContentIntent(contentPi)

        if (!payload.offerUrl.isNullOrBlank() && payload.offerUrl.startsWith("https://")) {
            val storeIntent = Intent(Intent.ACTION_VIEW, Uri.parse(payload.offerUrl))
            val storePi = PendingIntent.getActivity(
                context,
                102,
                storeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            builder.addAction(0, "Abrir oferta", storePi)
        }

        return try {
            NotificationManagerCompat.from(context).notify(NOTIF_ID_BUY_ZONE, builder.build())
            true
        } catch (_: SecurityException) {
            false
        }
    }

    fun sendTestNotification(context: Context): String {
        if (!hasNotificationPermission(context)) return "permission_required"
        ensureChannels(context)

        val openAppIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            103,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_BUY_ZONE)
            .setSmallIcon(R.drawable.ic_stat_monitor)
            .setContentTitle("Book6 Pro 16\" Monitor ativo")
            .setContentText("Alertas nativos da Zona de Compra (≤ R$ 9.080,17) estão funcionando corretamente.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        return try {
            NotificationManagerCompat.from(context).notify(NOTIF_ID_TEST, notif)
            "sent"
        } catch (_: SecurityException) {
            "permission_required"
        }
    }
}
