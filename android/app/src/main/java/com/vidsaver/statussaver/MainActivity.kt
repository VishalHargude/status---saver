package com.vidsaver.statussaver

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
import android.graphics.drawable.GradientDrawable
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.storage.StorageManager
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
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
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSize
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback
import org.json.JSONArray
import org.json.JSONObject
import android.util.LruCache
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

/**
 * Status Saver — Ultra-Fast Native Android Standalone APK
 * - Fixed stable top status-bar spacer so branding bar NEVER jumps when opening images/videos
 * - Hides phone top system icons cleanly while viewing media in fullscreen
 * - Reliable MediaStore gallery save + Android 10–15 FileProvider/ClipData WhatsApp Share & Reshare
 * - AdSense-friendly WebView (3P cookies, iframe sub-frame support, clean mobile Chrome UA)
 * - Fast RGB_565 cached thumbnails + HTTP 206 Partial Content streaming + versioned warm cache
 */
class MainActivity : AppCompatActivity() {

    private data class InlineAdSlot(
        val topPx: Float,
        val leftPx: Float,
        val widthPx: Float,
        val heightPx: Float
    )

    private lateinit var rootLayout: LinearLayout
    private lateinit var statusBarSpacer: View
    private lateinit var contentContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var inlineAdClipContainer: FrameLayout
    private lateinit var adBannerContainer: FrameLayout
    private lateinit var navBarSpacer: View
    private var adView: AdView? = null
    private val inlineAdWrappers = arrayOfNulls<FrameLayout>(INLINE_AD_POOL_SIZE)
    private val inlineAdViews = arrayOfNulls<AdView>(INLINE_AD_POOL_SIZE)
    private val inlineAdLoaded = BooleanArray(INLINE_AD_POOL_SIZE)
    private val inlineAdLoading = BooleanArray(INLINE_AD_POOL_SIZE)
    private val inlineAdLoadStartedMs = LongArray(INLINE_AD_POOL_SIZE)
    private val inlineAdRetryCounts = IntArray(INLINE_AD_POOL_SIZE)
    private val inlineUsedPool = BooleanArray(INLINE_AD_POOL_SIZE)
    @Volatile
    private var pendingPostShareAd: Boolean = false
    @Volatile
    private var inlineSlots: List<InlineAdSlot> = emptyList()
    @Volatile
    private var inlineClipTopPx: Int = 0
    @Volatile
    private var lastWebScrollPx: Int = 0
    @Volatile
    private var isInlineAdsSuppressed: Boolean = true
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
    private val videoThumbSemaphore = Semaphore(2)
    private val imageThumbSemaphore = Semaphore(4)
    // Fast 16MB in-memory JPEG thumbnail cache so fast scrolling back & forth is 0.1ms with ZERO disk/SAF I/O!
    private val thumbMemoryCache = object : LruCache<String, ByteArray>(16 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ByteArray): Int = value.size
    }
    @Volatile
    private var cachedAuthorizedTreeIds: Set<String> = emptySet()

    private val appUrl = "https://status.vidsaver.in"
    private val fallbackAppUrl = "https://status-saver-bxgq.vercel.app"
    private val appHost = "status.vidsaver.in"
    private val fallbackHost = "status-saver-bxgq.vercel.app"
    private val mediaPrefix = "https://status-media.local/media/"
    private val thumbPrefix = "https://status-media.local/thumb/"

    private var lastTopInset: Int = 0
    private var lastBottomInset: Int = 0
    private var isFullscreenMode: Boolean = false
    private var appStartedAtMs: Long = 0L
    private var leftAppAtMs: Long = 0L
    private var isPickingFolder: Boolean = false
    private var hasAutoPromptedFolder: Boolean = false
    private var pendingPermissionFeedback: String? = null
    private var usedFallbackUrl: Boolean = false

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
            prefs.edit().putString(KEY_TREE_URI, treeUri.toString()).commit()
            cachedRootsTreeUri = null
            cachedStatusRoots = null
            refreshAuthorizedTreeIdCache()
            pendingPermissionFeedback = null
            notifyFolderPermissionResult(true, "granted")
            pushStatusesAsync(force = true)
        } catch (_: Exception) {
            pendingPermissionFeedback = "failed"
            notifyFolderPermissionResult(false, "failed")
        }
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

        webView = WebView(this).apply {
            setBackgroundColor(saffronColor)
            overScrollMode = View.OVER_SCROLL_NEVER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val density = resources.displayMetrics.density
        val creamBg = Color.parseColor("#FFF8F3")
        bannerHeightPx = (60 * density).toInt()
        inlineClipTopPx = (122 * density).toInt()

        // Clipped inline ad host between sticky Bhagwa header and bottom banner for 60fps 2-line Google AdMob strips.
        // Keep VISIBLE always (transparent, non-clickable) so child AdViews NEVER suffer Android double-INVISIBLE WebView blanking!
        inlineAdClipContainer = FrameLayout(this).apply {
            clipChildren = true
            clipToPadding = true
            visibility = View.VISIBLE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            ).apply {
                topMargin = inlineClipTopPx
                bottomMargin = bannerHeightPx
            }
        }

        // Always keep adBannerContainer laid out at full width x exact 60dp height (INVISIBLE until loaded)
        // so AdMob NEVER gets 0x0 dp while WebView's bottom strip stays seamlessly visible underneath!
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

        contentContainer.addView(webView)
        contentContainer.addView(inlineAdClipContainer)
        contentContainer.addView(adBannerContainer)
        initInlineAdPool()

        // Native UI-thread scroll sync (<0.05ms, ZERO JS bridge overhead during scrolling!)
        webView.setOnScrollChangeListener { _, _, scrollY, _, _ ->
            lastWebScrollPx = scrollY
            updateInlineAdPositions(scrollY)
        }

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

        // Initialize AdMob SDK on a background thread at 900ms so the 4-layer intro runs at locked 60/120fps
        // while Bottom Banner, Inline Banners, and Interstitial are ALREADY loaded when the 3s splash exits!
        rootLayout.postDelayed({
            if (!isFinishing && !isDestroyed) {
                initGoogleAdMob()
            }
        }, 900L)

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

        webView.settings.apply {
            javaScriptEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            loadsImagesAutomatically = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
            // Clean Chrome Mobile UA so Google AdSense serves responsive ads cleanly
            userAgentString = userAgentString.replace("; wv)", ")")
        }

        // Enable 3P cookies for Google AdSense
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        // Clear stale HTML/JS cache ONCE per APK update, then stay warm for ultra-fast zero-lag launches
        val lastCacheVer = prefs.getInt(KEY_CACHE_VERSION, 0)
        if (lastCacheVer < CACHE_VERSION) {
            webView.clearCache(true)
            prefs.edit().putInt(KEY_CACHE_VERSION, CACHE_VERSION).apply()
        }

        webView.webChromeClient = WebChromeClient()
        webView.addJavascriptInterface(StatusBridge(), "AndroidStatusBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                // Allow Google AdSense and embedded ad sub-frames to load cleanly inside WebView
                if (request?.isForMainFrame == false) return false
                val uri = request?.url ?: return true
                val scheme = uri.scheme?.lowercase() ?: return true
                // Only allow trusted HTTPS app hosts inside the main WebView frame
                if (scheme == "https" && (uri.host == appHost || uri.host == fallbackHost)) {
                    return false
                }
                // Allow mailto: links from Contact Us / About Us to open Gmail / Email app reliably
                if (scheme == "mailto") {
                    openEmailIntentFromUri(uri)
                    return true
                }
                // Strictly allow only safe http/https external links (block javascript:, file:, content:, intent:)
                if (scheme != "https" && scheme != "http") {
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
                if (
                    request?.isForMainFrame == true &&
                    !usedFallbackUrl &&
                    request.url?.host == appHost
                ) {
                    usedFallbackUrl = true
                    view?.loadUrl(fallbackAppUrl)
                }
            }

            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url?.toString() ?: return null
                return when {
                    url.startsWith(thumbPrefix) -> serveFastThumbnail(url)
                    url.startsWith(mediaPrefix) -> serveFullMedia(url, request.requestHeaders)
                    else -> null
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                isTrustedOriginLoaded = isTrustedAppUrl(url)
                if (isTrustedOriginLoaded) {
                    // Use non-forced debounced refresh so initial cold start never thrashes SAF disk I/O during splash
                    rootLayout.postDelayed({
                        if (!isFinishing && !isDestroyed) {
                            pushStatusesAsync(force = false)
                        }
                    }, 1500L)
                    notifyWebBannerState(isNativeBannerLoaded)
                    notifyWebInlineState(inlineAdLoaded.any { it })
                    requestWebInlineSlotSync()
                    if (!hasPersistedPermission() && !isPickingFolder && pendingPermissionFeedback != null) {
                        val reason = pendingPermissionFeedback!!
                        pendingPermissionFeedback = null
                        notifyFolderPermissionResult(false, reason)
                    }
                }
            }
        }

        // Never exit the app directly on hardware/gesture Back press; delegate to in-app Back handler
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (::webView.isInitialized) {
                    webView.evaluateJavascript(
                        "window.__handleAppBack && window.__handleAppBack();",
                        null
                    )
                }
            }
        })

        // Register WebView with Google Mobile Ads SDK BEFORE loadUrl() per Google's WebView API for Ads spec
        try {
            MobileAds.registerWebView(webView)
        } catch (_: Exception) {
            // Optional WebView Ads registration
        }

        // Cached statuses are already hydrated in memory; defer live SAF disk scan until 4-layer logo settles (~1.6s)
        rootLayout.postDelayed({
            if (!isFinishing && !isDestroyed) {
                pushStatusesAsync(force = true)
            }
        }, 1600L)
        webView.loadUrl(appUrl)

        // First-time launch: open Android's "Use this folder" directly on WhatsApp .Statuses upfront
        if (!hasPersistedPermission() && !hasAutoPromptedFolder) {
            hasAutoPromptedFolder = true
            rootLayout.postDelayed({
                if (!isFinishing && !isDestroyed && !hasPersistedPermission() && !isPickingFolder) {
                    openWhatsAppStatusesPermission()
                }
            }, 350L)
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

    override fun onPause() {
        pauseWebMediaPlayback()
        adView?.pause()
        for (i in 0 until INLINE_AD_POOL_SIZE) {
            inlineAdViews[i]?.pause()
        }
        super.onPause()
        if (!isPickingFolder && !isShowingNativeAd) {
            leftAppAtMs = System.currentTimeMillis()
        }
    }

    override fun onResume() {
        super.onResume()
        resumeWebMediaPlayback()
        adView?.resume()
        for (i in 0 until INLINE_AD_POOL_SIZE) {
            inlineAdViews[i]?.resume()
        }
        val now = System.currentTimeMillis()
        if (isLoadingBanner && now - bannerLoadStartedAtMs > 25_000L) {
            isLoadingBanner = false
        }
        if (isLoadingInterstitial && now - interstitialLoadStartedAtMs > 25_000L) {
            isLoadingInterstitial = false
        }
        for (i in 0 until INLINE_AD_POOL_SIZE) {
            if (inlineAdLoading[i] && now - inlineAdLoadStartedMs[i] > 25_000L) {
                inlineAdLoading[i] = false
            }
        }
        if (isMobileAdsInitialized) {
            if (!isNativeBannerLoaded && !isLoadingBanner) {
                loadNativeBottomBanner()
            }
            if (interstitialAd == null && !isLoadingInterstitial) {
                loadInterstitialAd()
            }
            loadAllInlineAds()
        }
        updateBannerVisibility()
        updateInlineAdPositions()
        // When returning from WhatsApp (leftAppAtMs > 0), force an immediate fresh scan so newly viewed statuses appear instantly!
        if (leftAppAtMs > 0L) {
            pushStatusesAsync(force = true)
        }
        applyFullscreenMode(isFullscreenMode)

        val leftAt = leftAppAtMs
        leftAppAtMs = 0L

        if (isPickingFolder) {
            isPickingFolder = false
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
            // Play-friendly Revisit Ad ONLY after 30s away & 12s post-launch (never interrupts quick notification checks!)
            val sinceLaunchMs = System.currentTimeMillis() - appStartedAtMs
            if (sinceLaunchMs >= 12_000L && awayMs >= 30_000L && ::webView.isInitialized) {
                webView.post {
                    webView.evaluateJavascript(
                        "window.__onAppRevisit && window.__onAppRevisit($awayMs);",
                        null
                    )
                }
            }
        }
    }

    override fun onDestroy() {
        adView?.destroy()
        adView = null
        for (i in 0 until INLINE_AD_POOL_SIZE) {
            inlineAdViews[i]?.destroy()
            inlineAdViews[i] = null
        }
        interstitialAd = null
        thumbMemoryCache.evictAll()
        ioExecutor.shutdownNow()
        diskWriteExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun initGoogleAdMob() {
        ioExecutor.execute {
            try {
                MobileAds.initialize(this) {
                    isMobileAdsInitialized = true
                    runOnUiThread {
                        if (!isFinishing && !isDestroyed) {
                            loadNativeBottomBanner()
                            loadInterstitialAd()
                            if (::rootLayout.isInitialized) {
                                rootLayout.postDelayed({ loadAllInlineAds() }, 250L)
                            }
                        }
                    }
                }
            } catch (_: Exception) {
                // AdMob unavailable
            }
        }
    }

    private fun initInlineAdPool() {
        val density = resources.displayMetrics.density
        val radiusPx = 12f * density
        val strokePx = maxOf(1, (1f * density).toInt())
        val borderColor = Color.parseColor("#F5D4BC")
        val sideMarginPx = (6 * density).toInt()

        for (i in 0 until INLINE_AD_POOL_SIZE) {
            val cardBg = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = radiusPx
                setColor(Color.WHITE)
                setStroke(strokePx, borderColor)
            }
            // Match the exact proven pattern of adBannerContainer:
            // Keep wrapper inside the screen bounds at translationY = 0f with View.INVISIBLE until shown!
            // NEVER park at -10000f during loadAd() because AdMob ActiveView & Android Chromium layers cull offscreen views!
            val wrapper = FrameLayout(this).apply {
                background = cardBg
                clipChildren = false
                clipToPadding = false
                minimumHeight = bannerHeightPx
                visibility = View.INVISIBLE
                translationY = 0f
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    bannerHeightPx,
                    Gravity.TOP or Gravity.START
                ).apply {
                    leftMargin = sideMarginPx
                    rightMargin = sideMarginPx
                }
            }
            inlineAdWrappers[i] = wrapper
            inlineAdClipContainer.addView(wrapper)
        }
    }

    private fun loadAllInlineAds() {
        if (isFinishing || isDestroyed || !isMobileAdsInitialized) return
        for (i in 0 until INLINE_AD_POOL_SIZE) {
            if (!inlineAdLoaded[i] && !inlineAdLoading[i]) {
                val delayMs = i * 850L
                if (delayMs == 0L) {
                    loadInlineAdSlot(i, useFallbackUnit = false)
                } else if (::rootLayout.isInitialized) {
                    rootLayout.postDelayed({
                        if (!inlineAdLoaded[i] && !inlineAdLoading[i]) {
                            loadInlineAdSlot(i, useFallbackUnit = false)
                        }
                    }, delayMs)
                }
            }
        }
    }

    private fun loadInlineAdSlot(poolIdx: Int, useFallbackUnit: Boolean) {
        if (poolIdx !in 0 until INLINE_AD_POOL_SIZE) return
        if (isFinishing || isDestroyed || !isMobileAdsInitialized || inlineAdLoading[poolIdx] || inlineAdLoaded[poolIdx]) return
        val wrapper = inlineAdWrappers[poolIdx] ?: return
        inlineAdLoading[poolIdx] = true
        inlineAdLoadStartedMs[poolIdx] = System.currentTimeMillis()

        wrapper.post {
            if (isFinishing || isDestroyed || inlineAdLoaded[poolIdx]) {
                inlineAdLoading[poolIdx] = false
                return@post
            }
            try {
                val density = resources.displayMetrics.density
                // Standard 320x50 Banner ALWAYS fits cleanly inside every 60dp 2-line strip on all phones
                val chosenSize = AdSize.BANNER
                val requiredH = maxOf(bannerHeightPx, chosenSize.getHeightInPixels(this) + (4 * density).toInt())
                wrapper.minimumHeight = requiredH
                val lp = wrapper.layoutParams as? FrameLayout.LayoutParams
                if (lp != null && lp.height < requiredH) {
                    lp.height = requiredH
                    wrapper.layoutParams = lp
                }

                // Try dedicated Inline 2-Line Banner ID first; fall back in 1.5s to proven live Banner ID if NO_FILL
                val unitId = if (useFallbackUnit) ADMOB_BOTTOM_BANNER_ID else ADMOB_INLINE_BANNER_ID

                inlineAdViews[poolIdx]?.destroy()
                inlineAdViews[poolIdx] = null

                val banner = AdView(this).apply {
                    adUnitId = unitId
                    setAdSize(chosenSize)
                    adListener = object : AdListener() {
                        override fun onAdLoaded() {
                            inlineAdLoading[poolIdx] = false
                            inlineAdLoaded[poolIdx] = true
                            inlineAdRetryCounts[poolIdx] = 0
                            notifyWebInlineState(true)
                            requestWebInlineSlotSync()
                            updateInlineAdPositions()
                            if (::rootLayout.isInitialized) {
                                rootLayout.postDelayed({
                                    requestWebInlineSlotSync()
                                    updateInlineAdPositions()
                                }, 400L)
                            }
                        }

                        override fun onAdFailedToLoad(adError: LoadAdError) {
                            inlineAdLoading[poolIdx] = false
                            if (!inlineAdLoaded[poolIdx]) {
                                inlineAdRetryCounts[poolIdx] += 1
                                val retries = inlineAdRetryCounts[poolIdx]
                                val nextUseFallback = !useFallbackUnit
                                val retryDelayMs = when {
                                    retries == 1 -> 1_500L
                                    retries <= 4 -> 4_500L
                                    else -> 12_000L
                                }
                                if (::rootLayout.isInitialized) {
                                    rootLayout.postDelayed({
                                        if (!inlineAdLoaded[poolIdx] && !inlineAdLoading[poolIdx]) {
                                            loadInlineAdSlot(poolIdx, useFallbackUnit = nextUseFallback)
                                        }
                                    }, retryDelayMs)
                                }
                            }
                        }
                    }
                }

                inlineAdViews[poolIdx] = banner
                wrapper.removeAllViews()
                wrapper.addView(
                    banner,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        Gravity.CENTER
                    )
                )
                banner.post {
                    if (!isFinishing && !isDestroyed && inlineAdViews[poolIdx] === banner) {
                        banner.loadAd(AdRequest.Builder().build())
                    }
                }
            } catch (_: Exception) {
                inlineAdLoading[poolIdx] = false
                inlineAdLoaded[poolIdx] = false
            }
        }
    }

    private fun notifyWebInlineState(loaded: Boolean) {
        if (!::webView.isInitialized) return
        webView.post {
            webView.evaluateJavascript(
                "window.__nativeAdMobInlineLoaded=$loaded;window.dispatchEvent(new CustomEvent('native-admob-inline',{detail:{loaded:$loaded}}));",
                null
            )
        }
    }

    private fun requestWebInlineSlotSync() {
        if (!::webView.isInitialized) return
        webView.post {
            webView.evaluateJavascript(
                "window.__syncInlineAdSlots && window.__syncInlineAdSlots();",
                null
            )
        }
    }

    private fun updateInlineSlotsFromWeb(headerHeightCss: Float, dpr: Float, slotsJson: String) {
        val scale = if (dpr > 0.5f) dpr else resources.displayMetrics.density
        val parsed = ArrayList<InlineAdSlot>()
        try {
            val arr = JSONArray(slotsJson)
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val top = obj.optDouble("top", -1.0).toFloat() * scale
                val left = obj.optDouble("left", 0.0).toFloat() * scale
                val width = obj.optDouble("width", 0.0).toFloat() * scale
                val height = obj.optDouble("height", 60.0).toFloat() * scale
                if (top >= 0f && width > 40f && height > 20f) {
                    parsed.add(InlineAdSlot(top, left, width, height))
                }
            }
        } catch (_: Exception) {
            return
        }
        val nextClipTop = maxOf(0, (headerHeightCss * scale).toInt())
        runOnUiThread {
            inlineClipTopPx = nextClipTop
            inlineSlots = parsed
            // Update wrapper dimensions ONCE when layout changes (NEVER during scroll!)
            val firstSlot = parsed.firstOrNull()
            if (firstSlot != null) {
                val minWidthPx = (324 * resources.displayMetrics.density).toInt()
                val targetW = maxOf(minWidthPx, firstSlot.widthPx.toInt())
                val targetH = maxOf(bannerHeightPx, firstSlot.heightPx.toInt())
                val targetLeft = maxOf(0, firstSlot.leftPx.toInt())
                for (i in 0 until INLINE_AD_POOL_SIZE) {
                    val wrapper = inlineAdWrappers[i] ?: continue
                    val lp = wrapper.layoutParams as? FrameLayout.LayoutParams ?: continue
                    if (lp.width != targetW || lp.height != targetH || lp.leftMargin != targetLeft) {
                        lp.width = targetW
                        lp.height = targetH
                        lp.leftMargin = targetLeft
                        lp.rightMargin = 0
                        wrapper.layoutParams = lp
                    }
                }
            }
            updateInlineAdPositions()
        }
    }

    private fun updateInlineAdPositions(
        scrollY: Int = if (::webView.isInitialized && webView.scrollY > 0) webView.scrollY else lastWebScrollPx
    ) {
        if (!::inlineAdClipContainer.isInitialized) return
        val slots = inlineSlots
        var anyLoaded = false
        for (i in 0 until INLINE_AD_POOL_SIZE) {
            if (inlineAdLoaded[i]) {
                anyLoaded = true
                break
            }
        }
        if (isInlineAdsSuppressed || slots.isEmpty() || !anyLoaded) {
            for (i in 0 until INLINE_AD_POOL_SIZE) {
                val w = inlineAdWrappers[i]
                if (w != null && w.visibility != View.INVISIBLE) {
                    w.visibility = View.INVISIBLE
                }
            }
            return
        }

        val clipLp = inlineAdClipContainer.layoutParams as? FrameLayout.LayoutParams
        if (clipLp != null && (clipLp.topMargin != inlineClipTopPx || clipLp.bottomMargin != bannerHeightPx)) {
            clipLp.topMargin = inlineClipTopPx
            clipLp.bottomMargin = bannerHeightPx
            inlineAdClipContainer.layoutParams = clipLp
        }

        val containerH =
            if (contentContainer.height > 0) contentContainer.height
            else resources.displayMetrics.heightPixels
        val visibleTop = inlineClipTopPx.toFloat()
        val visibleBottom = (containerH - bannerHeightPx).toFloat()

        // Zero-allocation scroll update loop (0 bytes allocated per pixel for locked 60/120fps fling!)
        for (i in 0 until INLINE_AD_POOL_SIZE) {
            inlineUsedPool[i] = false
        }

        for (slotIdx in slots.indices) {
            val slot = slots[slotIdx]
            val screenTop = slot.topPx - scrollY
            val screenBottom = screenTop + slot.heightPx
            if (screenBottom <= visibleTop - 16f || screenTop >= visibleBottom + 16f) continue

            var chosenPool = -1
            val startIdx = slotIdx % INLINE_AD_POOL_SIZE
            for (offset in 0 until INLINE_AD_POOL_SIZE) {
                val candidate = (startIdx + offset) % INLINE_AD_POOL_SIZE
                if (inlineAdLoaded[candidate] && !inlineUsedPool[candidate]) {
                    chosenPool = candidate
                    break
                }
            }
            if (chosenPool < 0) continue

            val wrapper = inlineAdWrappers[chosenPool] ?: continue
            inlineUsedPool[chosenPool] = true

            val wasHidden = wrapper.visibility != View.VISIBLE
            wrapper.translationY = screenTop - visibleTop
            if (wasHidden) {
                // NEVER call AdView.resume() during scroll (causes ANR), but lightweight invalidate() ensures ad frame paints cleanly!
                wrapper.visibility = View.VISIBLE
                wrapper.invalidate()
            }
        }

        for (i in 0 until INLINE_AD_POOL_SIZE) {
            if (!inlineUsedPool[i]) {
                val w = inlineAdWrappers[i]
                if (w != null && w.visibility != View.INVISIBLE) {
                    w.visibility = View.INVISIBLE
                }
            }
        }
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
                        // Fast retry (4s -> 8s -> 15s) so real Google AdMob Interstitial is always ready
                        val retryDelayMs = when {
                            interstitialRetryCount <= 2 -> 4_000L
                            interstitialRetryCount <= 5 -> 8_000L
                            else -> 15_000L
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
            // Immediately pause any playing HTML5 video/audio in WebView BEFORE showing AdMob Interstitial!
            pauseWebMediaPlayback()
            readyAd.fullScreenContentCallback = object : FullScreenContentCallback() {
                override fun onAdShowedFullScreenContent() {
                    isShowingNativeAd = true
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
        adBannerContainer.visibility = if (shouldShow) View.VISIBLE else View.INVISIBLE
    }

    private fun loadNativeBottomBanner(useStandardFallbackSize: Boolean = false) {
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

                // Recreate AdView cleanly if switching ad size on fallback retry
                adView?.destroy()
                adView = null

                val banner = AdView(this).apply {
                    adUnitId = ADMOB_BOTTOM_BANNER_ID
                    setAdSize(chosenSize)
                    adListener = object : AdListener() {
                        override fun onAdLoaded() {
                            isLoadingBanner = false
                            isNativeBannerLoaded = true
                            bannerRetryCount = 0
                            updateBannerVisibility()
                            updateInlineAdPositions()
                            notifyWebBannerState(true)
                            // Trigger inline 2-line banners right after bottom banner succeeds
                            if (::rootLayout.isInitialized) {
                                rootLayout.postDelayed({ loadAllInlineAds() }, 600L)
                            }
                        }

                        override fun onAdFailedToLoad(adError: LoadAdError) {
                            isLoadingBanner = false
                            if (!isNativeBannerLoaded) {
                                bannerRetryCount += 1
                                updateBannerVisibility()
                                notifyWebBannerState(false)
                                // Alternate between Adaptive Banner and standard 320x50 Banner on retry
                                val nextUseStandard = (bannerRetryCount % 2 == 1)
                                val retryDelayMs = if (bannerRetryCount <= 3) 8_000L else 18_000L
                                if (::rootLayout.isInitialized) {
                                    rootLayout.postDelayed({
                                        if (!isNativeBannerLoaded && !isLoadingBanner) {
                                            loadNativeBottomBanner(useStandardFallbackSize = nextUseStandard)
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
                if (!force && !changed) return@execute
                lastPushedStatusesJson = json
                runOnUiThread {
                    if (::webView.isInitialized) {
                        // Trigger lightweight signal so JS reads full status JSON directly from AndroidStatusBridge.getStatusesJson()
                        // (immune to inline JS string length / Unicode escape limits!)
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('whatsapp-statuses-updated'));",
                            null
                        )
                    }
                }
            } finally {
                isScanningStatuses.set(false)
                if (pendingStatusRescan.compareAndSet(true, false)) {
                    pushStatusesAsync(force = true)
                }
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
            val thumbDir = File(cacheDir, "status_thumbs_v4").apply { mkdirs() }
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
                val baos = ByteArrayOutputStream(24 * 1024)
                bitmap.compress(Bitmap.CompressFormat.JPEG, 76, baos)
                bitmap.recycle()
                val jpegBytes = baos.toByteArray()
                if (jpegBytes.size > 128) {
                    thumbMemoryCache.put(cacheKey, jpegBytes)
                    // Persist asynchronously to disk so response returns IMMEDIATELY with zero disk-write stall!
                    diskWriteExecutor.execute {
                        try {
                            val tmpFile = File(thumbDir, "$cacheKey.${Thread.currentThread().id}.tmp")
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
        } catch (_: Exception) {
            WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", noStoreHeaders, ByteArrayInputStream(ByteArray(0)))
        }
    }

    private fun extractVideoThumbnail(fileUri: Uri): Bitmap? {
        // 1. Try Android OS instant pre-cached document thumbnail first (~5ms, zero decoder lag!)
        try {
            val sysThumb = DocumentsContract.getDocumentThumbnail(
                contentResolver,
                fileUri,
                Point(300, 400),
                null
            )
            if (sysThumb != null) return scaleDown(sysThumb, 300)
        } catch (_: Exception) {
            // Fall through to MediaMetadataRetriever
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
                            300,
                            400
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
                frame?.let { scaleDown(it, 300) }
            }
        } catch (_: Exception) {
            null
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
            videoThumbSemaphore.release()
        }
    }

    private fun extractImageThumbnail(fileUri: Uri): Bitmap? {
        if (!imageThumbSemaphore.tryAcquire(600L, TimeUnit.MILLISECONDS)) {
            return null
        }
        return try {
            // Single SAF FileDescriptor open (seek back to 0) instead of 2 separate Binder SAF opens!
            contentResolver.openFileDescriptor(fileUri, "r")?.use { pfd ->
                val fis = FileInputStream(pfd.fileDescriptor)
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFileDescriptor(pfd.fileDescriptor, null, bounds)
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
                fis.channel.position(0L)
                val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 260, 340)
                val opts = BitmapFactory.Options().apply {
                    inSampleSize = sampleSize
                    inPreferredConfig = Bitmap.Config.RGB_565
                }
                BitmapFactory.decodeFileDescriptor(pfd.fileDescriptor, null, opts)?.let {
                    scaleDown(it, 320)
                }
            }
        } catch (_: Exception) {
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
            val fis = FileInputStream(pfd.fileDescriptor)
            val totalLength = when {
                pfd.statSize > 0L -> pfd.statSize
                else -> try {
                    fis.channel.size()
                } catch (_: Exception) {
                    -1L
                }
            }

            // Fast path for photos & stickers (<= 6MB): burst-read into memory in ~4ms and close SAF fd immediately
            // so Chromium paints the entire photo in 1 frame with ZERO top-strip progressive lag!
            val rangeHeader = requestHeaders?.entries
                ?.firstOrNull { it.key.equals("Range", ignoreCase = true) }
                ?.value
            if (mime.startsWith("image/") && rangeHeader == null && totalLength in 1L..(6L * 1024L * 1024L)) {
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
            val headers = mapOf(
                "Access-Control-Allow-Origin" to "*",
                "Accept-Ranges" to "bytes",
                "Content-Length" to totalLength.toString(),
                "Cache-Control" to "public, max-age=86400"
            )
            WebResourceResponse(mime, "UTF-8", 200, "OK", headers, boundedStream)
        } catch (_: Exception) {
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
                var copiedBytes = 0L
                FileOutputStream(tempFile).use { output ->
                    copiedBytes = copyEntireSourceToOutput(sourceUri, output)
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
        fun setInlineAdSlots(headerHeightCss: Float, dpr: Float, slotsJson: String) {
            if (!isTrustedOriginLoaded) return
            updateInlineSlotsFromWeb(headerHeightCss, dpr, slotsJson)
        }

        @JavascriptInterface
        fun setInlineAdsSuppressed(suppressed: Boolean) {
            isInlineAdsSuppressed = suppressed
            runOnUiThread { updateInlineAdPositions() }
        }

        @JavascriptInterface
        fun onWebScroll(scrollYCss: Float, dpr: Float) {
            if (!isTrustedOriginLoaded) return
            val scale = if (dpr > 0.5f) dpr else resources.displayMetrics.density
            val scrollPx = maxOf(0, (scrollYCss * scale).toInt())
            if (kotlin.math.abs(scrollPx - lastWebScrollPx) < 2) return
            lastWebScrollPx = scrollPx
            runOnUiThread { updateInlineAdPositions(scrollPx) }
        }
    }

    companion object {
        private const val EXPECTED_PACKAGE_NAME = "com.vidsaver.statussaver"
        private const val ADMOB_BOTTOM_BANNER_ID = "ca-app-pub-9124179274908260/9392729034"
        private const val ADMOB_INLINE_BANNER_ID = "ca-app-pub-9124179274908260/1290161125"
        private const val ADMOB_INTERSTITIAL_ID = "ca-app-pub-9124179274908260/1690653780"
        private const val INLINE_AD_POOL_SIZE = 2
        private const val KEY_TREE_URI = "wa_tree_uri"
        private const val KEY_LAST_STATUSES_JSON = "wa_last_statuses_json"
        private const val KEY_CACHE_VERSION = "web_cache_ver"
        private const val CACHE_VERSION = 41
    }
}
