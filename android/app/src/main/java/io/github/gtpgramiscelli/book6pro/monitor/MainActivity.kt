package io.github.gtpgramiscelli.book6pro.monitor

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var webView: WebView
    private lateinit var repository: CloudRepository
    private val httpClient by lazy { LivePriceChecker.defaultHttpClient() }
    private val uiScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        runOnUiThread {
            webView.evaluateJavascript("window.__book6OnPermissionUpdated && window.__book6OnPermissionUpdated();", null)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_main)

        repository = CloudRepository(this, httpClient)
        NotificationHelper.ensureChannels(this)
        BuyZoneWorker.scheduleOrCancel(this, repository.getSettings())

        swipeRefresh = findViewById(R.id.swipe_refresh)
        webView = findViewById(R.id.webview)

        // Match initial system bars to saved theme immediately to avoid launch flash
        applySystemBars(resolveInitialTheme(repository.getSettings().theme))

        // Apply safe-area padding around SwipeRefreshLayout and consume insets so WebView does not double-pad
        ViewCompat.setOnApplyWindowInsetsListener(swipeRefresh) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        swipeRefresh.setColorSchemeColors(Color.parseColor("#2563EB"), Color.parseColor("#059669"))
        swipeRefresh.setOnRefreshListener {
            webView.evaluateJavascript("window.__book6OnPullRefresh && window.__book6OnPullRefresh();", null)
        }
        // Only enable pull-to-refresh when WebView is scrolled at the very top
        swipeRefresh.setOnChildScrollUpCallback { _, _ -> webView.scrollY > 0 }

        // AssetsPathHandler strips the registered prefix ("/assets/"), resolving "/assets/www/index.html" -> "assets/www/index.html"
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = false
            builtInZoomControls = false
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url.toString()
                if (url.startsWith("https://appassets.androidplatform.net/")) {
                    return false
                }
                if (url.startsWith("https://") || url.startsWith("http://")) {
                    openStoreOrBrowser(url)
                    return true
                }
                return true
            }
        }

        webView.addJavascriptInterface(AndroidBridge(), "Book6Android")
        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){ return window.__book6OnBackPressed ? window.__book6OnBackPressed() : false; })()"
                ) { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        isEnabled = true
                    }
                }
            }
        })
    }

    override fun onDestroy() {
        uiScope.cancel()
        webView.removeJavascriptInterface("Book6Android")
        webView.destroy()
        super.onDestroy()
    }

    private fun resolveJs(reqId: String, jsonPayload: String) {
        val quoted = JSONObject.quote(jsonPayload)
        runOnUiThread {
            webView.evaluateJavascript("window.__book6Resolve(${JSONObject.quote(reqId)}, $quoted);", null)
        }
    }

    private fun rejectJs(reqId: String, message: String) {
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__book6Reject(${JSONObject.quote(reqId)}, ${JSONObject.quote(message)});",
                null
            )
        }
    }

    private fun resolveInitialTheme(choice: String): String {
        return when (choice) {
            "light" -> "light"
            "dark" -> "dark"
            else -> {
                val nightMask = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
                if (nightMask == Configuration.UI_MODE_NIGHT_YES) "dark" else "light"
            }
        }
    }

    private fun applySystemBars(effectiveTheme: String) {
        val isLight = effectiveTheme == "light"
        val bg = if (isLight) Color.parseColor("#F5F6F8") else Color.parseColor("#090C11")
        @Suppress("DEPRECATION")
        window.statusBarColor = bg
        @Suppress("DEPRECATION")
        window.navigationBarColor = bg
        swipeRefresh.setBackgroundColor(bg)
        webView.setBackgroundColor(bg)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = isLight
        controller.isAppearanceLightNavigationBars = isLight
    }

    private fun openStoreOrBrowser(url: String) {
        val uri = Uri.parse(url)
        // Prefer installed retailer apps (Mercado Livre, Magalu, Amazon, Inter) via ACTION_VIEW,
        // falling back seamlessly to Chrome Custom Tabs.
        val isStoreDeepLink = listOf("mercadolivre.com", "meli.la", "magazineluiza.com", "amazon.com.br", "shopping.inter.co")
            .any { url.contains(it, ignoreCase = true) }

        if (isStoreDeepLink) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, uri))
                return
            } catch (_: Exception) {
                // fall through to Custom Tabs
            }
        }

        try {
            CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
                .launchUrl(this, uri)
        } catch (_: Exception) {
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
        }
    }

    inner class AndroidBridge {

        @JavascriptInterface
        fun fetchCloudDataAsync(reqId: String) {
            uiScope.launch {
                try {
                    val bundle = repository.fetchCloudBundle()
                    // Evaluate background Buy Zone alert on fresh cloud sync too
                    val settings = repository.getSettings()
                    val latestStatus = bundle.optJSONObject("latest_status")
                    if (settings.notifyBuyZone && latestStatus != null) {
                        val alert = NotificationHelper.evaluateCloudBuyZoneAlert(
                            latestStatus,
                            repository.getLastNotifiedKey()
                        )
                        if (alert != null && NotificationHelper.postBuyZoneNotification(this@MainActivity, alert)) {
                            repository.setLastNotifiedKey(alert.dedupKey)
                        }
                    }
                    resolveJs(reqId, bundle.toString())
                } catch (e: Exception) {
                    rejectJs(reqId, e.message ?: "Erro ao sincronizar nuvem")
                }
            }
        }

        @JavascriptInterface
        fun runLiveCheckAsync(reqId: String, targetCeilingBrl: Double, historicalLowBrl: Double) {
            uiScope.launch {
                try {
                    val ceil = if (targetCeilingBrl > 0.0) targetCeilingBrl else PriceUtils.DEFAULT_TARGET_CEILING_BRL
                    val low = if (historicalLowBrl > 0.0) historicalLowBrl else PriceUtils.DEFAULT_HISTORICAL_LOW_EFFECTIVE_BRL
                    val report = LivePriceChecker.runLiveCheck(httpClient, ceil, low)
                    repository.saveLastLiveCheck(report)

                    val settings = repository.getSettings()
                    if (settings.notifyBuyZone) {
                        val alert = NotificationHelper.evaluateLiveBuyZoneAlert(
                            report,
                            repository.getLastNotifiedKey()
                        )
                        if (alert != null && NotificationHelper.postBuyZoneNotification(this@MainActivity, alert)) {
                            repository.setLastNotifiedKey(alert.dedupKey)
                        }
                    }
                    resolveJs(reqId, report.toJson().toString())
                } catch (e: Exception) {
                    rejectJs(reqId, e.message ?: "Erro na checagem ao vivo")
                }
            }
        }

        @JavascriptInterface
        fun checkAppUpdateAsync(reqId: String) {
            uiScope.launch {
                try {
                    val res = repository.checkAppUpdate()
                    resolveJs(reqId, res.toJson().toString())
                } catch (e: Exception) {
                    rejectJs(reqId, e.message ?: "Erro ao verificar atualização")
                }
            }
        }

        @JavascriptInterface
        fun getLastLiveCheckJson(): String? = repository.getLastLiveCheckJson()

        @JavascriptInterface
        fun getSettingsJson(): String = repository.getSettings().toJson().toString()

        @JavascriptInterface
        fun saveSettingsJson(rawJson: String) {
            val saved = repository.saveSettings(AppSettings.fromJson(rawJson))
            BuyZoneWorker.scheduleOrCancel(this@MainActivity, saved)
        }

        @JavascriptInterface
        fun setSystemBarsTheme(effectiveTheme: String) {
            runOnUiThread { applySystemBars(effectiveTheme) }
        }

        @JavascriptInterface
        fun copyToClipboard(text: String) {
            runOnUiThread {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                cm?.setPrimaryClip(ClipData.newPlainText("Cupom Book6 Pro", text))
                val haptic = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    HapticFeedbackConstants.CONFIRM
                } else {
                    HapticFeedbackConstants.KEYBOARD_TAP
                }
                webView.performHapticFeedback(haptic)
            }
        }

        @JavascriptInterface
        fun openExternalUrl(url: String) {
            if (!url.startsWith("https://") && !url.startsWith("http://")) return
            runOnUiThread { openStoreOrBrowser(url) }
        }

        @JavascriptInterface
        fun sendTestNotification(): String = NotificationHelper.sendTestNotification(this@MainActivity)

        @JavascriptInterface
        fun getNotificationPermissionStatus(): String {
            return if (NotificationHelper.hasNotificationPermission(this@MainActivity)) "granted" else "denied"
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                runOnUiThread {
                    notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
        }

        @JavascriptInterface
        fun onPullRefreshComplete() {
            runOnUiThread { swipeRefresh.isRefreshing = false }
        }

        @JavascriptInterface
        fun setPullRefreshEnabled(enabled: Boolean) {
            runOnUiThread { swipeRefresh.isEnabled = enabled }
        }

        @JavascriptInterface
        fun getAppInfoJson(): String = JSONObject().apply {
            put("version", BuildConfig.VERSION_NAME)
            put("version_code", BuildConfig.VERSION_CODE)
            put("platform", "android")
            put("sku", PriceUtils.TARGET_SKU)
            put("repo_url", PriceUtils.REPO_URL)
            put("releases_url", PriceUtils.RELEASES_PAGE_URL)
        }.toString()
    }
}
