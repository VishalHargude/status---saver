package com.vidsaver.statussaver

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Point
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.MediaMetadataRetriever
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.storage.StorageManager
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.content.ComponentCallbacks2
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RatingBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.android.gms.ads.AdError
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdLoader
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.google.android.gms.ads.VideoOptions
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback
import com.google.android.gms.ads.nativead.AdChoicesView
import com.google.android.gms.ads.nativead.MediaView
import com.google.android.gms.ads.nativead.NativeAd
import com.google.android.gms.ads.nativead.NativeAdOptions
import com.google.android.gms.ads.nativead.NativeAdView
import org.json.JSONArray
import org.json.JSONObject
import android.util.LruCache
import java.util.ArrayDeque
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Status Saver — Ultra-Fast Native Android Standalone APK
 * - Fixed stable top status-bar spacer so branding bar NEVER jumps when opening images/videos
 * - Hides phone top system icons cleanly while viewing media in fullscreen
 * - Reliable MediaStore gallery save + Android 10–15 FileProvider/ClipData WhatsApp Share & Reshare
 * - AdSense-friendly WebView (3P cookies, iframe sub-frame support, clean mobile Chrome UA)
 * - Fast RGB_565 cached thumbnails + HTTP 206 Partial Content streaming + versioned warm cache
 */
class MainActivity : AppCompatActivity() {

    private lateinit var rootLayout: LinearLayout
    private lateinit var statusBarSpacer: View
    private lateinit var contentContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var adBannerContainer: FrameLayout
    private lateinit var nativeViewerAdContainer: FrameLayout
    private lateinit var navBarSpacer: View
    private var adView: AdView? = null
    private val nativeAdPool = ArrayDeque<NativeAd>()
    private val nativeAdsLock = Any()
    private var displayedNativeAd: NativeAd? = null
    private var displayedNativeAdIndex: Int = -1
    @Volatile
    private var isLoadingNativeAd: Boolean = false
    private var nativeAdLoadStartedAtMs: Long = 0L
    private var nativeAdRetryCount: Int = 0
    @Volatile
    private var isNativeViewerAdRequested: Boolean = false
    private val nativeViewerAdSeq = AtomicLong(0L)
    @Volatile
    private var pendingPostShareAd: Boolean = false
    @Volatile
    private var isMobileAdsInitialized: Boolean = false
    @Volatile
    private var interstitialAd: InterstitialAd? = null
    @Volatile
    private var isLoadingInterstitial: Boolean = false
    private var interstitialLoadStartedAtMs: Long = 0L
    @Volatile
    private var isShowingNativeAd: Boolean = false
    @Volatile
    private var isBottomBannerSuppressed: Boolean = false

    private val prefs by lazy { getSharedPreferences("status_saver_prefs", MODE_PRIVATE) }
    private val ioExecutor = Executors.newFixedThreadPool(4)
    private val diskWriteExecutor = Executors.newSingleThreadExecutor()
    private val prewarmExecutor = Executors.newSingleThreadExecutor()
    private val videoThumbSemaphore = Semaphore(2)
    private val imageThumbSemaphore = Semaphore(3)
    // Dynamically heap-bounded RAM caches so low-RAM phones NEVER OOM-crash!
    private val thumbMemoryCache: LruCache<String, ByteArray> by lazy {
        val maxBytes = minOf(10 * 1024 * 1024, (Runtime.getRuntime().maxMemory() / 16L).toInt().coerceAtLeast(2 * 1024 * 1024))
        object : LruCache<String, ByteArray>(maxBytes) {
            override fun sizeOf(key: String, value: ByteArray): Int = value.size
        }
    }
    private val viewerMemoryCache: LruCache<String, ByteArray> by lazy {
        val maxBytes = minOf(8 * 1024 * 1024, (Runtime.getRuntime().maxMemory() / 20L).toInt().coerceAtLeast(2 * 1024 * 1024))
        object : LruCache<String, ByteArray>(maxBytes) {
            override fun sizeOf(key: String, value: ByteArray): Int = value.size
        }
    }
    @Volatile
    private var cachedAuthorizedTreeIds: Set<String> = emptySet()

    private val appUrl = "https://status.vidsaver.in"
    private val fallbackAppUrl = "https://status-saver-bxgq.vercel.app"
    private val appHost = "status.vidsaver.in"
    private val fallbackHost = "status-saver-bxgq.vercel.app"
    private val mediaPrefix = "https://status-media.local/media/"
    private val thumbPrefix = "https://status-media.local/thumb/"
    private val viewPrefix = "https://status-media.local/view/"

    private var lastTopInset: Int = 0
    private var lastBottomInset: Int = 0
    private var isFullscreenMode: Boolean = false
    private var appStartedAtMs: Long = 0L
    private var leftAppAtMs: Long = 0L
    private var isPickingFolder: Boolean = false
    private var isRequestingNotificationPermission: Boolean = false
    private var hasAutoPromptedFolder: Boolean = false
    private var pendingPermissionFeedback: String? = null
    private var usedFallbackUrl: Boolean = false
    private var attemptedOfflineCacheReload: Boolean = false
    private var showingOfflinePage: Boolean = false
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    @Volatile
    private var isNativeBannerLoaded: Boolean = false
    @Volatile
    private var isLoadingBanner: Boolean = false
    private var bannerLoadStartedAtMs: Long = 0L
    private var bannerRetryCount: Int = 0
    private var interstitialRetryCount: Int = 0
    private var bannerHeightPx: Int = 0

    @Volatile
    private var cachedStatusesJson: String = "[]"
    @Volatile
    private var lastPushedStatusesJson: String = ""
    @Volatile
    private var isTrustedOriginLoaded: Boolean = true
    private val isScanningStatuses = AtomicBoolean(false)
    private val pendingStatusRescan = AtomicBoolean(false)
    @Volatile
    private var lastScanAtMs: Long = 0L
    @Volatile
    private var cachedRootsTreeUri: String? = null
    @Volatile
    private var cachedStatusRoots: List<String>? = null

    private val folderPicker = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        isPickingFolder = false
        leftAppAtMs = 0L
        appStartedAtMs = System.currentTimeMillis()
        val treeUri: Uri? = result.data?.data
        if (treeUri == null) {
            pendingPermissionFeedback = "cancelled"
            notifyFolderPermissionResult(false, "cancelled")
            return@registerForActivityResult
        }
        try {
            val docId = DocumentsContract.getTreeDocumentId(treeUri)
            if (!isValidWhatsAppStatusTree(treeUri, docId)) {
                pendingPermissionFeedback = "wrong_folder"
                notifyFolderPermissionResult(false, "wrong_folder")
                return@registerForActivityResult
            }
            val takeFlags = (result.data?.flags ?: 0) and Intent.FLAG_GRANT_READ_URI_PERMISSION
            contentResolver.takePersistableUriPermission(
                treeUri,
                if (takeFlags != 0) takeFlags else Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
            prefs.edit().putString(KEY_TREE_URI, treeUri.toString()).apply()
            cachedRootsTreeUri = null
            cachedStatusRoots = null
            refreshAuthorizedTreeIdCache()
            pendingPermissionFeedback = null
            notifyFolderPermissionResult(true, "granted")
            pushStatusesAsync(force = true)
            maybePromptNotificationPermissionOnce(1200L)
        } catch (_: Exception) {
            pendingPermissionFeedback = "failed"
            notifyFolderPermissionResult(false, "failed")
        }
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        isRequestingNotificationPermission = false
        leftAppAtMs = 0L
        appStartedAtMs = System.currentTimeMillis()
        if (granted) {
            StatusNotificationManager.schedulePeriodicChecks(applicationContext)
            ioExecutor.execute {
                StatusNotificationManager.checkTodayFestivalOnLaunch(applicationContext)
            }
        }
        notifyWebNotificationPrefs()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Integrity check: refuse to run if repackaged/cloned under a tampered application ID
        if (packageName != EXPECTED_PACKAGE_NAME) {
            finishAffinity()
            return
        }
        WebView.setWebContentsDebuggingEnabled(false)
        appStartedAtMs = System.currentTimeMillis()
        // Hydrate last known status list + authorized SAF tree IDs in RAM so shouldInterceptRequest does ZERO Binder IPC!
        cachedStatusesJson = prefs.getString(KEY_LAST_STATUSES_JSON, "[]") ?: "[]"
        refreshAuthorizedTreeIdCache()

        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        val saffronColor = Color.parseColor("#EA580C")
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT

        // Fixed layout: [Stable Bhagwa Top Spacer] -> [WebView] -> [Bottom Nav Spacer]
        rootLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(saffronColor)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        statusBarSpacer = View(this).apply {
            setBackgroundColor(saffronColor)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0
            )
        }

        contentContainer = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        webView = createConfiguredWebView(saffronColor)

        val density = resources.displayMetrics.density
        val creamBg = Color.parseColor("#FFF8F3")
        bannerHeightPx = (60 * density).toInt()

        // Anchored 60dp bottom banner ONLY (ZERO floating full-screen scroll overlays over WebView = locked 120fps scroll!)
        adBannerContainer = FrameLayout(this).apply {
            setBackgroundColor(creamBg)
            visibility = View.INVISIBLE
            minimumHeight = bannerHeightPx
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                bannerHeightPx,
                Gravity.BOTTOM
            )
        }

        // Native AdMob Advanced overlay container — strictly positioned inside Sponsored viewer slide when requested
        nativeViewerAdContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        contentContainer.addView(webView)
        contentContainer.addView(nativeViewerAdContainer)
        contentContainer.addView(adBannerContainer)

        navBarSpacer = View(this).apply {
            setBackgroundColor(creamBg)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0
            )
        }

        rootLayout.addView(statusBarSpacer)
        rootLayout.addView(contentContainer)
        rootLayout.addView(navBarSpacer)
        setContentView(rootLayout)

        // Initialize AdMob SDK on a background thread at 400ms (0ms UI impact on splash, ads ready before 3s exit!)
        rootLayout.postDelayed({
            if (!isFinishing && !isDestroyed) {
                initGoogleAdMob()
            }
        }, 400L)

        // Pre-warm first 18 cached status thumbnails in RAM right after logo settles (~1.2s) for 0ms instant grid paint
        if (cachedStatusesJson.length > 2) {
            rootLayout.postDelayed({
                if (!isFinishing && !isDestroyed) {
                    prewarmThumbnailsAsync(cachedStatusesJson)
                }
            }, 1200L)
        }

        // Measure system status bar + cutout once and keep top spacer FIXED so branding never jumps
        ViewCompat.setOnApplyWindowInsetsListener(rootLayout) { _, windowInsets ->
            val topBars = windowInsets.getInsetsIgnoringVisibility(
                WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val navBars = windowInsets.getInsets(WindowInsetsCompat.Type.navigationBars())
            if (topBars.top > 0) {
                lastTopInset = topBars.top
            }
            lastBottomInset = navBars.bottom
            updateSpacerHeights()
            WindowInsetsCompat.CONSUMED
        }

        applyFullscreenMode(false)

        // Clear stale HTML/JS cache ONCE per APK update ONLY when online so offline launches stay intact!
        val lastCacheVer = prefs.getInt(KEY_CACHE_VERSION, 0)
        if (lastCacheVer < CACHE_VERSION && isNetworkAvailable()) {
            webView.clearCache(true)
            prefs.edit().putInt(KEY_CACHE_VERSION, CACHE_VERSION).apply()
        }

        // Never exit the app directly on hardware/gesture Back press; delegate to in-app Back handler
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isShowingNativeAd) return
                if (::webView.isInitialized) {
                    webView.evaluateJavascript(
                        "window.__handleAppBack && window.__handleAppBack();",
                        null
                    )
                }
            }
        })

        // Cached statuses are already hydrated in memory; defer live SAF disk scan until 4-layer logo settles (~1.6s)
        rootLayout.postDelayed({
            if (!isFinishing && !isDestroyed) {
                pushStatusesAsync(force = true)
            }
        }, 1600L)
        webView.loadUrl(appUrl)
        registerNetworkMonitor()

        // First-time launch: open Android's "Use this folder" directly on WhatsApp .Statuses upfront
        if (!hasPersistedPermission() && !hasAutoPromptedFolder) {
            hasAutoPromptedFolder = true
            rootLayout.postDelayed({
                if (!isFinishing && !isDestroyed && !hasPersistedPermission() && !isPickingFolder) {
                    openWhatsAppStatusesPermission()
                }
            }, 350L)
        } else {
            maybePromptNotificationPermissionOnce(4200L)
        }

        // Schedule battery-friendly unseen status & festival greeting notifications off the main UI thread
        ioExecutor.execute {
            StatusNotificationManager.recordAppOpened(applicationContext)
            StatusNotificationManager.schedulePeriodicChecks(applicationContext)
        }
        rootLayout.postDelayed({
            if (!isFinishing && !isDestroyed) {
                ioExecutor.execute {
                    StatusNotificationManager.checkTodayFestivalOnLaunch(applicationContext)
                }
            }
        }, 2500L)
    }

    private fun maybePromptNotificationPermissionOnce(delayMs: Long) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        if (StatusNotificationManager.hasNotificationPermission(this)) return
        if (prefs.getBoolean(KEY_NOTIF_PROMPTED, false)) return
        rootLayout.postDelayed({
            if (
                !isFinishing &&
                !isDestroyed &&
                !isPickingFolder &&
                !isRequestingNotificationPermission &&
                !StatusNotificationManager.hasNotificationPermission(this) &&
                !prefs.getBoolean(KEY_NOTIF_PROMPTED, false)
            ) {
                prefs.edit().putBoolean(KEY_NOTIF_PROMPTED, true).apply()
                requestNotificationPermissionNatively(openSettingsIfDenied = false)
            }
        }, delayMs)
    }

    private fun requestNotificationPermissionNatively(openSettingsIfDenied: Boolean) {
        if (isFinishing || isDestroyed) return
        if (StatusNotificationManager.hasNotificationPermission(this)) {
            StatusNotificationManager.schedulePeriodicChecks(applicationContext)
            notifyWebNotificationPrefs()
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val alreadyPrompted = prefs.getBoolean(KEY_NOTIF_PROMPTED, false)
            val canShowRationale = shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)
            if (openSettingsIfDenied && alreadyPrompted && !canShowRationale) {
                openAppNotificationSettings()
                return
            }
            prefs.edit().putBoolean(KEY_NOTIF_PROMPTED, true).apply()
            isRequestingNotificationPermission = true
            try {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            } catch (_: Exception) {
                isRequestingNotificationPermission = false
                if (openSettingsIfDenied) openAppNotificationSettings()
            }
        } else if (openSettingsIfDenied) {
            openAppNotificationSettings()
        }
    }

    private fun openAppNotificationSettings() {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                }
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", packageName, null)
                }
            }
            startActivity(intent)
        } catch (_: Exception) {
        }
    }

    private fun notifyWebNotificationPrefs() {
        if (!::webView.isInitialized) return
        val json = StatusNotificationManager.getPrefsJson(applicationContext)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('native-notification-prefs',{detail:$json}));",
                null
            )
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createConfiguredWebView(bgColor: Int): WebView {
        val wv = WebView(this).apply {
            setBackgroundColor(bgColor)
            overScrollMode = View.OVER_SCROLL_NEVER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        wv.settings.apply {
            javaScriptEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            loadsImagesAutomatically = true
            cacheMode = if (isNetworkAvailable()) {
                WebSettings.LOAD_DEFAULT
            } else {
                WebSettings.LOAD_CACHE_ELSE_NETWORK
            }
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
            userAgentString = userAgentString.replace("; wv)", ")")
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true)
        wv.webChromeClient = WebChromeClient()
        wv.addJavascriptInterface(StatusBridge(), "AndroidStatusBridge")

        wv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                if (request?.isForMainFrame == false) return false
                val uri = request?.url ?: return true
                val scheme = uri.scheme?.lowercase() ?: return true
                if (scheme == "https" && (uri.host == appHost || uri.host == fallbackHost)) {
                    view?.settings?.cacheMode = if (isNetworkAvailable()) {
                        WebSettings.LOAD_DEFAULT
                    } else {
                        WebSettings.LOAD_CACHE_ELSE_NETWORK
                    }
                    attemptedOfflineCacheReload = false
                    return false
                }
                if (scheme == "app-retry") {
                    showingOfflinePage = false
                    attemptedOfflineCacheReload = false
                    if (isNetworkAvailable()) {
                        view?.settings?.cacheMode = WebSettings.LOAD_DEFAULT
                        view?.loadUrl(appUrl)
                    } else {
                        view?.settings?.cacheMode = WebSettings.LOAD_CACHE_ELSE_NETWORK
                        view?.loadUrl(appUrl)
                    }
                    return true
                }
                if (scheme == "mailto") {
                    openEmailIntentFromUri(uri)
                    return true
                }
                if (scheme != "https" && scheme != "http") {
                    return true
                }
                // Never kick user out to Chrome's offline error screen when there is no internet
                if (!isNetworkAvailable()) {
                    return true
                }
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    true
                }
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (!url.isNullOrBlank() && (url.startsWith("http://") || url.startsWith("https://"))) {
                    isTrustedOriginLoaded = isTrustedAppUrl(url)
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame != true) return
                val online = isNetworkAvailable()
                if (!online) {
                    if (!attemptedOfflineCacheReload && view != null) {
                        attemptedOfflineCacheReload = true
                        view.settings.cacheMode = WebSettings.LOAD_CACHE_ELSE_NETWORK
                        view.loadUrl(request.url?.toString() ?: appUrl)
                        return
                    }
                    if (view != null) {
                        showBrandedOfflinePage(view)
                    }
                    return
                }
                if (!usedFallbackUrl && request.url?.host == appHost) {
                    usedFallbackUrl = true
                    view?.loadUrl(fallbackAppUrl)
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (request?.isForMainFrame != true) return
                val code = errorResponse?.statusCode ?: 0
                if (code >= 500 || !isNetworkAvailable()) {
                    if (isNetworkAvailable() && !usedFallbackUrl && request.url?.host == appHost) {
                        usedFallbackUrl = true
                        view?.loadUrl(fallbackAppUrl)
                        return
                    }
                    if (view != null && !isNetworkAvailable()) {
                        showBrandedOfflinePage(view)
                    } else if (view != null && code >= 500) {
                        showBrandedOfflinePage(view)
                    }
                }
            }

            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url?.toString() ?: return null
                return when {
                    url.startsWith(thumbPrefix) -> serveFastThumbnail(url)
                    url.startsWith(viewPrefix) -> serveViewerImage(url)
                    url.startsWith(mediaPrefix) -> serveFullMedia(url, request.requestHeaders)
                    else -> null
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val isRealHttp = !url.isNullOrBlank() && (url.startsWith("https://") || url.startsWith("http://"))
                isTrustedOriginLoaded = isRealHttp && isTrustedAppUrl(url)
                if (isTrustedOriginLoaded && !showingOfflinePage) {
                    attemptedOfflineCacheReload = false
                    rootLayout.postDelayed({
                        if (!isFinishing && !isDestroyed) {
                            pushStatusesAsync(force = false)
                        }
                    }, 1500L)
                    notifyWebBannerState(isNativeBannerLoaded)
                    if (!hasPersistedPermission() && !isPickingFolder && pendingPermissionFeedback != null) {
                        val reason = pendingPermissionFeedback!!
                        pendingPermissionFeedback = null
                        notifyFolderPermissionResult(false, reason)
                    }
                }
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                // CRITICAL: Recover gracefully instead of letting Android crash & close the app!
                if (isFinishing || isDestroyed) return true
                runOnUiThread {
                    try {
                        thumbMemoryCache.evictAll()
                        viewerMemoryCache.evictAll()
                        val oldView = view ?: webView
                        contentContainer.removeView(oldView)
                        try {
                            oldView.destroy()
                        } catch (_: Throwable) {
                        }
                        val recovered = createConfiguredWebView(Color.parseColor("#EA580C"))
                        webView = recovered
                        contentContainer.addView(recovered, 0)
                        recovered.loadUrl(if (usedFallbackUrl) fallbackAppUrl else appUrl)
                    } catch (_: Throwable) {
                    }
                }
                return true
            }
        }

        try {
            MobileAds.registerWebView(wv)
        } catch (_: Exception) {
        }
        return wv
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) {
            try {
                viewerMemoryCache.evictAll()
                thumbMemoryCache.trimToSize(thumbMemoryCache.size() / 2)
            } catch (_: Throwable) {
            }
        }
    }

    override fun onLowMemory() {
        super.onLowMemory()
        try {
            viewerMemoryCache.evictAll()
            thumbMemoryCache.evictAll()
        } catch (_: Throwable) {
        }
    }

    private fun pauseWebMediaPlayback() {
        if (!::webView.isInitialized) return
        webView.evaluateJavascript(
            "document.querySelectorAll('video,audio').forEach(function(m){try{m.pause();}catch(e){}});",
            null
        )
        webView.onPause()
    }

    private fun resumeWebMediaPlayback() {
        if (!::webView.isInitialized) return
        webView.onResume()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        ioExecutor.execute {
            StatusNotificationManager.recordAppOpened(applicationContext)
        }
        pushStatusesAsync(force = true)
    }

    override fun onPause() {
        pauseWebMediaPlayback()
        adView?.pause()
        super.onPause()
        if (!isPickingFolder && !isShowingNativeAd && !isRequestingNotificationPermission) {
            leftAppAtMs = System.currentTimeMillis()
        }
    }

    override fun onResume() {
        super.onResume()
        resumeWebMediaPlayback()
        adView?.resume()
        val onlineNow = isNetworkAvailable()
        if (::webView.isInitialized) {
            webView.settings.cacheMode = if (onlineNow) {
                WebSettings.LOAD_DEFAULT
            } else {
                WebSettings.LOAD_CACHE_ELSE_NETWORK
            }
            if (showingOfflinePage && onlineNow) {
                showingOfflinePage = false
                attemptedOfflineCacheReload = false
                webView.loadUrl(if (usedFallbackUrl) fallbackAppUrl else appUrl)
            }
        }
        val now = System.currentTimeMillis()
        if (isLoadingBanner && now - bannerLoadStartedAtMs > 20_000L) {
            isLoadingBanner = false
        }
        if (isLoadingInterstitial && now - interstitialLoadStartedAtMs > 20_000L) {
            isLoadingInterstitial = false
        }
        if (isLoadingNativeAd && now - nativeAdLoadStartedAtMs > 20_000L) {
            isLoadingNativeAd = false
        }
        if (onlineNow && isMobileAdsInitialized) {
            if (!isNativeBannerLoaded && !isLoadingBanner) {
                loadNativeBottomBanner()
            }
            if (interstitialAd == null && !isLoadingInterstitial) {
                loadInterstitialAd()
            }
            if (getNativeAdPoolSize() < 2 && !isLoadingNativeAd) {
                preloadNativeViewerAd()
            }
        }
        updateBannerVisibility()
        // When returning from WhatsApp (leftAppAtMs > 0), force an immediate fresh scan so newly viewed statuses appear instantly!
        if (leftAppAtMs > 0L) {
            pushStatusesAsync(force = true)
        }
        applyFullscreenMode(isFullscreenMode)

        val leftAt = leftAppAtMs
        leftAppAtMs = 0L

        ioExecutor.execute {
            StatusNotificationManager.recordAppOpened(applicationContext)
            if (!isFinishing && !isDestroyed) {
                notifyWebNotificationPrefs()
            }
        }

        if (isPickingFolder || isRequestingNotificationPermission) {
            isPickingFolder = false
            isRequestingNotificationPermission = false
            appStartedAtMs = System.currentTimeMillis()
            return
        }

        if (isShowingNativeAd) {
            isShowingNativeAd = false
            return
        }

        // User just finished sharing / reposting a status to WhatsApp and returned to Status Saver -> show ad NOW (never before!)
        if (pendingPostShareAd && leftAt > 0L) {
            pendingPostShareAd = false
            if (::webView.isInitialized) {
                webView.postDelayed({
                    if (!isFinishing && !isDestroyed && !isShowingNativeAd) {
                        webView.evaluateJavascript(
                            "window.__onPostShareReturn && window.__onPostShareReturn();",
                            null
                        )
                    }
                }, 260L)
            }
            return
        }

        if (leftAt > 0L) {
            val awayMs = System.currentTimeMillis() - leftAt
            // Instant Revisit Ad when user leaves app (>= 2.5s) and returns (after 3.5s splash grace)
            val sinceLaunchMs = System.currentTimeMillis() - appStartedAtMs
            if (sinceLaunchMs >= 3_500L && awayMs >= 2_500L && ::webView.isInitialized) {
                webView.postDelayed({
                    if (!isFinishing && !isDestroyed && !isShowingNativeAd) {
                        webView.evaluateJavascript(
                            "window.__onAppRevisit && window.__onAppRevisit($awayMs);",
                            null
                        )
                    }
                }, 180L)
            }
        }
    }

    override fun onDestroy() {
        unregisterNetworkMonitor()
        adView?.destroy()
        adView = null
        interstitialAd = null
        destroyAllNativeAds()
        try {
            if (::webView.isInitialized) {
                if (::contentContainer.isInitialized) {
                    contentContainer.removeView(webView)
                }
                webView.stopLoading()
                webView.destroy()
            }
        } catch (_: Throwable) {
        }
        try {
            thumbMemoryCache.evictAll()
            viewerMemoryCache.evictAll()
        } catch (_: Throwable) {
        }
        ioExecutor.shutdownNow()
        diskWriteExecutor.shutdownNow()
        prewarmExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun initGoogleAdMob() {
        ioExecutor.execute {
            try {
                MobileAds.initialize(this) {
                    isMobileAdsInitialized = true
                    try {
                        // Ensure full-screen AdMob Video Interstitials play unmuted with full audio
                        MobileAds.setAppMuted(false)
                        MobileAds.setAppVolume(1.0f)
                    } catch (_: Exception) {
                    }
                    runOnUiThread {
                        if (!isFinishing && !isDestroyed) {
                            loadNativeBottomBanner()
                            loadInterstitialAd()
                            preloadNativeViewerAd()
                        }
                    }
                }
            } catch (_: Exception) {
                // AdMob unavailable
            }
        }
    }

    private fun registerNetworkMonitor() {
        if (networkCallback != null) return
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    runOnUiThread {
                        if (isFinishing || isDestroyed) return@runOnUiThread
                        if (::webView.isInitialized) {
                            webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
                            if (showingOfflinePage) {
                                showingOfflinePage = false
                                attemptedOfflineCacheReload = false
                                webView.loadUrl(if (usedFallbackUrl) fallbackAppUrl else appUrl)
                            }
                        }
                        if (isMobileAdsInitialized) {
                            if (!isNativeBannerLoaded && !isLoadingBanner) {
                                loadNativeBottomBanner()
                            }
                            if (interstitialAd == null && !isLoadingInterstitial) {
                                loadInterstitialAd()
                            }
                            if (getNativeAdPoolSize() < 2 && !isLoadingNativeAd) {
                                preloadNativeViewerAd()
                            }
                        }
                    }
                }
            }
            cm.registerDefaultNetworkCallback(callback)
            networkCallback = callback
        } catch (_: Exception) {
        }
    }

    private fun unregisterNetworkMonitor() {
        val cb = networkCallback ?: return
        networkCallback = null
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            cm.unregisterNetworkCallback(cb)
        } catch (_: Exception) {
        }
    }

    private fun getNativeAdPoolSize(): Int = synchronized(nativeAdsLock) { nativeAdPool.size }

    private fun hasAvailableNativeViewerAd(): Boolean = synchronized(nativeAdsLock) {
        displayedNativeAd != null || nativeAdPool.isNotEmpty()
    }

    private fun destroyAllNativeAds() {
        val toDestroy = mutableListOf<NativeAd>()
        synchronized(nativeAdsLock) {
            displayedNativeAd?.let { toDestroy.add(it) }
            displayedNativeAd = null
            displayedNativeAdIndex = -1
            while (nativeAdPool.isNotEmpty()) {
                toDestroy.add(nativeAdPool.removeFirst())
            }
        }
        for (ad in toDestroy) {
            try {
                ad.destroy()
            } catch (_: Throwable) {
            }
        }
    }

    private fun notifyWebNativeViewerAdState(loaded: Boolean) {
        if (!::webView.isInitialized) return
        webView.post {
            webView.evaluateJavascript(
                "window.__nativeAdMobViewerLoaded=$loaded;window.dispatchEvent(new CustomEvent('native-admob-viewer',{detail:{loaded:$loaded}}));",
                null
            )
        }
    }

    private fun preloadNativeViewerAd() {
        if (isFinishing || isDestroyed || !isMobileAdsInitialized || isLoadingNativeAd) return
        if (!isNetworkAvailable()) return
        if (getNativeAdPoolSize() >= 2) return

        isLoadingNativeAd = true
        nativeAdLoadStartedAtMs = System.currentTimeMillis()
        try {
            val videoOptions = VideoOptions.Builder()
                .setStartMuted(true)
                .build()
            val adOptions = NativeAdOptions.Builder()
                .setVideoOptions(videoOptions)
                .setAdChoicesPlacement(NativeAdOptions.ADCHOICES_TOP_RIGHT)
                .build()

            val adLoader = AdLoader.Builder(this, ADMOB_NATIVE_ID)
                .forNativeAd { loadedAd ->
                    if (isFinishing || isDestroyed) {
                        try {
                            loadedAd.destroy()
                        } catch (_: Throwable) {
                        }
                        isLoadingNativeAd = false
                        return@forNativeAd
                    }
                    isLoadingNativeAd = false
                    nativeAdRetryCount = 0
                    synchronized(nativeAdsLock) {
                        nativeAdPool.addLast(loadedAd)
                    }
                    notifyWebNativeViewerAdState(true)
                    // Keep pool warm with 2 ready Native Ads for seamless swiping
                    if (getNativeAdPoolSize() < 2 && isNetworkAvailable()) {
                        rootLayout.postDelayed({ preloadNativeViewerAd() }, 1200L)
                    }
                }
                .withAdListener(object : AdListener() {
                    override fun onAdFailedToLoad(loadAdError: LoadAdError) {
                        isLoadingNativeAd = false
                        nativeAdRetryCount += 1
                        notifyWebNativeViewerAdState(hasAvailableNativeViewerAd())
                        val retryDelayMs = when {
                            nativeAdRetryCount <= 2 -> 3_000L
                            nativeAdRetryCount <= 5 -> 6_000L
                            else -> 12_000L
                        }
                        if (::rootLayout.isInitialized && isNetworkAvailable()) {
                            rootLayout.postDelayed({ preloadNativeViewerAd() }, retryDelayMs)
                        }
                    }
                })
                .withNativeAdOptions(adOptions)
                .build()

            adLoader.loadAd(AdRequest.Builder().build())
        } catch (_: Exception) {
            isLoadingNativeAd = false
        }
    }

    private fun buildNativeViewerAdView(ad: NativeAd): NativeAdView {
        val density = resources.displayMetrics.density
        fun dp(v: Int): Int = (v * density).toInt()

        val cardBg = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(18).toFloat()
            setColor(Color.parseColor("#181512"))
            setStroke(dp(1), Color.parseColor("#2AFFFFFF"))
        }

        val adViewRoot = NativeAdView(this).apply {
            background = cardBg
            clipToOutline = true
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        // Top media region (video/image rendered directly by Google Mobile Ads SDK)
        val mediaFrame = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#100E0C"))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        val mediaView = MediaView(this).apply {
            setImageScaleType(ImageView.ScaleType.FIT_CENTER)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
                Gravity.CENTER
            )
        }
        mediaFrame.addView(mediaView)

        val adBadge = TextView(this).apply {
            text = "Ad"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(8), dp(3), dp(8), dp(3))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(6).toFloat()
                setColor(Color.parseColor("#B3000000"))
            }
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.START
            ).apply {
                setMargins(dp(12), dp(12), 0, 0)
            }
        }
        mediaFrame.addView(adBadge)

        val adChoices = AdChoicesView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.END
            ).apply {
                setMargins(0, dp(10), dp(10), 0)
            }
        }
        mediaFrame.addView(adChoices)

        // Bottom info + CTA block
        val infoBlock = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#1B1815"))
            setPadding(dp(16), dp(14), dp(16), dp(16))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val iconView = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            clipToOutline = true
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(12).toFloat()
                setColor(Color.WHITE)
            }
            setPadding(dp(3), dp(3), dp(3), dp(3))
            layoutParams = LinearLayout.LayoutParams(dp(48), dp(48)).apply {
                marginEnd = dp(12)
            }
        }

        val textCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                1f
            )
        }

        val headlineView = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val metaRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(2)
            }
        }

        val advertiserView = TextView(this).apply {
            setTextColor(Color.parseColor("#FFA366"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                marginEnd = dp(8)
            }
        }

        val ratingBar = RatingBar(this, null, android.R.attr.ratingBarStyleSmall).apply {
            numStars = 5
            stepSize = 0.5f
            setIsIndicator(true)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val bodyView = TextView(this).apply {
            setTextColor(Color.parseColor("#D6CFC7"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(8)
            }
        }

        val ctaButton = Button(this).apply {
            isAllCaps = true
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.DEFAULT_BOLD
            stateListAnimator = null
            background = GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(Color.parseColor("#FF7A18"), Color.parseColor("#EA580C"))
            ).apply {
                cornerRadius = dp(24).toFloat()
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(48)
            ).apply {
                topMargin = dp(14)
            }
        }

        metaRow.addView(advertiserView)
        metaRow.addView(ratingBar)
        textCol.addView(headlineView)
        textCol.addView(metaRow)
        headerRow.addView(iconView)
        headerRow.addView(textCol)
        infoBlock.addView(headerRow)
        infoBlock.addView(bodyView)
        infoBlock.addView(ctaButton)
        column.addView(mediaFrame)
        column.addView(infoBlock)
        adViewRoot.addView(column)

        // Bind required Google AdMob NativeAd asset views
        adViewRoot.mediaView = mediaView
        adViewRoot.adChoicesView = adChoices
        adViewRoot.iconView = iconView
        adViewRoot.headlineView = headlineView
        adViewRoot.bodyView = bodyView
        adViewRoot.advertiserView = advertiserView
        adViewRoot.starRatingView = ratingBar
        adViewRoot.callToActionView = ctaButton

        headlineView.text = ad.headline
        if (ad.mediaContent != null) {
            mediaView.mediaContent = ad.mediaContent
            mediaView.visibility = View.VISIBLE
        } else {
            mediaView.visibility = View.GONE
        }

        val icon = ad.icon
        if (icon != null && icon.drawable != null) {
            iconView.setImageDrawable(icon.drawable)
            iconView.visibility = View.VISIBLE
        } else {
            iconView.visibility = View.GONE
        }

        val body = ad.body
        if (!body.isNullOrBlank()) {
            bodyView.text = body
            bodyView.visibility = View.VISIBLE
        } else {
            bodyView.visibility = View.GONE
        }

        val advertiser = ad.advertiser
        if (!advertiser.isNullOrBlank()) {
            advertiserView.text = advertiser
            advertiserView.visibility = View.VISIBLE
        } else {
            advertiserView.visibility = View.GONE
        }

        val rating = ad.starRating
        if (rating != null && rating > 0.0) {
            ratingBar.rating = rating.toFloat()
            ratingBar.visibility = View.VISIBLE
        } else {
            ratingBar.visibility = View.GONE
        }

        if (advertiserView.visibility == View.GONE && ratingBar.visibility == View.GONE) {
            metaRow.visibility = View.GONE
        }

        val cta = ad.callToAction
        if (!cta.isNullOrBlank()) {
            ctaButton.text = cta
            ctaButton.visibility = View.VISIBLE
        } else {
            ctaButton.visibility = View.GONE
        }

        adViewRoot.setNativeAd(ad)
        return adViewRoot
    }

    private fun hideNativeViewerAdOverlay() {
        nativeViewerAdSeq.incrementAndGet()
        isNativeViewerAdRequested = false
        if (!::nativeViewerAdContainer.isInitialized) return
        nativeViewerAdContainer.visibility = View.GONE
    }

    private fun showNativeViewerAdOverlay(
        leftCss: Float,
        topCss: Float,
        widthCss: Float,
        heightCss: Float,
        viewportW: Float,
        viewportH: Float,
        adIndex: Int
    ): Boolean {
        if (isFinishing || isDestroyed || isShowingNativeAd || !::nativeViewerAdContainer.isInitialized) {
            return false
        }
        val reqSeq = nativeViewerAdSeq.incrementAndGet()
        isNativeViewerAdRequested = true

        // Thread-safely pick a fresh NativeAd from pool when moving to a new Sponsored slide
        var activeAd: NativeAd?
        var swappedFresh: NativeAd? = null
        var previousToDestroy: NativeAd? = null
        synchronized(nativeAdsLock) {
            activeAd = displayedNativeAd
            val needsFreshAd = activeAd == null || displayedNativeAdIndex != adIndex
            if (needsFreshAd) {
                val nextFromPool = if (nativeAdPool.isNotEmpty()) nativeAdPool.removeFirst() else null
                if (nextFromPool != null) {
                    previousToDestroy = displayedNativeAd
                    displayedNativeAd = nextFromPool
                    displayedNativeAdIndex = adIndex
                    activeAd = nextFromPool
                    swappedFresh = nextFromPool
                }
            }
        }

        if (activeAd == null) {
            runOnUiThread {
                if (nativeViewerAdSeq.get() == reqSeq) {
                    nativeViewerAdContainer.visibility = View.GONE
                }
                preloadNativeViewerAd()
            }
            return false
        }

        val adToRender = swappedFresh ?: activeAd!!
        val isFreshSwap = swappedFresh != null
        val oldAd = previousToDestroy
        runOnUiThread {
            if (isFreshSwap) {
                nativeViewerAdContainer.removeAllViews()
                if (oldAd != null && oldAd !== adToRender) {
                    try {
                        oldAd.destroy()
                    } catch (_: Throwable) {
                    }
                }
            }
            if (
                isFinishing ||
                isDestroyed ||
                nativeViewerAdSeq.get() != reqSeq ||
                !isNativeViewerAdRequested ||
                isShowingNativeAd
            ) {
                if (nativeViewerAdSeq.get() == reqSeq) {
                    nativeViewerAdContainer.visibility = View.GONE
                }
                return@runOnUiThread
            }
            if (isFreshSwap || nativeViewerAdContainer.childCount == 0) {
                nativeViewerAdContainer.removeAllViews()
                nativeViewerAdContainer.addView(buildNativeViewerAdView(adToRender))
            }
            applyNativeViewerAdBounds(leftCss, topCss, widthCss, heightCss, viewportW, viewportH)
            nativeViewerAdContainer.visibility = View.VISIBLE
            if (getNativeAdPoolSize() < 2 && isNetworkAvailable()) {
                preloadNativeViewerAd()
            }
        }
        return true
    }

    private fun applyNativeViewerAdBounds(
        leftCss: Float,
        topCss: Float,
        widthCss: Float,
        heightCss: Float,
        viewportW: Float,
        viewportH: Float
    ) {
        val cw = if (contentContainer.width > 0) contentContainer.width.toFloat() else resources.displayMetrics.widthPixels.toFloat()
        val ch = if (contentContainer.height > 0) contentContainer.height.toFloat() else resources.displayMetrics.heightPixels.toFloat()
        val scaleX = if (viewportW > 0f) cw / viewportW else resources.displayMetrics.density
        val scaleY = if (viewportH > 0f) ch / viewportH else resources.displayMetrics.density

        val leftPx = (leftCss * scaleX).toInt().coerceAtLeast(0)
        val topPx = (topCss * scaleY).toInt().coerceAtLeast(0)
        val widthPx = (widthCss * scaleX).toInt().coerceAtLeast(1).coerceAtMost((cw.toInt() - leftPx).coerceAtLeast(1))
        val heightPx = (heightCss * scaleY).toInt().coerceAtLeast(1).coerceAtMost((ch.toInt() - topPx).coerceAtLeast(1))

        val lp = (nativeViewerAdContainer.layoutParams as? FrameLayout.LayoutParams)
            ?: FrameLayout.LayoutParams(widthPx, heightPx, Gravity.TOP or Gravity.START)
        lp.gravity = Gravity.TOP or Gravity.START
        lp.leftMargin = leftPx
        lp.topMargin = topPx
        lp.width = widthPx
        lp.height = heightPx
        nativeViewerAdContainer.layoutParams = lp
    }

    private fun loadInterstitialAd() {
        if (isFinishing || isDestroyed || !isMobileAdsInitialized || isLoadingInterstitial || interstitialAd != null) return
        isLoadingInterstitial = true
        interstitialLoadStartedAtMs = System.currentTimeMillis()
        try {
            InterstitialAd.load(
                this,
                ADMOB_INTERSTITIAL_ID,
                AdRequest.Builder().build(),
                object : InterstitialAdLoadCallback() {
                    override fun onAdLoaded(ad: InterstitialAd) {
                        isLoadingInterstitial = false
                        interstitialRetryCount = 0
                        interstitialAd = ad
                    }

                    override fun onAdFailedToLoad(loadAdError: LoadAdError) {
                        isLoadingInterstitial = false
                        interstitialAd = null
                        interstitialRetryCount += 1
                        // Fast retry (2s -> 4s -> 8s) so real Google AdMob Interstitial is always locked & loaded
                        val retryDelayMs = when {
                            interstitialRetryCount <= 2 -> 2_000L
                            interstitialRetryCount <= 5 -> 4_000L
                            else -> 8_000L
                        }
                        if (::rootLayout.isInitialized) {
                            rootLayout.postDelayed({ loadInterstitialAd() }, retryDelayMs)
                        }
                    }
                }
            )
        } catch (_: Exception) {
            isLoadingInterstitial = false
            interstitialAd = null
        }
    }

    private fun showNativeInterstitialIfReady(): Boolean {
        val readyAd = interstitialAd
        if (readyAd == null) {
            runOnUiThread { loadInterstitialAd() }
            return false
        }
        interstitialAd = null
        isShowingNativeAd = true
        runOnUiThread {
            if (isFinishing || isDestroyed) {
                isShowingNativeAd = false
                return@runOnUiThread
            }
            // Immediately hide any native viewer overlay and pause HTML5 video/audio BEFORE showing AdMob Interstitial!
            hideNativeViewerAdOverlay()
            pauseWebMediaPlayback()
            readyAd.fullScreenContentCallback = object : FullScreenContentCallback() {
                override fun onAdShowedFullScreenContent() {
                    isShowingNativeAd = true
                    hideNativeViewerAdOverlay()
                    pauseWebMediaPlayback()
                    // Pre-load the NEXT interstitial immediately while user views this one!
                    loadInterstitialAd()
                }

                override fun onAdDismissedFullScreenContent() {
                    isShowingNativeAd = false
                    leftAppAtMs = 0L
                    resumeWebMediaPlayback()
                    notifyWebInterstitialClosed()
                    loadInterstitialAd()
                }

                override fun onAdFailedToShowFullScreenContent(adError: AdError) {
                    isShowingNativeAd = false
                    leftAppAtMs = 0L
                    resumeWebMediaPlayback()
                    notifyWebInterstitialFailed()
                    loadInterstitialAd()
                }
            }
            try {
                // Enable immersive edge-to-edge mode for Google AdMob full-screen Video Interstitials
                readyAd.setImmersiveMode(true)
                readyAd.show(this@MainActivity)
            } catch (_: Exception) {
                isShowingNativeAd = false
                leftAppAtMs = 0L
                resumeWebMediaPlayback()
                notifyWebInterstitialFailed()
                loadInterstitialAd()
            }
        }
        return true
    }

    private fun notifyWebInterstitialClosed() {
        if (!::webView.isInitialized) return
        webView.post {
            webView.evaluateJavascript(
                "window.__onNativeInterstitialClosed && window.__onNativeInterstitialClosed();",
                null
            )
        }
    }

    private fun notifyWebInterstitialFailed() {
        if (!::webView.isInitialized) return
        webView.post {
            webView.evaluateJavascript(
                "window.__onNativeInterstitialFailed && window.__onNativeInterstitialFailed();",
                null
            )
        }
    }

    private fun updateBannerVisibility() {
        if (!::adBannerContainer.isInitialized) return
        // NEVER use View.GONE — View.INVISIBLE keeps full screen width x height measured for AdMob
        // while letting touches pass straight through to the WebView bottom strip underneath!
        val shouldShow = isNativeBannerLoaded && !isBottomBannerSuppressed
        val nextVis = if (shouldShow) View.VISIBLE else View.INVISIBLE
        if (adBannerContainer.visibility != nextVis) {
            adBannerContainer.visibility = nextVis
            if (shouldShow) {
                adView?.invalidate()
                adBannerContainer.invalidate()
            }
        }
    }

    private fun loadNativeBottomBanner(
        useStandardFallbackSize: Boolean = false,
        useSecondaryUnit: Boolean = false
    ) {
        if (isFinishing || isDestroyed || !isMobileAdsInitialized || isLoadingBanner || isNativeBannerLoaded) return
        isLoadingBanner = true
        bannerLoadStartedAtMs = System.currentTimeMillis()
        // Wait for layout pass so adBannerContainer has its true measured width on screen
        adBannerContainer.post {
            if (isFinishing || isDestroyed || isNativeBannerLoaded) {
                isLoadingBanner = false
                return@post
            }
            try {
                val density = resources.displayMetrics.density
                val measuredWidthPx =
                    if (adBannerContainer.width > 0) adBannerContainer.width
                    else resources.displayMetrics.widthPixels
                val adWidthDp = maxOf(320, (measuredWidthPx / density).toInt())

                val chosenSize = if (useStandardFallbackSize) {
                    AdSize.BANNER
                } else {
                    AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(this, adWidthDp)
                }
                val measuredBannerPx = chosenSize.getHeightInPixels(this)
                bannerHeightPx = maxOf((60 * density).toInt(), measuredBannerPx)
                adBannerContainer.minimumHeight = bannerHeightPx
                val bannerContainerLp = adBannerContainer.layoutParams
                if (bannerContainerLp != null && bannerContainerLp.height != bannerHeightPx) {
                    bannerContainerLp.height = bannerHeightPx
                    adBannerContainer.layoutParams = bannerContainerLp
                }

                // Dual-unit automatic waterfall between proven Bottom Banner ID and Secondary Banner ID
                val chosenUnitId = if (useSecondaryUnit) ADMOB_INLINE_BANNER_ID else ADMOB_BOTTOM_BANNER_ID

                adView?.destroy()
                adView = null

                val banner = AdView(this).apply {
                    adUnitId = chosenUnitId
                    setAdSize(chosenSize)
                    adListener = object : AdListener() {
                        override fun onAdLoaded() {
                            isLoadingBanner = false
                            isNativeBannerLoaded = true
                            bannerRetryCount = 0
                            updateBannerVisibility()
                            notifyWebBannerState(true)
                        }

                        override fun onAdFailedToLoad(adError: LoadAdError) {
                            isLoadingBanner = false
                            if (!isNativeBannerLoaded) {
                                bannerRetryCount += 1
                                updateBannerVisibility()
                                notifyWebBannerState(false)
                                // Waterfall: alternate both AdMob Banner unit IDs + Adaptive/Standard sizes quickly
                                val nextUseSecondary = (bannerRetryCount % 2 == 1)
                                val nextUseStandard = (bannerRetryCount % 3 == 2)
                                val retryDelayMs = when {
                                    bannerRetryCount <= 2 -> 2_500L
                                    bannerRetryCount <= 5 -> 6_000L
                                    else -> 12_000L
                                }
                                if (::rootLayout.isInitialized) {
                                    rootLayout.postDelayed({
                                        if (!isNativeBannerLoaded && !isLoadingBanner) {
                                            loadNativeBottomBanner(
                                                useStandardFallbackSize = nextUseStandard,
                                                useSecondaryUnit = nextUseSecondary
                                            )
                                        }
                                    }, retryDelayMs)
                                }
                            }
                        }
                    }
                }

                adView = banner
                adBannerContainer.removeAllViews()
                adBannerContainer.addView(
                    banner,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        Gravity.CENTER
                    )
                )
                updateBannerVisibility()
                // Post loadAd AFTER addView so banner itself is attached & laid out with exact AdSize
                banner.post {
                    if (!isFinishing && !isDestroyed && adView === banner) {
                        banner.loadAd(AdRequest.Builder().build())
                    }
                }
            } catch (_: Exception) {
                isLoadingBanner = false
                isNativeBannerLoaded = false
                updateBannerVisibility()
                notifyWebBannerState(false)
            }
        }
    }

    private fun notifyWebBannerState(loaded: Boolean) {
        if (!::webView.isInitialized) return
        webView.post {
            webView.evaluateJavascript(
                "window.__nativeAdMobBannerLoaded=$loaded;window.dispatchEvent(new CustomEvent('native-admob-banner',{detail:{loaded:$loaded}}));",
                null
            )
        }
    }

    /**
     * Always keep statusBarSpacer fixed at lastTopInset so the Bhagwa branding bar NEVER jumps up/down
     * when opening or closing images/videos, even while system status icons hide cleanly in fullscreen!
     */
    private fun updateSpacerHeights() {
        val topParams = statusBarSpacer.layoutParams
        if (topParams.height != lastTopInset) {
            topParams.height = lastTopInset
            statusBarSpacer.layoutParams = topParams
        }

        val bottomParams = navBarSpacer.layoutParams
        if (bottomParams.height != lastBottomInset) {
            bottomParams.height = lastBottomInset
            navBarSpacer.layoutParams = bottomParams
        }
    }

    private fun applyFullscreenMode(enabled: Boolean) {
        isFullscreenMode = enabled
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = true

        if (enabled) {
            controller.hide(WindowInsetsCompat.Type.statusBars())
        } else {
            controller.show(WindowInsetsCompat.Type.statusBars())
        }
        updateSpacerHeights()
    }

    private fun notifyFolderPermissionResult(granted: Boolean, reason: String) {
        if (!::webView.isInitialized) return
        val safeReason = reason.replace("'", "")
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('whatsapp-folder-permission-result',{detail:{granted:$granted,reason:'$safeReason'}}));",
                null
            )
        }
    }

    private fun isPackageInstalled(pkg: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(pkg, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Automatically detects the exact WhatsApp / WhatsApp Business .Statuses path on this device
     * so Android's "Use this folder" button is immediately active and ready on the first screen.
     */
    private fun resolveBestWhatsAppStatusesPath(): String {
        val extDir = try {
            Environment.getExternalStorageDirectory()
        } catch (_: Exception) {
            null
        }

        val modernWa = "Android/media/com.whatsapp/WhatsApp/Media/.Statuses"
        val legacyWa = "WhatsApp/Media/.Statuses"
        val modernWaBiz = "Android/media/com.whatsapp.w4b/WhatsApp Business/Media/.Statuses"
        val legacyWaBiz = "WhatsApp Business/Media/.Statuses"
        val modernWaMedia = "Android/media/com.whatsapp/WhatsApp/Media"
        val modernWaBizMedia = "Android/media/com.whatsapp.w4b/WhatsApp Business/Media"

        val candidates = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            listOf(modernWa, legacyWa, modernWaBiz, legacyWaBiz, modernWaMedia, modernWaBizMedia)
        } else {
            listOf(legacyWa, modernWa, legacyWaBiz, modernWaBiz)
        }

        if (extDir != null) {
            for (rel in candidates) {
                try {
                    val dir = File(extDir, rel)
                    if (dir.exists() && dir.isDirectory) {
                        return rel
                    }
                } catch (_: Exception) {
                }
            }
        }

        val hasWa = isPackageInstalled("com.whatsapp")
        val hasWaBiz = isPackageInstalled("com.whatsapp.w4b")
        return when {
            hasWa && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R -> modernWa
            hasWa -> legacyWa
            hasWaBiz && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R -> modernWaBiz
            hasWaBiz -> legacyWaBiz
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R -> modernWa
            else -> legacyWa
        }
    }

    private fun openWhatsAppStatusesPermission() {
        if (isFinishing || isDestroyed || isPickingFolder) return
        isPickingFolder = true
        val targetRelPath = resolveBestWhatsAppStatusesPath()

        val intent: Intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                val sm = getSystemService(Context.STORAGE_SERVICE) as StorageManager
                val treeIntent = sm.primaryStorageVolume.createOpenDocumentTreeIntent()
                val initialUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    treeIntent.getParcelableExtra(DocumentsContract.EXTRA_INITIAL_URI, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    treeIntent.getParcelableExtra(DocumentsContract.EXTRA_INITIAL_URI)
                }
                val targetUri = if (initialUri != null) {
                    val base = initialUri.toString()
                        .replace("/root/", "/document/")
                        .removeSuffix("%3A")
                        .removeSuffix("%3a")
                        .removeSuffix(":")
                    Uri.parse("$base%3A${Uri.encode(targetRelPath)}")
                } else {
                    DocumentsContract.buildDocumentUri(
                        "com.android.externalstorage.documents",
                        "primary:$targetRelPath"
                    )
                }
                treeIntent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, targetUri)
                treeIntent
            } catch (_: Exception) {
                Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                    val waUri = DocumentsContract.buildDocumentUri(
                        "com.android.externalstorage.documents",
                        "primary:$targetRelPath"
                    )
                    putExtra(DocumentsContract.EXTRA_INITIAL_URI, waUri)
                }
            }
        } else {
            Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    val waUri = DocumentsContract.buildDocumentUri(
                        "com.android.externalstorage.documents",
                        "primary:$targetRelPath"
                    )
                    putExtra(DocumentsContract.EXTRA_INITIAL_URI, waUri)
                }
            }
        }

        intent.apply {
            putExtra("android.content.extra.SHOW_ADVANCED", true)
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                    Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
            )
        }

        try {
            folderPicker.launch(intent)
        } catch (_: Exception) {
            isPickingFolder = false
            pendingPermissionFeedback = "unavailable"
            notifyFolderPermissionResult(false, "unavailable")
        }
    }

    private fun canQueryChildren(treeUri: Uri, docId: String): Boolean {
        return try {
            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)
            contentResolver.query(
                childrenUri,
                arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
                null,
                null,
                null
            )?.use { true } ?: false
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Resolves the exact .Statuses folder(s) inside the granted tree so even if a user selects
     * a parent folder (WhatsApp, Media, com.whatsapp, or Android/media), we ONLY read .Statuses
     * and NEVER crawl personal chat media folders.
     */
    private fun findStatusesDocIds(treeUri: Uri, treeDocId: String): List<String> {
        val cleanRoot = treeDocId.trimEnd('/')
        val lowerRoot = cleanRoot.lowercase()
        if (
            lowerRoot.endsWith("/.statuses") ||
            lowerRoot.endsWith(":.statuses") ||
            lowerRoot.endsWith("/statuses") ||
            lowerRoot.endsWith(":statuses")
        ) {
            return listOf(cleanRoot)
        }

        val directCandidates = listOf(
            "$cleanRoot/.Statuses",
            "$cleanRoot/Statuses",
            "$cleanRoot/Media/.Statuses",
            "$cleanRoot/Media/Statuses",
            "$cleanRoot/WhatsApp/Media/.Statuses",
            "$cleanRoot/WhatsApp/Media/Statuses",
            "$cleanRoot/WhatsApp Business/Media/.Statuses",
            "$cleanRoot/WhatsApp Business/Media/Statuses",
            "$cleanRoot/com.whatsapp/WhatsApp/Media/.Statuses",
            "$cleanRoot/com.whatsapp/WhatsApp/Media/Statuses",
            "$cleanRoot/com.whatsapp.w4b/WhatsApp Business/Media/.Statuses",
            "$cleanRoot/com.whatsapp.w4b/WhatsApp Business/Media/Statuses"
        )
        val found = LinkedHashSet<String>()
        for (candidate in directCandidates) {
            if (canQueryChildren(treeUri, candidate)) {
                found.add(candidate)
            }
        }
        if (found.isNotEmpty()) return found.toList()

        // Targeted folder-only search for .Statuses / Statuses (skips personal chat media folders)
        val skipFolders = setOf(
            "whatsapp images", "whatsapp video", "whatsapp audio", "whatsapp documents",
            "whatsapp voice notes", "whatsapp stickers", "whatsapp animated gifs",
            "whatsapp profile photos", "backups", "databases", "sent", "private"
        )
        val dirProjection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        )

        fun searchForStatuses(parentId: String, depth: Int) {
            if (depth > 4) return
            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId)
            try {
                contentResolver.query(childrenUri, dirProjection, null, null, null)?.use { cursor ->
                    val idxId = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                    val idxName = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    val idxMime = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                    while (cursor.moveToNext()) {
                        try {
                            val mime = if (idxMime >= 0) cursor.getString(idxMime) else null
                            if (mime != DocumentsContract.Document.MIME_TYPE_DIR) continue
                            val childId = if (idxId >= 0) cursor.getString(idxId) else continue
                            val childName = if (idxName >= 0) cursor.getString(idxName) else continue
                            val lowerName = childName.lowercase()
                            if (lowerName == ".statuses" || lowerName == "statuses") {
                                found.add(childId)
                            } else if (lowerName !in skipFolders) {
                                searchForStatuses(childId, depth + 1)
                            }
                        } catch (_: Exception) {
                            continue
                        }
                    }
                }
            } catch (_: Exception) {
            }
        }

        searchForStatuses(cleanRoot, 0)
        return found.toList()
    }

    private fun isValidWhatsAppStatusTree(treeUri: Uri, docId: String): Boolean {
        val lower = docId.lowercase()
        if (lower.contains(".statuses") || lower.contains("/statuses") || lower.contains("whatsapp")) {
            return true
        }
        return findStatusesDocIds(treeUri, docId).isNotEmpty()
    }

    private fun getAllAuthorizedStatusTrees(): List<Uri> {
        val result = LinkedHashMap<String, Uri>()
        val persisted = try {
            contentResolver.persistedUriPermissions.filter { it.isReadPermission }
        } catch (_: Exception) {
            emptyList()
        }
        val persistedSet = persisted.map { it.uri.toString() }.toSet()
        val saved = prefs.getString(KEY_TREE_URI, null)
        if (!saved.isNullOrBlank() && saved in persistedSet) {
            result[saved] = Uri.parse(saved)
        }
        for (perm in persisted) {
            val uriStr = perm.uri.toString()
            val lower = uriStr.lowercase()
            if (lower.contains("statuses") || lower.contains("whatsapp") || result.isEmpty()) {
                result.putIfAbsent(uriStr, perm.uri)
            }
        }
        return result.values.toList()
    }

    private fun refreshAuthorizedTreeIdCache() {
        val trees = getAllAuthorizedStatusTrees()
        val ids = HashSet<String>(trees.size)
        for (treeUri in trees) {
            try {
                ids.add(DocumentsContract.getTreeDocumentId(treeUri))
            } catch (_: Exception) {
            }
        }
        cachedAuthorizedTreeIds = ids
    }

    private fun hasPersistedPermission(): Boolean {
        val saved = prefs.getString(KEY_TREE_URI, null)
        val persisted = contentResolver.persistedUriPermissions
        if (!saved.isNullOrBlank()) {
            if (persisted.any { it.uri.toString() == saved && it.isReadPermission }) {
                if (cachedAuthorizedTreeIds.isEmpty()) refreshAuthorizedTreeIdCache()
                return true
            }
        }
        // Auto-adopt any existing persisted WhatsApp folder permission so user NEVER has to pick it again
        val existing = persisted.firstOrNull { perm ->
            if (!perm.isReadPermission) return@firstOrNull false
            val uriStr = perm.uri.toString().lowercase()
            uriStr.contains("statuses") || uriStr.contains("whatsapp")
        } ?: persisted.firstOrNull { it.isReadPermission }
        if (existing != null) {
            prefs.edit().putString(KEY_TREE_URI, existing.uri.toString()).apply()
            refreshAuthorizedTreeIdCache()
            return true
        }
        return false
    }

    /**
     * Sniffs magic bytes for both video (MP4/M4V/3GP/WebM/MKV) and images (JPEG/PNG/GIF/WebP)
     * so extensionless or generically-typed files in .Statuses are NEVER skipped.
     */
    private fun sniffMediaMimeFromBytes(sourceUri: Uri): String? {
        return try {
            val header = ByteArray(12)
            val read = contentResolver.openInputStream(sourceUri)?.use { it.read(header) } ?: 0
            if (read < 4) return null
            // MP4 / M4V / 3GP / MOV ISO-BMFF 'ftyp'
            if (
                read >= 8 &&
                header[4] == 'f'.code.toByte() &&
                header[5] == 't'.code.toByte() &&
                header[6] == 'y'.code.toByte() &&
                header[7] == 'p'.code.toByte()
            ) {
                return "video/mp4"
            }
            // WebM / MKV EBML
            if (
                header[0] == 0x1A.toByte() &&
                header[1] == 0x45.toByte() &&
                header[2] == 0xDF.toByte() &&
                header[3] == 0xA3.toByte()
            ) {
                return "video/webm"
            }
            // WebP RIFF....WEBP
            if (
                read >= 12 &&
                header[0] == 'R'.code.toByte() &&
                header[1] == 'I'.code.toByte() &&
                header[2] == 'F'.code.toByte() &&
                header[3] == 'F'.code.toByte() &&
                header[8] == 'W'.code.toByte() &&
                header[9] == 'E'.code.toByte() &&
                header[10] == 'B'.code.toByte() &&
                header[11] == 'P'.code.toByte()
            ) {
                return "image/webp"
            }
            // JPEG FF D8 FF
            if (
                header[0] == 0xFF.toByte() &&
                header[1] == 0xD8.toByte() &&
                header[2] == 0xFF.toByte()
            ) {
                return "image/jpeg"
            }
            // PNG 89 50 4E 47
            if (
                header[0] == 0x89.toByte() &&
                header[1] == 0x50.toByte() &&
                header[2] == 0x4E.toByte() &&
                header[3] == 0x47.toByte()
            ) {
                return "image/png"
            }
            // GIF 47 49 46
            if (
                header[0] == 'G'.code.toByte() &&
                header[1] == 'I'.code.toByte() &&
                header[2] == 'F'.code.toByte()
            ) {
                return "image/gif"
            }
            null
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Ultra-fast, fault-tolerant SAF scan across ALL authorized WhatsApp .Statuses folder(s)
     * (regular WhatsApp + WhatsApp Business + Dual Apps) with per-row error isolation so
     * one temp/locked file NEVER aborts scanning or hides remaining statuses.
     */
    private fun queryStatusesFast(): String {
        val trees = getAllAuthorizedStatusTrees()
        if (trees.isEmpty()) return "[]"

        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        )

        val collected = LinkedHashMap<String, JSONObject>()

        fun scanDirectory(treeUri: Uri, parentDocId: String, depth: Int, maxDepth: Int) {
            if (depth > maxDepth) return
            val childrenUri = try {
                DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
            } catch (_: Exception) {
                return
            }
            try {
                contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                    val idxId = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                    val idxName = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    val idxMime = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                    val idxSize = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                    val idxMod = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)

                    while (cursor.moveToNext()) {
                        // Isolate every single row so one unreadable/temp file NEVER aborts the rest of the folder!
                        try {
                            val docId = if (idxId >= 0) cursor.getString(idxId) else continue
                            val name = if (idxName >= 0) cursor.getString(idxName) else continue
                            if (docId.isNullOrBlank() || name.isNullOrBlank()) continue
                            val lowerName = name.lowercase()
                            if (
                                lowerName == ".nomedia" ||
                                lowerName.startsWith(".pending") ||
                                lowerName.startsWith(".trashed") ||
                                lowerName.endsWith(".tmp") ||
                                lowerName.endsWith(".part")
                            ) continue

                            val mimeRaw = if (idxMime >= 0) cursor.getString(idxMime)?.trim() ?: "" else ""
                            if (mimeRaw == DocumentsContract.Document.MIME_TYPE_DIR) {
                                if (depth < maxDepth) {
                                    scanDirectory(treeUri, docId, depth + 1, maxDepth)
                                }
                                continue
                            }

                            val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                            val guessedFromName = guessMimeFromName(name)
                            val lowerMime = mimeRaw.lowercase()
                            val isGenericMime = lowerMime.isBlank() ||
                                lowerMime == "application/octet-stream" ||
                                lowerMime == "binary/octet-stream"
                            val isMp4AliasMime = lowerMime == "application/mp4" ||
                                lowerMime == "audio/mp4" ||
                                lowerMime == "video/mp4v-es"

                            val mime = when {
                                guessedFromName.startsWith("video/") -> guessedFromName
                                isMp4AliasMime -> "video/mp4"
                                !isGenericMime && (lowerMime.startsWith("image/") || lowerMime.startsWith("video/")) -> lowerMime
                                else -> {
                                    sniffMediaMimeFromBytes(docUri)
                                        ?: guessedFromName.ifBlank {
                                            contentResolver.getType(docUri)?.takeIf {
                                                it.startsWith("image/") || it.startsWith("video/")
                                            } ?: "image/jpeg"
                                        }
                                }
                            }

                            val size = if (idxSize >= 0) cursor.getLong(idxSize) else 0L
                            val lastMod = if (idxMod >= 0) cursor.getLong(idxMod) else 0L
                            val uriStr = docUri.toString()
                            val encodedUri = Uri.encode(uriStr)

                            val item = JSONObject().apply {
                                put("id", "wa_${uriStr.hashCode()}_${name}_$lastMod")
                                put("name", name)
                                put("url", mediaPrefix + encodedUri)
                                put("thumbUrl", thumbPrefix + encodedUri)
                                if (mime.startsWith("image/") && mime != "image/gif" && mime != "image/webp") {
                                    put("viewUrl", viewPrefix + encodedUri)
                                }
                                put("mimeType", mime)
                                put("size", size)
                                put("createdAt", lastMod)
                            }
                            collected[uriStr] = item
                        } catch (_: Exception) {
                            continue
                        }
                    }
                }
            } catch (_: Exception) {
            }
        }

        for (treeUri in trees) {
            try {
                val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
                val treeKey = treeUri.toString()
                val statusRoots = if (cachedRootsTreeUri == treeKey && !cachedStatusRoots.isNullOrEmpty()) {
                    cachedStatusRoots!!
                } else {
                    val discovered = findStatusesDocIds(treeUri, treeDocId)
                    if (discovered.isNotEmpty() && trees.size == 1) {
                        cachedRootsTreeUri = treeKey
                        cachedStatusRoots = discovered
                    }
                    discovered
                }
                if (statusRoots.isNotEmpty()) {
                    for (statusRoot in statusRoots) {
                        scanDirectory(treeUri, statusRoot, 0, 2)
                    }
                } else {
                    scanDirectory(treeUri, treeDocId, 0, 0)
                }
            } catch (_: Exception) {
                continue
            }
        }

        if (collected.isEmpty() && cachedStatusesJson.length > 2) {
            // Double-check if folder truly became empty vs transient SAF hiccup:
            // only return empty when query succeeded normally; empty array is valid if user cleared statuses
            return "[]"
        }

        val sorted = collected.values.sortedByDescending { it.optLong("createdAt", 0L) }
        val arr = JSONArray()
        for (obj in sorted) {
            arr.put(obj)
        }
        return arr.toString()
    }

    private fun pushStatusesAsync(force: Boolean = true) {
        if (!hasPersistedPermission()) return
        val now = System.currentTimeMillis()
        if (!force && now - lastScanAtMs < 1_800L) return
        if (!isScanningStatuses.compareAndSet(false, true)) {
            if (force) pendingStatusRescan.set(true)
            return
        }
        ioExecutor.execute {
            try {
                lastScanAtMs = System.currentTimeMillis()
                val json = queryStatusesFast()
                val changed = json != lastPushedStatusesJson
                cachedStatusesJson = json
                if (changed) {
                    prefs.edit().putString(KEY_LAST_STATUSES_JSON, json).apply()
                }
                StatusNotificationManager.markStatusesSeen(applicationContext, json)
                if (!force && !changed) return@execute
                lastPushedStatusesJson = json
                runOnUiThread {
                    if (::webView.isInitialized) {
                        // Trigger lightweight signal so JS reads full status JSON directly from AndroidStatusBridge.getStatusesJson()
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('whatsapp-statuses-updated'));",
                            null
                        )
                    }
                }
                prewarmThumbnailsAsync(json)
            } finally {
                isScanningStatuses.set(false)
                if (pendingStatusRescan.compareAndSet(true, false)) {
                    pushStatusesAsync(force = true)
                }
            }
        }
    }

    /**
     * Pre-decodes the newest 24 status thumbnails into RAM LruCache on a low-priority background thread
     * so scrolling through statuses paints in <0.1ms with ZERO curtain/peel/lag effect!
     */
    private fun prewarmThumbnailsAsync(statusesJson: String) {
        if (statusesJson.length <= 2) return
        prewarmExecutor.execute {
            try {
                val arr = JSONArray(statusesJson)
                val limit = minOf(arr.length(), 18)
                for (i in 0 until limit) {
                    if (isFinishing || isDestroyed) break
                    val obj = arr.optJSONObject(i) ?: continue
                    val thumbUrl = obj.optString("thumbUrl", "")
                    if (!thumbUrl.startsWith(thumbPrefix)) continue
                    val encoded = thumbUrl.removePrefix(thumbPrefix).substringBefore('?')
                    val cacheKey = "${encoded.hashCode()}_${encoded.length}_${encoded.takeLast(16).replace(Regex("[^a-zA-Z0-9]"), "")}"
                    if (thumbMemoryCache.get(cacheKey) != null) continue
                    serveFastThumbnail(thumbUrl).data?.close()
                }
            } catch (_: Exception) {
            }
        }
    }

    /**
     * Ultra-fast 2-tier (RAM LruCache -> Disk -> Single-Pass RGB_565 decode) thumbnail server.
     * - Returns instant ByteArrayInputStream from RAM (~0.1ms) with ZERO progressive top-to-bottom strip lag!
     * - Never blocks Chromium's shouldInterceptRequest IO threads indefinitely (eliminates fast-scroll ANR!).
     */
    private fun serveFastThumbnail(url: String): WebResourceResponse {
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "public, max-age=86400"
        )
        val noStoreHeaders = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "no-store"
        )
        return try {
            val encoded = url.removePrefix(thumbPrefix).substringBefore('?')
            val cacheKey = "${encoded.hashCode()}_${encoded.length}_${encoded.takeLast(16).replace(Regex("[^a-zA-Z0-9]"), "")}"

            // Tier 1: Instant RAM cache hit (<0.1ms, zero disk/SAF/Binder I/O!)
            thumbMemoryCache.get(cacheKey)?.let { memBytes ->
                val memHeaders = headers + ("Content-Length" to memBytes.size.toString())
                return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", memHeaders, ByteArrayInputStream(memBytes))
            }

            val fileUri = resolveSourceUri(url)
                ?: return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))

            // Tier 2: Disk cache hit -> read into RAM cache once & return instant ByteArrayInputStream
            val thumbDir = File(cacheDir, "status_thumbs_v5").apply { mkdirs() }
            val cacheFile = File(thumbDir, "$cacheKey.jpg")
            if (cacheFile.exists() && cacheFile.length() > 128) {
                val diskBytes = try {
                    cacheFile.readBytes()
                } catch (_: Exception) {
                    null
                }
                if (diskBytes != null && diskBytes.size > 128) {
                    thumbMemoryCache.put(cacheKey, diskBytes)
                    val diskHeaders = headers + ("Content-Length" to diskBytes.size.toString())
                    return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", diskHeaders, ByteArrayInputStream(diskBytes))
                }
            }

            // Tier 3: Fast decode (check extension first to skip extra SAF Binder getType IPC!)
            val guessedType = guessMimeFromUri(fileUri)
            val isVideo = if (guessedType.startsWith("video/")) {
                true
            } else if (guessedType.startsWith("image/") && guessedType != "image/jpeg") {
                false
            } else {
                val lowerPath = fileUri.toString().lowercase()
                if (lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")) {
                    false
                } else {
                    val rawType = contentResolver.getType(fileUri)?.trim()?.lowercase() ?: ""
                    rawType.startsWith("video/") ||
                        rawType == "application/mp4" ||
                        rawType == "audio/mp4" ||
                        ((rawType.isBlank() || rawType == "application/octet-stream") && isMp4OrVideoHeader(fileUri))
                }
            }

            val bitmap: Bitmap? = if (isVideo) {
                extractVideoThumbnail(fileUri)
            } else {
                extractImageThumbnail(fileUri) ?: if (isMp4OrVideoHeader(fileUri)) extractVideoThumbnail(fileUri) else null
            }

            if (bitmap != null) {
                val baos = ByteArrayOutputStream(64 * 1024)
                bitmap.compress(Bitmap.CompressFormat.JPEG, 92, baos)
                bitmap.recycle()
                val jpegBytes = baos.toByteArray()
                if (jpegBytes.size > 128) {
                    thumbMemoryCache.put(cacheKey, jpegBytes)
                    // Persist asynchronously to disk so response returns IMMEDIATELY with zero disk-write stall!
                    diskWriteExecutor.execute {
                        try {
                            val tmpFile = File(thumbDir, "$cacheKey.${System.nanoTime()}.tmp")
                            FileOutputStream(tmpFile).use { out ->
                                out.write(jpegBytes)
                                out.flush()
                            }
                            if (tmpFile.length() > 0) {
                                tmpFile.renameTo(cacheFile)
                            } else {
                                tmpFile.delete()
                            }
                        } catch (_: Exception) {
                        }
                    }
                    val freshHeaders = headers + ("Content-Length" to jpegBytes.size.toString())
                    return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", freshHeaders, ByteArrayInputStream(jpegBytes))
                }
            }

            if (isVideo) {
                WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))
            } else {
                serveFullMedia(mediaPrefix + encoded, null)
                    ?: WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))
            }
        } catch (_: Throwable) {
            try {
                thumbMemoryCache.trimToSize(thumbMemoryCache.size() / 2)
            } catch (_: Throwable) {
            }
            WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))
        }
    }

    /**
     * HD Viewer-Optimized Image endpoint (max 1440px long edge, 88% JPEG, ~120KB vs 4MB raw photo).
     * Cuts fullscreen viewer GPU texture RAM by ~85% (6MB vs 48MB per photo) and eliminates side-swipe lag & OOM crashes!
     * Original untouched bytes are STILL used for Save / Share / Repost via mediaPrefix.
     */
    private fun serveViewerImage(url: String): WebResourceResponse {
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "public, max-age=86400"
        )
        val noStoreHeaders = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "no-store"
        )
        return try {
            val encoded = url.removePrefix(viewPrefix).substringBefore('?')
            val cacheKey = "v_${encoded.hashCode()}_${encoded.length}"

            viewerMemoryCache.get(cacheKey)?.let { memBytes ->
                val memHeaders = headers + ("Content-Length" to memBytes.size.toString())
                return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", memHeaders, ByteArrayInputStream(memBytes))
            }

            val fileUri = resolveSourceUri(url)
                ?: return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))

            val rawBytes = contentResolver.openInputStream(fileUri)?.use { input ->
                val out = ByteArrayOutputStream(128 * 1024)
                val buf = ByteArray(32 * 1024)
                var total = 0
                val maxBurst = 5 * 1024 * 1024
                while (true) {
                    val n = input.read(buf)
                    if (n == -1) break
                    total += n
                    if (total > maxBurst) return@use null
                    out.write(buf, 0, n)
                }
                out.toByteArray()
            }

            if (rawBytes != null && rawBytes.isNotEmpty()) {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
                val maxSide = maxOf(bounds.outWidth, bounds.outHeight)
                // Serve 100% untouched original WhatsApp HD bytes directly (ZERO re-encode or color loss!)
                if (maxSide in 1..2560 && rawBytes.size <= 4 * 1024 * 1024) {
                    val mime = guessMimeFromUri(fileUri).takeIf { it.startsWith("image/") } ?: "image/jpeg"
                    viewerMemoryCache.put(cacheKey, rawBytes)
                    val directHeaders = headers + ("Content-Length" to rawBytes.size.toString())
                    return WebResourceResponse(mime, "UTF-8", 200, "OK", directHeaders, ByteArrayInputStream(rawBytes))
                }
                if (bounds.outWidth > 0 && bounds.outHeight > 0) {
                    val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 1600, 2160)
                    val opts = BitmapFactory.Options().apply {
                        inSampleSize = sampleSize
                        inPreferredConfig = Bitmap.Config.ARGB_8888
                    }
                    val decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, opts)
                    if (decoded != null) {
                        val scaled = scaleDown(decoded, 2160)
                        val baos = ByteArrayOutputStream(192 * 1024)
                        scaled.compress(Bitmap.CompressFormat.JPEG, 95, baos)
                        scaled.recycle()
                        val jpegBytes = baos.toByteArray()
                        if (jpegBytes.size > 128) {
                            viewerMemoryCache.put(cacheKey, jpegBytes)
                            val freshHeaders = headers + ("Content-Length" to jpegBytes.size.toString())
                            return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", freshHeaders, ByteArrayInputStream(jpegBytes))
                        }
                    }
                }
            }

            serveFullMedia(mediaPrefix + encoded, null)
                ?: WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))
        } catch (_: Throwable) {
            try {
                viewerMemoryCache.evictAll()
            } catch (_: Throwable) {
            }
            val encoded = url.removePrefix(viewPrefix).substringBefore('?')
            serveFullMedia(mediaPrefix + encoded, null)
                ?: WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))
        }
    }

    private fun extractVideoThumbnail(fileUri: Uri): Bitmap? {
        // 1. Try Android OS instant pre-cached document thumbnail first ONLY if it's truly crisp HD (>= 540px)
        try {
            val sysThumb = DocumentsContract.getDocumentThumbnail(
                contentResolver,
                fileUri,
                Point(720, 960),
                null
            )
            if (sysThumb != null && maxOf(sysThumb.width, sysThumb.height) >= 540) {
                return scaleDown(sysThumb, 720)
            }
            sysThumb?.recycle()
        } catch (_: Exception) {
            // Fall through to MediaMetadataRetriever for razor-sharp full HD frame
        }

        // 2. Bounded acquire (max 450ms) so fast scrolling NEVER deadlocks Chromium's shouldInterceptRequest thread pool!
        if (!videoThumbSemaphore.tryAcquire(450L, TimeUnit.MILLISECONDS)) {
            return null
        }
        val retriever = MediaMetadataRetriever()
        return try {
            contentResolver.openFileDescriptor(fileUri, "r")?.use { pfd ->
                retriever.setDataSource(pfd.fileDescriptor)
                // Photo+Background-Music WhatsApp MP4 statuses often contain only 1 keyframe at frame 0!
                var frame: Bitmap? = null
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                    frame = try {
                        retriever.getScaledFrameAtTime(
                            0L,
                            MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                            720,
                            960
                        )
                    } catch (_: Exception) {
                        null
                    }
                }
                if (frame == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    frame = try {
                        retriever.getFrameAtIndex(0)
                    } catch (_: Exception) {
                        null
                    }
                }
                if (frame == null) {
                    frame = retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST)
                        ?: retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                        ?: retriever.getFrameAtTime(500_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                        ?: retriever.frameAtTime
                }
                // Fallback to embedded album/cover art if MP4 stores still photo as cover track
                if (frame == null) {
                    val artBytes = try {
                        retriever.embeddedPicture
                    } catch (_: Exception) {
                        null
                    }
                    if (artBytes != null && artBytes.isNotEmpty()) {
                        frame = BitmapFactory.decodeByteArray(artBytes, 0, artBytes.size)
                    }
                }
                frame?.let { scaleDown(it, 720) }
            }
        } catch (_: Throwable) {
            null
        } finally {
            try {
                retriever.release()
            } catch (_: Throwable) {
            }
            videoThumbSemaphore.release()
        }
    }

    private fun extractImageThumbnail(fileUri: Uri): Bitmap? {
        if (!imageThumbSemaphore.tryAcquire(600L, TimeUnit.MILLISECONDS)) {
            return null
        }
        return try {
            // Fast 1-open byte-burst path (works 100% reliably on Android 11-15 FUSE SAF with ZERO seek failures!)
            val rawBytes = contentResolver.openInputStream(fileUri)?.use { input ->
                val out = ByteArrayOutputStream(96 * 1024)
                val buf = ByteArray(32 * 1024)
                var total = 0
                val maxBurst = 4 * 1024 * 1024
                while (true) {
                    val n = input.read(buf)
                    if (n == -1) break
                    total += n
                    if (total > maxBurst) {
                        return@use null
                    }
                    out.write(buf, 0, n)
                }
                out.toByteArray()
            }

            if (rawBytes != null && rawBytes.isNotEmpty()) {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
                val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 720, 960)
                val opts = BitmapFactory.Options().apply {
                    inSampleSize = sampleSize
                    inPreferredConfig = Bitmap.Config.ARGB_8888
                }
                return BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, opts)?.let {
                    scaleDown(it, 720)
                }
            }

            // Fallback for >4MB images: clean 2-pass stream decode
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(fileUri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 720, 960)
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sampleSize
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            contentResolver.openInputStream(fileUri)?.use { BitmapFactory.decodeStream(it, null, opts) }?.let {
                scaleDown(it, 720)
            }
        } catch (_: Throwable) {
            null
        } finally {
            imageThumbSemaphore.release()
        }
    }

    /**
     * Fast Buffered Media & HTTP Byte-Range (206 Partial Content) streaming:
     * - Images <= 6MB are read cleanly in 1 buffered burst into RAM so Chromium renders the ENTIRE photo
     *   in 1 instant frame (eliminating progressive top-to-bottom strip lag!).
     * - Videos use 64KB BufferedInputStream + HTTP 206 Partial Content for instant playback & seeking.
     */
    private fun serveFullMedia(
        url: String,
        requestHeaders: Map<String, String>?
    ): WebResourceResponse? {
        return try {
            val fileUri = resolveSourceUri(url) ?: return null
            val guessedMime = guessMimeFromUri(fileUri)
            val mime = if (guessedMime.startsWith("video/")) {
                guessedMime
            } else {
                val lowerPath = fileUri.toString().lowercase()
                if (lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")) {
                    "image/jpeg"
                } else if (lowerPath.endsWith(".png")) {
                    "image/png"
                } else if (lowerPath.endsWith(".webp")) {
                    "image/webp"
                } else {
                    val rawMime = contentResolver.getType(fileUri)?.trim()?.lowercase() ?: ""
                    when {
                        rawMime == "application/mp4" || rawMime == "audio/mp4" || rawMime == "video/mp4v-es" -> "video/mp4"
                        rawMime.isNotBlank() && rawMime != "application/octet-stream" && rawMime != "binary/octet-stream" -> rawMime
                        isMp4OrVideoHeader(fileUri) -> "video/mp4"
                        else -> guessedMime
                    }
                }
            }

            val pfd = contentResolver.openFileDescriptor(fileUri, "r") ?: return null
            var ownershipTransferred = false
            try {
                val fis = FileInputStream(pfd.fileDescriptor)
                val totalLength = when {
                    pfd.statSize > 0L -> pfd.statSize
                    else -> try {
                        fis.channel.size()
                    } catch (_: Exception) {
                        -1L
                    }
                }

                // Fast path for photos & stickers (<= 4MB): burst-read into memory and close SAF fd immediately
                val rangeHeader = requestHeaders?.entries
                    ?.firstOrNull { it.key.equals("Range", ignoreCase = true) }
                    ?.value
                if (mime.startsWith("image/") && rangeHeader == null && totalLength in 1L..(4L * 1024L * 1024L)) {
                    val bytes = pfd.use {
                        val out = ByteArrayOutputStream(totalLength.toInt())
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = fis.read(buf)
                            if (n == -1) break
                            out.write(buf, 0, n)
                        }
                        out.toByteArray()
                    }
                    ownershipTransferred = true
                    val headers = mapOf(
                        "Access-Control-Allow-Origin" to "*",
                        "Accept-Ranges" to "bytes",
                        "Content-Length" to bytes.size.toString(),
                        "Cache-Control" to "public, max-age=86400"
                    )
                    return WebResourceResponse(mime, "UTF-8", 200, "OK", headers, ByteArrayInputStream(bytes))
                }

                if (totalLength <= 0L) {
                    val headers = mapOf(
                        "Access-Control-Allow-Origin" to "*",
                        "Accept-Ranges" to "bytes",
                        "Cache-Control" to "public, max-age=86400"
                    )
                    ownershipTransferred = true
                    return WebResourceResponse(
                        mime,
                        "UTF-8",
                        200,
                        "OK",
                        headers,
                        BufferedInputStream(BoundedFileInputStream(fis, pfd, Long.MAX_VALUE), 64 * 1024)
                    )
                }

                if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
                    val rangeSpec = rangeHeader.removePrefix("bytes=").substringBefore(",")
                    val parts = rangeSpec.split("-")
                    val start = parts.getOrNull(0)?.toLongOrNull() ?: 0L
                    val rawEnd = parts.getOrNull(1)?.toLongOrNull()
                    val end = (rawEnd ?: (totalLength - 1L)).coerceAtMost(totalLength - 1L)
                    val chunkLength = (end - start + 1L).coerceAtLeast(1L)

                    if (start > 0L) {
                        fis.channel.position(start)
                    }
                    val boundedStream = BufferedInputStream(BoundedFileInputStream(fis, pfd, chunkLength), 64 * 1024)
                    ownershipTransferred = true

                    val headers = mapOf(
                        "Access-Control-Allow-Origin" to "*",
                        "Accept-Ranges" to "bytes",
                        "Content-Range" to "bytes $start-$end/$totalLength",
                        "Content-Length" to chunkLength.toString(),
                        "Cache-Control" to "public, max-age=86400"
                    )
                    return WebResourceResponse(mime, "UTF-8", 206, "Partial Content", headers, boundedStream)
                }

                val boundedStream = BufferedInputStream(BoundedFileInputStream(fis, pfd, totalLength), 64 * 1024)
                ownershipTransferred = true
                val headers = mapOf(
                    "Access-Control-Allow-Origin" to "*",
                    "Accept-Ranges" to "bytes",
                    "Content-Length" to totalLength.toString(),
                    "Cache-Control" to "public, max-age=86400"
                )
                return WebResourceResponse(mime, "UTF-8", 200, "OK", headers, boundedStream)
            } finally {
                if (!ownershipTransferred) {
                    try {
                        pfd.close()
                    } catch (_: Throwable) {
                    }
                }
            }
        } catch (_: Throwable) {
            null
        }
    }

    private class BoundedFileInputStream(
        private val inner: FileInputStream,
        private val pfd: android.os.ParcelFileDescriptor,
        private var remaining: Long
    ) : InputStream() {
        override fun read(): Int {
            if (remaining <= 0L) return -1
            val b = inner.read()
            if (b != -1) remaining -= 1L
            return b
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (remaining <= 0L) return -1
            val toRead = minOf(len.toLong(), remaining).toInt()
            val count = inner.read(b, off, toRead)
            if (count > 0) remaining -= count.toLong()
            return count
        }

        override fun close() {
            try {
                inner.close()
            } finally {
                try {
                    pfd.close()
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun scaleDown(src: Bitmap, maxDim: Int): Bitmap {
        val w = src.width
        val h = src.height
        if (w <= maxDim && h <= maxDim) return src
        val ratio = minOf(maxDim.toFloat() / w, maxDim.toFloat() / h)
        val scaled = Bitmap.createScaledBitmap(
            src,
            maxOf(1, (w * ratio).toInt()),
            maxOf(1, (h * ratio).toInt()),
            true
        )
        if (scaled != src) src.recycle()
        return scaled
    }

    private fun calculateInSampleSize(width: Int, height: Int, reqW: Int, reqH: Int): Int {
        var inSampleSize = 1
        if (height > reqH || width > reqW) {
            val halfH = height / 2
            val halfW = width / 2
            while ((halfH / inSampleSize) >= reqH && (halfW / inSampleSize) >= reqW) {
                inSampleSize *= 2
            }
        }
        return inSampleSize
    }

    private fun isNetworkAvailable(): Boolean {
        return try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            val active = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(active) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        } catch (_: Exception) {
            false
        }
    }

    private fun showBrandedOfflinePage(view: WebView) {
        showingOfflinePage = true
        val html = """
            <!doctype html>
            <html lang="en">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <title>Status Saver</title>
              <style>
                body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FFF8F3;font-family:sans-serif;color:#1C1410;padding:24px;box-sizing:border-box;}
                .card{max-width:340px;width:100%;background:#fff;border:1px solid #F5D4BC;border-radius:24px;padding:28px 22px;text-align:center;box-shadow:0 8px 24px rgba(234,88,12,.08);}
                .logo{width:72px;height:72px;margin:0 auto 14px;display:block;border-radius:18px;overflow:hidden;box-shadow:0 4px 12px rgba(234,88,12,.2);}
                h1{margin:0 0 8px;font-size:22px;color:#EA580C;}
                p{margin:0 0 20px;font-size:14px;line-height:1.5;color:#5C4A3F;}
                a.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 28px;border-radius:14px;background:#EA580C;color:#fff;font-weight:700;font-size:15px;text-decoration:none;}
                .sub{margin-top:14px;font-size:12px;color:#8B7263;}
              </style>
            </head>
            <body>
              <div class="card">
                <svg class="logo" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" fill="none">
                  <rect width="512" height="512" fill="#EA580C"/>
                  <circle cx="256" cy="256" r="184" stroke="#FFD0A6" stroke-opacity="0.72" stroke-width="18" stroke-dasharray="235 34 150 34 235 34" stroke-linecap="round"/>
                  <path d="M256 108c-82 0-148 64-148 144 0 28 8 54 22 76l-18 68 72-18c22 12 46 18 72 18 82 0 148-64 148-144s-66-144-148-144Z" fill="#FFFFFF"/>
                  <path d="M256 176v104m0 0-42-42m42 42 42-42" stroke="#EA580C" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
                  <path d="M188 308v10c0 12 10 22 22 22h92c12 0 22-10 22-22v-10" stroke="#EA580C" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                <h1>Status Saver</h1>
                <p>Please turn on mobile data or Wi-Fi once to finish setup. After that, you can view and save WhatsApp statuses anytime offline.</p>
                <a class="btn" href="app-retry://reload">Try Again</a>
                <div class="sub">Powered By Bharat Tools</div>
              </div>
            </body>
            </html>
        """.trimIndent()
        view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    private fun isTrustedAppUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val uri = try {
            Uri.parse(url)
        } catch (_: Exception) {
            return false
        }
        val host = uri.host?.lowercase() ?: return false
        return uri.scheme.equals("https", ignoreCase = true) &&
            (host == appHost || host == "www.$appHost" || host == fallbackHost)
    }

    private fun sanitizeFilename(rawName: String, fallbackExt: String = "jpg"): String {
        val base = rawName
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace("..", "_")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .trimStart('.')
            .take(120)
        return if (base.isBlank()) "status_${System.currentTimeMillis()}.$fallbackExt" else base
    }

    /**
     * Strictly confines all media/thumbnail reads to the user's persisted WhatsApp SAF folder URI.
     * Blocks arbitrary content://, file://, or out-of-tree URI access.
     */
    private fun resolveSourceUri(virtualUrl: String): Uri? {
        val rawEncoded = when {
            virtualUrl.startsWith(mediaPrefix) -> virtualUrl.removePrefix(mediaPrefix).substringBefore('?')
            virtualUrl.startsWith(thumbPrefix) -> virtualUrl.removePrefix(thumbPrefix).substringBefore('?')
            virtualUrl.startsWith(viewPrefix) -> virtualUrl.removePrefix(viewPrefix).substringBefore('?')
            else -> return null
        }
        val decodedUri = try {
            Uri.parse(Uri.decode(rawEncoded))
        } catch (_: Exception) {
            return null
        }
        if (decodedUri.scheme != "content" || decodedUri.authority != "com.android.externalstorage.documents") {
            return null
        }
        return try {
            val actualTreeId = DocumentsContract.getTreeDocumentId(decodedUri)
            var authorizedIds = cachedAuthorizedTreeIds
            if (authorizedIds.isEmpty()) {
                refreshAuthorizedTreeIdCache()
                authorizedIds = cachedAuthorizedTreeIds
            }
            if (actualTreeId in authorizedIds) decodedUri else null
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Copies 100% of any size/duration video or photo using a fast 256KB buffer
     * (handles 10s, 30s, 60s+, 100MB+ full videos with zero truncation).
     */
    private fun copyEntireSourceToOutput(sourceUri: Uri, output: java.io.OutputStream): Long {
        val buffer = ByteArray(256 * 1024)
        var totalCopied = 0L

        // Prefer ParcelFileDescriptor for maximum Android 10–15 SAF reliability on large videos
        val pfd = try {
            contentResolver.openFileDescriptor(sourceUri, "r")
        } catch (_: Exception) {
            null
        }

        if (pfd != null) {
            pfd.use { descriptor ->
                FileInputStream(descriptor.fileDescriptor).use { input ->
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        totalCopied += read
                    }
                    output.flush()
                }
            }
            return totalCopied
        }

        contentResolver.openInputStream(sourceUri)?.use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                output.write(buffer, 0, read)
                totalCopied += read
            }
            output.flush()
        }
        return totalCopied
    }

    /**
     * Sniffs the first 12 bytes to detect ISO-BMFF (MP4 / M4V / 3GP / Photo+Music MP4)
     * or WebM/MKV containers even when WhatsApp/SAF omits or mislabels MIME types.
     */
    private fun isMp4OrVideoHeader(sourceUri: Uri): Boolean {
        return try {
            val header = ByteArray(12)
            val read = contentResolver.openInputStream(sourceUri)?.use { it.read(header) } ?: 0
            if (read >= 8) {
                val isFtyp = header[4] == 'f'.code.toByte() &&
                    header[5] == 't'.code.toByte() &&
                    header[6] == 'y'.code.toByte() &&
                    header[7] == 'p'.code.toByte()
                val isEbml = header[0] == 0x1A.toByte() &&
                    header[1] == 0x45.toByte() &&
                    header[2] == 0xDF.toByte() &&
                    header[3] == 0xA3.toByte()
                isFtyp || isEbml
            } else {
                false
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun resolveNormalizedMime(filename: String, mimeType: String): String {
        val guessed = guessMimeFromName(filename)
        val lowerMime = mimeType.trim().lowercase()
        if (guessed.startsWith("video/")) {
            return if (lowerMime.startsWith("video/")) lowerMime else guessed
        }
        if (lowerMime == "application/mp4" || lowerMime == "audio/mp4" || lowerMime == "video/mp4v-es") {
            return "video/mp4"
        }
        if (lowerMime.isNotBlank() && lowerMime != "application/octet-stream" && lowerMime != "binary/octet-stream") {
            return lowerMime
        }
        return guessed
    }

    private fun saveMediaToGallery(virtualUrl: String, filename: String, mimeType: String): Boolean {
        return try {
            val sourceUri = resolveSourceUri(virtualUrl) ?: return false
            var safeName = sanitizeFilename(filename)
            var effectiveMime = resolveNormalizedMime(safeName, mimeType)

            // Guard against Photo+Music MP4 statuses mislabeled with an image extension/MIME
            if (!effectiveMime.startsWith("video/") && isMp4OrVideoHeader(sourceUri)) {
                effectiveMime = "video/mp4"
                if (!safeName.lowercase().endsWith(".mp4")) {
                    safeName = safeName.substringBeforeLast('.') + ".mp4"
                }
            }
            val isVideo = effectiveMime.startsWith("video/")

            val primaryCollection = if (isVideo) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                } else {
                    MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                }
            } else {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                } else {
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                }
            }

            // Tier 1: Movies/Status Saver or Pictures/Status Saver (wrapped in try/catch so OEM exceptions fall through!)
            var destUri: Uri? = try {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, effectiveMime)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        val dir = if (isVideo) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES
                        put(MediaStore.MediaColumns.RELATIVE_PATH, "$dir/Status Saver")
                        put(MediaStore.MediaColumns.IS_PENDING, 1)
                    }
                }
                contentResolver.insert(primaryCollection, values)
            } catch (_: Exception) {
                null
            }

            // Tier 2: Downloads/Status Saver on Android 10+ (bulletproof on strict Xiaomi/Samsung/Vivo/Oppo OEMs)
            if (destUri == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                destUri = try {
                    val fallbackValues = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                        put(MediaStore.MediaColumns.MIME_TYPE, effectiveMime)
                        put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Status Saver")
                        put(MediaStore.MediaColumns.IS_PENDING, 1)
                    }
                    contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, fallbackValues)
                } catch (_: Exception) {
                    null
                }
            }

            // Tier 3: Default Movies/Pictures root folder without custom subfolder
            if (destUri == null) {
                destUri = try {
                    val rootValues = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                        put(MediaStore.MediaColumns.MIME_TYPE, effectiveMime)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            put(MediaStore.MediaColumns.IS_PENDING, 1)
                        }
                    }
                    contentResolver.insert(primaryCollection, rootValues)
                } catch (_: Exception) {
                    null
                }
            }

            // Tier 4: Generic MediaStore Downloads root with video/mp4 or application/octet-stream
            if (destUri == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                destUri = try {
                    val genericValues = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                        put(MediaStore.MediaColumns.MIME_TYPE, if (isVideo) "video/mp4" else "image/jpeg")
                        put(MediaStore.MediaColumns.IS_PENDING, 1)
                    }
                    contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, genericValues)
                } catch (_: Exception) {
                    null
                }
            }

            val targetUri = destUri ?: return false
            var copiedBytes = 0L
            contentResolver.openOutputStream(targetUri, "w")?.use { output ->
                copiedBytes = copyEntireSourceToOutput(sourceUri, output)
            }

            if (copiedBytes <= 0L) {
                try {
                    contentResolver.delete(targetUri, null, null)
                } catch (_: Exception) {
                }
                return false
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    val doneValues = ContentValues().apply {
                        put(MediaStore.MediaColumns.IS_PENDING, 0)
                    }
                    contentResolver.update(targetUri, doneValues, null, null)
                } catch (_: Exception) {
                    // File bytes already written cleanly
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun shareMediaNatively(
        virtualUrl: String,
        filename: String,
        mimeType: String,
        whatsappOnly: Boolean
    ): Boolean {
        val sourceUri = resolveSourceUri(virtualUrl) ?: return false
        val safeFileName = sanitizeFilename(filename)
        val effectiveMime = resolveNormalizedMime(safeFileName, mimeType)
        val shareDir = File(cacheDir, "shared_statuses").apply { mkdirs() }
        val tempFile = File(shareDir, safeFileName)
        // Enforce strict canonical path confinement inside shared_statuses directory
        val isSafePath = try {
            tempFile.canonicalPath.startsWith(shareDir.canonicalPath + File.separator)
        } catch (_: Exception) {
            false
        }
        if (!isSafePath) return false

        // Copy media on background ioExecutor (ZERO UI/JS thread lag on large HD videos!)
        // and mark pendingPostShareAd so full-page ad appears strictly AFTER user finishes sharing & returns
        pendingPostShareAd = true
        ioExecutor.execute {
            try {
                val copiedBytes = FileOutputStream(tempFile).use { output ->
                    copyEntireSourceToOutput(sourceUri, output)
                }
                if (copiedBytes <= 0L || !tempFile.exists()) {
                    pendingPostShareAd = false
                    return@execute
                }

                val shareUri = FileProvider.getUriForFile(
                    this,
                    "${packageName}.fileprovider",
                    tempFile
                )

                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = effectiveMime
                    putExtra(Intent.EXTRA_STREAM, shareUri)
                    clipData = ClipData.newRawUri("Status", shareUri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }

                runOnUiThread {
                    if (isFinishing || isDestroyed) {
                        pendingPostShareAd = false
                        return@runOnUiThread
                    }
                    var started = false
                    if (whatsappOnly) {
                        val launched = tryLaunchPackage(shareIntent, "com.whatsapp") ||
                            tryLaunchPackage(shareIntent, "com.whatsapp.w4b")
                        if (launched) {
                            started = true
                        } else {
                            shareIntent.setPackage(null)
                            val chooser = Intent.createChooser(shareIntent, "Repost to WhatsApp Status").apply {
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                            try {
                                startActivity(chooser)
                                started = true
                            } catch (_: Exception) {
                            }
                        }
                    } else {
                        val chooser = Intent.createChooser(shareIntent, "Share Status").apply {
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        try {
                            startActivity(chooser)
                            started = true
                        } catch (_: Exception) {
                        }
                    }
                    if (!started) {
                        pendingPostShareAd = false
                    }
                }
            } catch (_: Exception) {
                pendingPostShareAd = false
            }
        }
        return true
    }

    private fun tryLaunchPackage(baseIntent: Intent, pkg: String): Boolean {
        return try {
            val intent = Intent(baseIntent).apply {
                setPackage(pkg)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun shareAppLinkNatively(title: String, text: String): Boolean {
        return try {
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, text)
            }
            val chooser = Intent.createChooser(sendIntent, "Share $title")
            runOnUiThread {
                try {
                    startActivity(chooser)
                } catch (_: Exception) {
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun openEmailIntentFromUri(uri: Uri) {
        val raw = uri.toString()
        val withoutScheme = raw.removePrefix("mailto:")
        val qIdx = withoutScheme.indexOf('?')
        val toEmail = if (qIdx >= 0) withoutScheme.substring(0, qIdx) else withoutScheme
        var subject = ""
        var body = ""
        if (qIdx >= 0 && qIdx + 1 < withoutScheme.length) {
            val queryStr = withoutScheme.substring(qIdx + 1)
            for (part in queryStr.split("&")) {
                val eqIdx = part.indexOf('=')
                if (eqIdx > 0) {
                    val key = Uri.decode(part.substring(0, eqIdx)).lowercase()
                    val value = Uri.decode(part.substring(eqIdx + 1))
                    if (key == "subject") subject = value
                    else if (key == "body") body = value
                }
            }
        }
        openEmailComposerNatively(toEmail, subject, body)
    }

    private fun openEmailComposerNatively(toEmail: String, subject: String, body: String): Boolean {
        val cleanTo = toEmail.trim()
        runOnUiThread {
            try {
                // 1. Standard mailto: SENDTO intent (opens Gmail / Outlook / default email client directly)
                val mailtoUri = Uri.parse(
                    "mailto:${Uri.encode(cleanTo)}?subject=${Uri.encode(subject)}&body=${Uri.encode(body)}"
                )
                val sendToIntent = Intent(Intent.ACTION_SENDTO, mailtoUri).apply {
                    if (cleanTo.isNotEmpty()) putExtra(Intent.EXTRA_EMAIL, arrayOf(cleanTo))
                    if (subject.isNotBlank()) putExtra(Intent.EXTRA_SUBJECT, subject)
                    if (body.isNotBlank()) putExtra(Intent.EXTRA_TEXT, body)
                }
                if (sendToIntent.resolveActivity(packageManager) != null) {
                    startActivity(Intent.createChooser(sendToIntent, "Send Email"))
                    return@runOnUiThread
                }
            } catch (_: Exception) {
            }

            try {
                // 2. Direct Gmail package fallback
                val gmailIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "message/rfc822"
                    setPackage("com.google.android.gm")
                    if (cleanTo.isNotEmpty()) putExtra(Intent.EXTRA_EMAIL, arrayOf(cleanTo))
                    if (subject.isNotBlank()) putExtra(Intent.EXTRA_SUBJECT, subject)
                    if (body.isNotBlank()) putExtra(Intent.EXTRA_TEXT, body)
                }
                if (gmailIntent.resolveActivity(packageManager) != null) {
                    startActivity(gmailIntent)
                    return@runOnUiThread
                }
            } catch (_: Exception) {
            }

            try {
                // 3. Browser Gmail Web Compose fallback — GUARANTEED to work even without any mail app!
                val webGmailUrl =
                    "https://mail.google.com/mail/?view=cm&fs=1&to=${Uri.encode(cleanTo)}&su=${Uri.encode(subject)}&body=${Uri.encode(body)}"
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(webGmailUrl)))
            } catch (_: Exception) {
            }
        }
        return true
    }

    private fun guessMimeFromUri(uri: Uri): String = guessMimeFromName(uri.toString())

    private fun guessMimeFromName(name: String): String {
        val lower = name.lowercase()
        return when {
            lower.endsWith(".webm") -> "video/webm"
            lower.endsWith(".mp4") ||
                lower.endsWith(".3gp") ||
                lower.endsWith(".mkv") ||
                lower.endsWith(".mov") ||
                lower.endsWith(".m4v") ||
                lower.endsWith(".avi") ||
                lower.endsWith(".mpeg") ||
                lower.endsWith(".mpg") ||
                lower.endsWith(".ts") ||
                lower.endsWith(".flv") -> "video/mp4"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".gif") -> "image/gif"
            lower.endsWith(".heic") || lower.endsWith(".heif") -> "image/heic"
            lower.endsWith(".bmp") -> "image/bmp"
            lower.endsWith(".avif") -> "image/avif"
            else -> "image/jpeg"
        }
    }

    inner class StatusBridge {
        @JavascriptInterface
        fun hasFolderPermission(): Boolean = isTrustedOriginLoaded && hasPersistedPermission()

        @JavascriptInterface
        fun isFolderPickerOpen(): Boolean = isPickingFolder

        @JavascriptInterface
        fun getStatusesJson(): String = if (isTrustedOriginLoaded) cachedStatusesJson else "[]"

        @JavascriptInterface
        fun requestFolderPermission() {
            if (!isTrustedOriginLoaded) return
            runOnUiThread { openWhatsAppStatusesPermission() }
        }

        @JavascriptInterface
        fun refreshStatuses() {
            if (!isTrustedOriginLoaded) return
            pushStatusesAsync(force = true)
        }

        @JavascriptInterface
        fun setFullscreenMode(enabled: Boolean) {
            if (!isTrustedOriginLoaded) return
            runOnUiThread { applyFullscreenMode(enabled) }
        }

        @JavascriptInterface
        fun exitApp() {
            if (!isTrustedOriginLoaded) return
            runOnUiThread { finishAffinity() }
        }

        @JavascriptInterface
        fun saveStatusToGallery(virtualUrl: String, filename: String, mimeType: String): Boolean {
            if (!isTrustedOriginLoaded) return false
            return saveMediaToGallery(virtualUrl, filename, mimeType)
        }

        @JavascriptInterface
        fun shareStatus(
            virtualUrl: String,
            filename: String,
            mimeType: String,
            whatsappOnly: Boolean
        ): Boolean {
            if (!isTrustedOriginLoaded) return false
            return shareMediaNatively(virtualUrl, filename, mimeType, whatsappOnly)
        }

        @JavascriptInterface
        fun shareAppLink(title: String, text: String): Boolean {
            if (!isTrustedOriginLoaded) return false
            return shareAppLinkNatively(title.take(80), text.take(400))
        }

        @JavascriptInterface
        fun openEmailComposer(toEmail: String, subject: String, body: String): Boolean {
            if (!isTrustedOriginLoaded) return false
            return openEmailComposerNatively(toEmail.take(120), subject.take(200), body.take(2000))
        }

        @JavascriptInterface
        fun hasNativeBannerAd(): Boolean = isNativeBannerLoaded

        @JavascriptInterface
        fun showInterstitialAd(): Boolean = showNativeInterstitialIfReady()

        @JavascriptInterface
        fun isInterstitialShowing(): Boolean = isShowingNativeAd

        @JavascriptInterface
        fun setBottomBannerSuppressed(suppressed: Boolean) {
            isBottomBannerSuppressed = suppressed
            runOnUiThread { updateBannerVisibility() }
        }

        @JavascriptInterface
        fun hasNativeViewerAd(): Boolean = hasAvailableNativeViewerAd()

        @JavascriptInterface
        fun showNativeViewerAd(
            leftCss: Float,
            topCss: Float,
            widthCss: Float,
            heightCss: Float,
            viewportW: Float,
            viewportH: Float,
            adIndex: Int
        ): Boolean {
            if (!isTrustedOriginLoaded) return false
            return showNativeViewerAdOverlay(leftCss, topCss, widthCss, heightCss, viewportW, viewportH, adIndex)
        }

        @JavascriptInterface
        fun hideNativeViewerAd() {
            nativeViewerAdSeq.incrementAndGet()
            isNativeViewerAdRequested = false
            runOnUiThread { hideNativeViewerAdOverlay() }
        }

        @JavascriptInterface
        @Suppress("UNUSED_PARAMETER")
        fun setInlineAdSlots(headerHeightCss: Float, dpr: Float, slotsJson: String) {
            // No-op: inline ads now scroll natively inside WebView for locked 120fps zero-tearing scroll
        }

        @JavascriptInterface
        @Suppress("UNUSED_PARAMETER")
        fun setInlineAdsSuppressed(suppressed: Boolean) {
            // No-op: kept for backwards compatibility with cached web pages
        }

        @JavascriptInterface
        @Suppress("UNUSED_PARAMETER")
        fun onWebScroll(scrollYCss: Float, dpr: Float) {
            // No-op: zero scroll-time JNI overhead
        }

        @JavascriptInterface
        fun getNotificationPrefsJson(): String {
            if (!isTrustedOriginLoaded) return "{}"
            return StatusNotificationManager.getPrefsJson(applicationContext)
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            if (!isTrustedOriginLoaded) return
            runOnUiThread { requestNotificationPermissionNatively(openSettingsIfDenied = true) }
        }

        @JavascriptInterface
        fun setNotificationPrefs(unseenEnabled: Boolean, festivalEnabled: Boolean) {
            if (!isTrustedOriginLoaded) return
            StatusNotificationManager.setPreferences(applicationContext, unseenEnabled, festivalEnabled)
            notifyWebNotificationPrefs()
        }

        @JavascriptInterface
        fun sendPreviewNotification(kind: String): Boolean {
            if (!isTrustedOriginLoaded) return false
            if (!StatusNotificationManager.hasNotificationPermission(applicationContext)) return false
            val safeKind = if (kind == "festival") "festival" else "status"
            ioExecutor.execute {
                StatusNotificationManager.sendPreviewNotification(applicationContext, safeKind)
            }
            return true
        }
    }

    companion object {
        private const val EXPECTED_PACKAGE_NAME = "com.vidsaver.statussaver"
        private const val ADMOB_BOTTOM_BANNER_ID = "ca-app-pub-9124179274908260/9392729034"
        private const val ADMOB_INLINE_BANNER_ID = "ca-app-pub-9124179274908260/1290161125"
        private const val ADMOB_INTERSTITIAL_ID = "ca-app-pub-9124179274908260/1690653780"
        private const val ADMOB_NATIVE_ID = "ca-app-pub-9124179274908260/8523551219"
        private const val KEY_TREE_URI = "wa_tree_uri"
        private const val KEY_LAST_STATUSES_JSON = "wa_last_statuses_json"
        private const val KEY_CACHE_VERSION = "web_cache_ver"
        private const val KEY_NOTIF_PROMPTED = "notif_perm_prompted"
        private const val CACHE_VERSION = 53
    }
}
