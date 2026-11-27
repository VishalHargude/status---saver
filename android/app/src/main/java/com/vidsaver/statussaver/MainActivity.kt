package com.vidsaver.statussaver

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Point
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
import java.io.InputStream
import java.util.concurrent.Executors

/**
 * Status Saver — Ultra-Fast Native Android Standalone APK
 * - Single-cursor DocumentsContract SAF scan on background thread
 * - Reliable Android 10–15 Video & Photo thumbnails (ParcelFileDescriptor + DocumentsContract thumbnail)
 * - Full HTTP 206 Partial Content Range streaming for instant <video> preview & playback
 * - Direct MediaStore gallery save + FileProvider WhatsApp Share/Reshare
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val prefs by lazy { getSharedPreferences("status_saver_prefs", MODE_PRIVATE) }
    private val ioExecutor = Executors.newFixedThreadPool(3)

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
            cacheMode = WebSettings.LOAD_NO_CACHE
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        }

        // Clear any stale cached HTML/JS from older app installs once on launch
        webView.clearCache(true)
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
                    url.startsWith(mediaPrefix) -> serveFullMedia(url, request.requestHeaders)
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
     * Ultra-fast single-cursor SAF scan.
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
     * Generates and disk-caches fast (~15KB) 360px JPEG thumbnails for BOTH photos & videos.
     * Uses ParcelFileDescriptor + DocumentsContract.getDocumentThumbnail for 100% Android 10–15 SAF reliability.
     */
    private fun serveFastThumbnail(url: String): WebResourceResponse {
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "public, max-age=86400"
        )
        return try {
            val encoded = url.removePrefix(thumbPrefix)
            val fileUri = Uri.parse(Uri.decode(encoded))
            val thumbDir = File(cacheDir, "status_thumbs_v2").apply { mkdirs() }
            val cacheKey = encoded.hashCode().toString()
            val cacheFile = File(thumbDir, "$cacheKey.jpg")

            if (cacheFile.exists() && cacheFile.length() > 0) {
                return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", headers, FileInputStream(cacheFile))
            }

            val mime = contentResolver.getType(fileUri) ?: guessMimeFromUri(fileUri)
            val bitmap: Bitmap? = if (mime.startsWith("video/")) {
                extractVideoThumbnail(fileUri)
            } else {
                extractImageThumbnail(fileUri)
            }

            if (bitmap != null) {
                FileOutputStream(cacheFile).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 80, out)
                }
                bitmap.recycle()
                return WebResourceResponse("image/jpeg", "UTF-8", 200, "OK", headers, FileInputStream(cacheFile))
            }

            // Never return video/mp4 bytes to an <img> thumbnail request; return 404 so UI falls back to <video>
            if (mime.startsWith("video/")) {
                WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers, ByteArrayInputStream(ByteArray(0)))
            } else {
                serveFullMedia(mediaPrefix + encoded, null)
                    ?: WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers, ByteArrayInputStream(ByteArray(0)))
            }
        } catch (_: Exception) {
            WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers, ByteArrayInputStream(ByteArray(0)))
        }
    }

    private fun extractVideoThumbnail(fileUri: Uri): Bitmap? {
        // Method 1: MediaMetadataRetriever with ParcelFileDescriptor (most reliable for SAF .Statuses on Android 11–15)
        val retriever = MediaMetadataRetriever()
        try {
            contentResolver.openFileDescriptor(fileUri, "r")?.use { pfd ->
                retriever.setDataSource(pfd.fileDescriptor)
                val frame = retriever.getFrameAtTime(500_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    ?: retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                    ?: retriever.frameAtTime
                if (frame != null) return scaleDown(frame, 420)
            }
        } catch (_: Exception) {
            // Try Method 2 below
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }

        // Method 2: Android system DocumentsContract thumbnail provider
        return try {
            val sysThumb = DocumentsContract.getDocumentThumbnail(
                contentResolver,
                fileUri,
                Point(360, 480),
                null
            )
            sysThumb?.let { scaleDown(it, 420) }
        } catch (_: Exception) {
            null
        }
    }

    private fun extractImageThumbnail(fileUri: Uri): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(fileUri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, 360, 480)
            val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            contentResolver.openInputStream(fileUri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Full HTTP Byte-Range (206 Partial Content) streaming so <video> preview, playback, and seeking work instantly!
     */
    private fun serveFullMedia(
        url: String,
        requestHeaders: Map<String, String>?
    ): WebResourceResponse? {
        return try {
            val fileUri = Uri.parse(Uri.decode(url.removePrefix(mediaPrefix)))
            val mime = contentResolver.getType(fileUri) ?: guessMimeFromUri(fileUri)
            val pfd = contentResolver.openFileDescriptor(fileUri, "r") ?: return null
            val totalLength = pfd.statSize

            if (totalLength <= 0L) {
                val stream = FileInputStream(pfd.fileDescriptor)
                val headers = mapOf(
                    "Access-Control-Allow-Origin" to "*",
                    "Accept-Ranges" to "bytes",
                    "Cache-Control" to "public, max-age=86400"
                )
                return WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream)
            }

            val rangeHeader = requestHeaders?.entries
                ?.firstOrNull { it.key.equals("Range", ignoreCase = true) }
                ?.value

            if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
                val rangeSpec = rangeHeader.removePrefix("bytes=").substringBefore(",")
                val parts = rangeSpec.split("-")
                val start = parts.getOrNull(0)?.toLongOrNull() ?: 0L
                val rawEnd = parts.getOrNull(1)?.toLongOrNull()
                val end = (rawEnd ?: (totalLength - 1L)).coerceAtMost(totalLength - 1L)
                val chunkLength = (end - start + 1L).coerceAtLeast(1L)

                val fis = FileInputStream(pfd.fileDescriptor)
                if (start > 0L) {
                    fis.channel.position(start)
                }
                val boundedStream = BoundedFileInputStream(fis, pfd, chunkLength)

                val headers = mapOf(
                    "Access-Control-Allow-Origin" to "*",
                    "Accept-Ranges" to "bytes",
                    "Content-Range" to "bytes $start-$end/$totalLength",
                    "Content-Length" to chunkLength.toString(),
                    "Cache-Control" to "public, max-age=86400"
                )
                return WebResourceResponse(mime, "UTF-8", 206, "Partial Content", headers, boundedStream)
            }

            val fis = FileInputStream(pfd.fileDescriptor)
            val boundedStream = BoundedFileInputStream(fis, pfd, totalLength)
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
