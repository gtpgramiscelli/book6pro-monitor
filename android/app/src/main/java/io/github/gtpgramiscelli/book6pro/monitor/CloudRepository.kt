package io.github.gtpgramiscelli.book6pro.monitor

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class CloudRepository(
    private val context: Context,
    private val client: OkHttpClient = LivePriceChecker.defaultHttpClient()
) {
    private val prefs = context.getSharedPreferences("book6pro_monitor_prefs", Context.MODE_PRIVATE)
    private val cacheDir = File(context.filesDir, "cache").apply { mkdirs() }

    companion object {
        private const val KEY_SETTINGS_JSON = "settings_json"
        private const val KEY_LAST_NOTIFIED = "last_notified_key"
        private const val APP_UA = "Book6ProMonitorAndroid/${BuildConfig.VERSION_NAME}"
    }

    fun getSettings(): AppSettings {
        val raw = prefs.getString(KEY_SETTINGS_JSON, null)
        val parsed = AppSettings.fromJson(raw)
        val lastKey = prefs.getString(KEY_LAST_NOTIFIED, parsed.lastNotifiedKey)
        return parsed.copy(lastNotifiedKey = lastKey).sanitized()
    }

    fun saveSettings(settings: AppSettings): AppSettings {
        val clean = settings.sanitized()
        prefs.edit()
            .putString(KEY_SETTINGS_JSON, clean.toJson().toString())
            .apply()
        if (clean.lastNotifiedKey != null) {
            prefs.edit().putString(KEY_LAST_NOTIFIED, clean.lastNotifiedKey).apply()
        }
        return clean
    }

    fun getLastNotifiedKey(): String? = prefs.getString(KEY_LAST_NOTIFIED, null)

    fun setLastNotifiedKey(key: String) {
        prefs.edit().putString(KEY_LAST_NOTIFIED, key).apply()
    }

    fun getLastLiveCheckJson(): String? {
        val f = File(cacheDir, "last_live_check.json")
        return if (f.exists()) runCatching { f.readText(Charsets.UTF_8) }.getOrNull() else null
    }

    fun saveLastLiveCheck(report: LiveCheckReport) {
        runCatching {
            val tmp = File(cacheDir, "last_live_check.json.tmp")
            val dst = File(cacheDir, "last_live_check.json")
            tmp.writeText(report.toJson().toString(), Charsets.UTF_8)
            tmp.renameTo(dst)
        }
    }

    private fun readCachedJson(filename: String): JSONObject? {
        val f = File(cacheDir, filename)
        if (!f.exists()) return null
        return runCatching { JSONObject(f.readText(Charsets.UTF_8)) }.getOrNull()
    }

    private fun writeCachedJson(filename: String, content: String) {
        runCatching {
            val tmp = File(cacheDir, "$filename.tmp")
            val dst = File(cacheDir, filename)
            tmp.writeText(content, Charsets.UTF_8)
            tmp.renameTo(dst)
        }
    }

    private fun fetchCloudFile(filename: String): Pair<JSONObject?, String?> {
        val url = "${PriceUtils.CLOUD_RAW_BASE}/$filename?t=${System.currentTimeMillis()}"
        return try {
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", APP_UA)
                .header("Accept", "application/json, text/plain, */*")
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return null to "HTTP ${resp.code}"
                }
                val body = resp.body?.string().orEmpty()
                val parsed = JSONObject(body)
                writeCachedJson(filename, body)
                parsed to null
            }
        } catch (e: Exception) {
            null to (e.message ?: "erro de rede")
        }
    }

    suspend fun fetchFreshLatestStatusOnly(): JSONObject? = withContext(Dispatchers.IO) {
        val (fresh, _) = fetchCloudFile("latest_status.json")
        fresh
    }

    suspend fun fetchLatestStatusOnly(): JSONObject? = withContext(Dispatchers.IO) {
        val (fresh, _) = fetchCloudFile("latest_status.json")
        fresh ?: readCachedJson("latest_status.json")
    }

    suspend fun fetchCloudBundle(): JSONObject = coroutineScope {
        val lsTask = async(Dispatchers.IO) { fetchCloudFile("latest_status.json") }
        val phTask = async(Dispatchers.IO) { fetchCloudFile("price_history.json") }
        val wsTask = async(Dispatchers.IO) { fetchCloudFile("weekly_summary.json") }

        val (lsFresh, lsErr) = lsTask.await()
        val (phFresh, phErr) = phTask.await()
        val (wsFresh, wsErr) = wsTask.await()

        val warnings = mutableListOf<String>()
        var cloudHits = 0
        var cacheHits = 0

        fun resolve(fresh: JSONObject?, err: String?, filename: String, label: String): JSONObject? {
            if (fresh != null) {
                cloudHits += 1
                return fresh
            }
            val cached = readCachedJson(filename)
            if (cached != null) {
                cacheHits += 1
                warnings.add("$label: usando cache offline ($err).")
                return cached
            }
            warnings.add("$label: indisponível ($err).")
            return null
        }

        val ls = resolve(lsFresh, lsErr, "latest_status.json", "Status atual")
        val ph = resolve(phFresh, phErr, "price_history.json", "Histórico")
        val ws = resolve(wsFresh, wsErr, "weekly_summary.json", "Resumo semanal")

        val sourceMode = when {
            cloudHits == 3 -> "cloud"
            cloudHits > 0 -> "partial"
            cacheHits > 0 -> "cache"
            else -> "empty"
        }

        val syncedAt = PriceUtils.nowBrtIso()
        JSONObject().apply {
            put("latest_status", ls ?: JSONObject.NULL)
            put("price_history", ph ?: JSONObject.NULL)
            put("weekly_summary", ws ?: JSONObject.NULL)
            put("source_mode", sourceMode)
            put("synced_at_iso", syncedAt)
            put("warnings", JSONArray(warnings))
        }
    }

    suspend fun checkAppUpdate(): UpdateCheckResult = withContext(Dispatchers.IO) {
        val current = BuildConfig.VERSION_NAME
        try {
            val req = Request.Builder()
                .url(PriceUtils.RELEASES_LATEST_API)
                .header("User-Agent", APP_UA)
                .header("Accept", "application/vnd.github+json")
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return@withContext UpdateCheckResult(
                        currentVersion = current,
                        latestVersion = null,
                        updateAvailable = false,
                        releaseUrl = PriceUtils.RELEASES_PAGE_URL,
                        apkUrl = null,
                        releaseName = null,
                        message = "Não foi possível consultar GitHub Releases (HTTP ${resp.code})."
                    )
                }
                val json = JSONObject(resp.body?.string().orEmpty())
                val tag = json.optString("tag_name", "").removePrefix("v").removePrefix("V")
                val releaseUrl = json.optString("html_url", PriceUtils.RELEASES_PAGE_URL)
                val releaseName = json.optString("name", "").takeIf { it.isNotBlank() }
                var apkUrl: String? = null
                val assets = json.optJSONArray("assets")
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.optJSONObject(i) ?: continue
                        val name = a.optString("name", "").lowercase()
                        if (name.endsWith(".apk")) {
                            apkUrl = a.optString("browser_download_url", "").takeIf { it.startsWith("https://") }
                            break
                        }
                    }
                }
                val hasUpdate = tag.isNotBlank() && PriceUtils.compareSemver(tag, current) > 0
                UpdateCheckResult(
                    currentVersion = current,
                    latestVersion = tag.takeIf { it.isNotBlank() },
                    updateAvailable = hasUpdate,
                    releaseUrl = releaseUrl,
                    apkUrl = apkUrl,
                    releaseName = releaseName,
                    message = when {
                        hasUpdate && apkUrl != null -> "Nova versão v$tag disponível! Toque abaixo para baixar o APK."
                        hasUpdate -> "Nova versão v$tag publicada no GitHub Releases."
                        else -> "Você já está na versão mais recente (v$current)."
                    }
                )
            }
        } catch (e: Exception) {
            UpdateCheckResult(
                currentVersion = current,
                latestVersion = null,
                updateAvailable = false,
                releaseUrl = PriceUtils.RELEASES_PAGE_URL,
                apkUrl = null,
                releaseName = null,
                message = "Sem conexão para verificar atualizações (${e.message ?: "offline"})."
            )
        }
    }
}
