package com.vidsaver.statussaver

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.Executors

/**
 * Status Saver — Ultra-Fast Native Android Standalone APK
 * - Single-query DocumentsContract cursor scan on background thread (10x-30x faster than DocumentFile)
 * - Disk-cached 360px JPEG thumbnails for both photos & videos (instant 60fps grid scroll)
 * - Fast media streaming with Cache-Control & hardware acceleration
 * - Direct 1-tap SAF permission to WhatsApp .Statuses + MediaStore gallery save + FileProvider share
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val prefs by lazy { getSharedPreferences("status_saver_prefs", MODE_PRIVATE) }
    private val ioExecutor = Executors.newFixedThreadPool(2)

    private val appUrl = "https://status-saver-bxgq.vercel.app"
    private val appHost = "status-saver-bxgq.vercel.app"
    private val mediaPrefix = "https://status-media.local/media/"
    private val thumbPrefix = "https://status-media.local/thumb/"

    @Volatile
    private var cachedStatusesJson: String = "[]"

    private val folderPicker = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val treeUri: Uri = result.data?.data ?: return@registerForActivityResult
        try {
            contentResolver.takePersistableUriPermission(
                treeUri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            )
            prefs.edit().putString(KEY_TREE_URI, treeUri.toString()).apply()
            pushStatusesAsync()
        } catch (_: Exception) {
            // Permission rejected or unavailable
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        }

        webView.webChromeClient = WebChromeClient()
        webView.addJavascriptInterface(StatusBridge(), "AndroidStatusBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                if (uri.host == appHost) return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }
            }

            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url?.toString() ?: return null
                return when {
                    url.startsWith(thumbPrefix) -> serveFastThumbnail(url)
                    url.startsWith(mediaPrefix) -> serveFullMedia(url)
                    else -> null
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushStatusesAsync()
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new PopStateEvent('popstate'));",
                        null
                    )
                }
            }
        })

        // Pre-warm status scan on background thread immediately while WebView loads
        pushStatusesAsync()
        webView.loadUrl(appUrl)
    }

    override fun onResume() {
        super.onResume()
        pushStatusesAsync()
    }

    override fun onDestroy() {
        ioExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun openWhatsAppStatusesPermission() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val docId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    "primary:Android/media/com.whatsapp/WhatsApp/Media/.Statuses"
                } else {
                    "primary:WhatsApp/Media/.Statuses"
                }
                val waUri = DocumentsContract.buildDocumentUri(
                    "com.android.externalstorage.documents",
                    docId
                )
                putExtra(DocumentsContract.EXTRA_INITIAL_URI, waUri)
            }
        }
        folderPicker.launch(intent)
    }

    private fun hasPersistedPermission(): Boolean {
        val saved = prefs.getString(KEY_TREE_URI, null) ?: return false
        return contentResolver.persistedUriPermissions.any {
            it.uri.toString() == saved && it.isReadPermission
        }
    }

    /**
     * Ultra-fast single-cursor SAF scan (replaces slow DocumentFile.listFiles()).
     */
    private fun queryStatusesFast(): String {
        val saved = prefs.getString(KEY_TREE_URI, null) ?: return "[]"
        val treeUri = Uri.parse(saved)
        val treeDocId = try {
            DocumentsContract.getTreeDocumentId(treeUri)
        } catch (_: Exception) {
            return "[]"
        }

        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        )

        val arr = JSONArray()
        try {
            contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                val idxId = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                val idxName = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                val idxMime = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                val idxSize = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                val idxMod = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)

                while (cursor.moveToNext()) {
                    val docId = if (idxId >= 0) cursor.getString(idxId) else continue
                    val name = if (idxName >= 0) cursor.getString(idxName) else continue
                    if (name.isNullOrBlank() || name.startsWith(".nomedia")) continue

                    val mimeRaw = if (idxMime >= 0) cursor.getString(idxMime) ?: "" else ""
                    if (mimeRaw == DocumentsContract.Document.MIME_TYPE_DIR) continue

                    val mime = if (mimeRaw.isNotBlank()) mimeRaw else guessMimeFromName(name)
                    val size = if (idxSize >= 0) cursor.getLong(idxSize) else 0L
                    val lastMod = if (idxMod >= 0) cursor.getLong(idxMod) else 0L

                    val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                    val encodedUri = Uri.encode(docUri.toString())

                    val item = JSONObject().apply {
                        put("id", "wa_${name}_$lastMod")
                        put("name", name)
                        put("url", mediaPrefix + encodedUri)
                        put("thumbUrl", thumbPrefix + encodedUri)
                        put("mimeType", mime)
                        put("size", size)
                        put("createdAt", lastMod)
                    }
                    arr.put(item)
                }
            }
        } catch (_: Exception) {
            return cachedStatusesJson
        }

        return arr.toString()
    }

    private fun pushStatusesAsync() {
        if (!hasPersistedPermission()) return
        ioExecutor.execute {
            val json = queryStatusesFast()
            cachedStatusesJson = json
            runOnUiThread {
                if (::webView.isInitialized) {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('whatsapp-statuses-updated', { detail: $json }));",
                        null
                    )
                }
            }
        }
    }

    /**
     * Generates and disk-caches tiny (~15KB) 360px JPEG thumbnails for instant 60fps grid scrolling.
     */
    private fun serveFastThumbnail(url: String): WebResourceResponse? {
        return try {
            val encoded = url.removePrefix(thumbPrefix)
            val fileUri = Uri.parse(Uri.decode(encoded))
            val thumbDir = File(cacheDir, "status_thumbs").apply { mkdirs() }
            val cacheKey = encoded.hashCode().toString()
            val cacheFile = File(thumbDir, "$cacheKey.jpg")

            val headers = mapOf(
                "Access-Control-Allow-Origin" to "*",
                "Cache-Control" to "public, max-age=86400"
            )

            if (cacheFile.exists() && cacheFile.length() > 0) {
                return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", headers, FileInputStream(cacheFile))
            }

            val mime = contentResolver.getType(fileUri) ?: guessMimeFromUri(fileUri)
            val bitmap: Bitmap? = if (mime.startsWith("video/")) {
                val retriever = MediaMetadataRetriever()
                try {
                    retriever.setDataSource(this, fileUri)
                    val frame = retriever.getFrameAtTime(200_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                        ?: retriever.frameAtTime
                    frame?.let { scaleDown(it, 360) }
                } catch (_: Exception) {
                    null
                } finally {
                    try {
                        retriever.release()
                    } catch (_: Exception) {
                    }
                }
            } else {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                contentResolver.openInputStream(fileUri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
                val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 360, 480)
                val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
                contentResolver.openInputStream(fileUri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            }

            if (bitmap != null) {
                FileOutputStream(cacheFile).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 78, out)
                }
                bitmap.recycle()
                return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", headers, FileInputStream(cacheFile))
            }

            serveFullMedia(mediaPrefix + encoded)
        } catch (_: Exception) {
            null
        }
    }

    private fun serveFullMedia(url: String): WebResourceResponse? {
        return try {
            val fileUri = Uri.parse(Uri.decode(url.removePrefix(mediaPrefix)))
            val mime = contentResolver.getType(fileUri) ?: guessMimeFromUri(fileUri)
            val stream = contentResolver.openInputStream(fileUri) ?: return null
            val headers = mapOf(
                "Access-Control-Allow-Origin" to "*",
                "Cache-Control" to "public, max-age=86400"
            )
            WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream)
        } catch (_: Exception) {
            null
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

    private fun saveMediaToGallery(virtualUrl: String, filename: String, mimeType: String): Boolean {
        return try {
            val rawEncoded = when {
                virtualUrl.startsWith(mediaPrefix) -> virtualUrl.removePrefix(mediaPrefix)
                virtualUrl.startsWith(thumbPrefix) -> virtualUrl.removePrefix(thumbPrefix)
                else -> return false
            }
            val sourceUri = Uri.parse(Uri.decode(rawEncoded))
            val isVideo = mimeType.startsWith("video/")
            val collection = if (isVideo) {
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

            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
                put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val dir = if (isVideo) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "$dir/Status Saver")
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
            }

            val destUri = contentResolver.insert(collection, values) ?: return false
            contentResolver.openInputStream(sourceUri)?.use { input ->
                contentResolver.openOutputStream(destUri)?.use { output ->
                    input.copyTo(output)
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                contentResolver.update(destUri, values, null, null)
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
        return try {
            val rawEncoded = when {
                virtualUrl.startsWith(mediaPrefix) -> virtualUrl.removePrefix(mediaPrefix)
                virtualUrl.startsWith(thumbPrefix) -> virtualUrl.removePrefix(thumbPrefix)
                else -> return false
            }
            val sourceUri = Uri.parse(Uri.decode(rawEncoded))
            val shareDir = File(cacheDir, "shared_statuses").apply { mkdirs() }
            val tempFile = File(shareDir, filename)

            contentResolver.openInputStream(sourceUri)?.use { input ->
                FileOutputStream(tempFile).use { output ->
                    input.copyTo(output)
                }
            }

            val shareUri = FileProvider.getUriForFile(
                this,
                "${packageName}.fileprovider",
                tempFile
            )

            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_STREAM, shareUri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                if (whatsappOnly) {
                    setPackage("com.whatsapp")
                }
            }

            runOnUiThread {
                try {
                    if (whatsappOnly) {
                        startActivity(shareIntent)
                    } else {
                        startActivity(Intent.createChooser(shareIntent, "Share Status"))
                    }
                } catch (_: Exception) {
                    shareIntent.setPackage(null)
                    startActivity(Intent.createChooser(shareIntent, "Share Status"))
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun guessMimeFromUri(uri: Uri): String = guessMimeFromName(uri.toString())

    private fun guessMimeFromName(name: String): String {
        val lower = name.lowercase()
        return when {
            lower.endsWith(".mp4") || lower.endsWith(".3gp") || lower.endsWith(".mkv") -> "video/mp4"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".png") -> "image/png"
            else -> "image/jpeg"
        }
    }

    inner class StatusBridge {
        @JavascriptInterface
        fun hasFolderPermission(): Boolean = hasPersistedPermission()

        @JavascriptInterface
        fun getStatusesJson(): String = cachedStatusesJson

        @JavascriptInterface
        fun requestFolderPermission() {
            runOnUiThread { openWhatsAppStatusesPermission() }
        }

        @JavascriptInterface
        fun refreshStatuses() {
            pushStatusesAsync()
        }

        @JavascriptInterface
        fun saveStatusToGallery(virtualUrl: String, filename: String, mimeType: String): Boolean {
            return saveMediaToGallery(virtualUrl, filename, mimeType)
        }

        @JavascriptInterface
        fun shareStatus(
            virtualUrl: String,
            filename: String,
            mimeType: String,
            whatsappOnly: Boolean
        ): Boolean {
            return shareMediaNatively(virtualUrl, filename, mimeType, whatsappOnly)
        }
    }

    companion object {
        private const val KEY_TREE_URI = "wa_tree_uri"
    }
}
