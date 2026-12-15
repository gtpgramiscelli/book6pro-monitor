package io.github.gtpgramiscelli.book6pro.monitor

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class BuyZoneWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val repo = CloudRepository(applicationContext)
        val settings = repo.getSettings()
        if (!settings.notifyBuyZone || settings.syncIntervalMinutes <= 0) {
            return Result.success()
        }

        val latest = repo.fetchFreshLatestStatusOnly()
            ?: return if (runAttemptCount < 3) Result.retry() else Result.failure()
        val alert = NotificationHelper.evaluateCloudBuyZoneAlert(
            latestStatus = latest,
            lastNotifiedKey = repo.getLastNotifiedKey()
        )
        if (alert != null) {
            val posted = NotificationHelper.postBuyZoneNotification(applicationContext, alert)
            if (posted) {
                repo.setLastNotifiedKey(alert.dedupKey)
            }
        }
        return Result.success()
    }

    companion object {
        private const val UNIQUE_WORK_NAME = "book6pro_buyzone_periodic_check"

        fun scheduleOrCancel(context: Context, settings: AppSettings) {
            val wm = WorkManager.getInstance(context.applicationContext)
            if (!settings.notifyBuyZone || settings.syncIntervalMinutes <= 0) {
                wm.cancelUniqueWork(UNIQUE_WORK_NAME)
                return
            }

            val intervalMins = settings.syncIntervalMinutes.coerceAtLeast(15).toLong()
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val req = PeriodicWorkRequestBuilder<BuyZoneWorker>(intervalMins, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()

            wm.enqueueUniquePeriodicWork(
                UNIQUE_WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                req
            )
        }
    }
}
