package com.vidsaver.statussaver

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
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
import androidx.documentfile.provider.DocumentFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

/**
 * Status Saver — Native Android Standalone APK (Zero Chrome URL bar)
 * - Direct Android 11–15 SAF folder permission pre-navigated to WhatsApp .Statuses
 * - Automatic real-time sync on resume & pull-to-refresh
 * - Direct MediaStore phone gallery save + native Share & WhatsApp Reshare
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val prefs by lazy { getSharedPreferences("status_saver_prefs", MODE_PRIVATE) }

    // Live Status Saver UI URL hosted on Vercel
    private val appUrl = "https://status-saver-bxgq.vercel.app"
    private val appHost = "status-saver-bxgq.vercel.app"
    private val virtualMediaOrigin = "https://status-media.local/"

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
            pushStatusesToWeb()
        } catch (_: Exception) {
            // Permission rejected or unavailable
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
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
                // Keep app navigation inside native WebView; open external ad/store links externally
                if (uri.host == appHost) {
                    return false
                }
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
                if (!url.startsWith(virtualMediaOrigin)) return null
                return try {
                    val fileUri = Uri.parse(Uri.decode(url.removePrefix(virtualMediaOrigin)))
                    val mime = contentResolver.getType(fileUri) ?: guessMimeFromUri(fileUri)
                    val stream = contentResolver.openInputStream(fileUri) ?: return null
                    val headers = mapOf(
                        "Access-Control-Allow-Origin" to "*",
                        "Cache-Control" to "no-cache"
                    )
                    WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream)
                } catch (_: Exception) {
                    null
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushStatusesToWeb()
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    // Trigger the app's Exit Confirmation Ad dialog cleanly
                    webView.evaluateJavascript("window.dispatchEvent(new PopStateEvent('popstate'));", null)
                }
            }
        })

        webView.loadUrl(appUrl)
    }

    override fun onResume() {
        super.onResume()
        pushStatusesToWeb()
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

    private fun readStatusesJson(): String {
        val saved = prefs.getString(KEY_TREE_URI, null) ?: return "[]"
        val tree = DocumentFile.fromTreeUri(this, Uri.parse(saved)) ?: return "[]"
        val arr = JSONArray()
        for (doc in tree.listFiles()) {
            val name = doc.name ?: continue
            if (!doc.isFile || name.startsWith(".nomedia")) continue
            val item = JSONObject().apply {
                put("id", "wa_${name}_${doc.lastModified()}")
                put("name", name)
                put("url", virtualMediaOrigin + Uri.encode(doc.uri.toString()))
                put("mimeType", doc.type ?: guessMimeFromName(name))
                put("size", doc.length())
                put("createdAt", doc.lastModified())
            }
            arr.put(item)
        }
        return arr.toString()
    }

    private fun pushStatusesToWeb() {
        if (!hasPersistedPermission()) return
        val json = readStatusesJson()
        runOnUiThread {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('whatsapp-statuses-updated', { detail: $json }));",
                null
            )
        }
    }

    private fun saveMediaToGallery(virtualUrl: String, filename: String, mimeType: String): Boolean {
        return try {
            if (!virtualUrl.startsWith(virtualMediaOrigin)) return false
            val sourceUri = Uri.parse(Uri.decode(virtualUrl.removePrefix(virtualMediaOrigin)))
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
            if (!virtualUrl.startsWith(virtualMediaOrigin)) return false
            val sourceUri = Uri.parse(Uri.decode(virtualUrl.removePrefix(virtualMediaOrigin)))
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
                    // Fallback to system chooser if WhatsApp package is unavailable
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
        fun getStatusesJson(): String = readStatusesJson()

        @JavascriptInterface
        fun requestFolderPermission() {
            runOnUiThread { openWhatsAppStatusesPermission() }
        }

        @JavascriptInterface
        fun refreshStatuses() {
            pushStatusesToWeb()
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
