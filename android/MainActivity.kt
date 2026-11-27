package `in`.vidsaver.statussaver

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.documentfile.provider.DocumentFile
import org.json.JSONArray
import org.json.JSONObject

/**
 * Native Android Standalone APK Wrapper (Zero Chrome URL bar, direct .apk install)
 * Grants real Android 11+ SAF permission to WhatsApp .Statuses folder and pushes
 * viewed status photos, videos, and stickers into the Status Saver UI in real time.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val prefs by lazy { getSharedPreferences("status_saver_prefs", MODE_PRIVATE) }
    private val appUrl = "https://status-saver-bxgq.vercel.app"
    private val virtualHost = "https://local-status.internal/"

    private val folderPicker = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val treeUri: Uri = result.data?.data ?: return@registerForActivityResult
        contentResolver.takePersistableUriPermission(
            treeUri,
            Intent.FLAG_GRANT_READ_URI_PERMISSION
        )
        prefs.edit().putString("wa_tree_uri", treeUri.toString()).apply()
        pushStatusesToWeb()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
        }

        webView.addJavascriptInterface(StatusBridge(), "AndroidStatusBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url?.toString() ?: return null
                if (!url.startsWith(virtualHost)) return null
                val encodedUri = url.removePrefix(virtualHost)
                val fileUri = Uri.parse(Uri.decode(encodedUri))
                val mime = contentResolver.getType(fileUri) ?: "application/octet-stream"
                val stream = contentResolver.openInputStream(fileUri) ?: return null
                return WebResourceResponse(mime, "UTF-8", stream)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pushStatusesToWeb()
            }
        }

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
                val waUri = Uri.parse(
                    "content://com.android.externalstorage.documents/document/primary:Android%2Fmedia%2Fcom.whatsapp%2FWhatsApp%2FMedia%2F.Statuses"
                )
                putExtra(DocumentsContract.EXTRA_INITIAL_URI, waUri)
            }
        }
        folderPicker.launch(intent)
    }

    private fun readStatusesJson(): String {
        val saved = prefs.getString("wa_tree_uri", null) ?: return "[]"
        val tree = DocumentFile.fromTreeUri(this, Uri.parse(saved)) ?: return "[]"
        val arr = JSONArray()
        for (doc in tree.listFiles()) {
            val name = doc.name ?: continue
            if (!doc.isFile || name.startsWith(".nomedia")) continue
            val item = JSONObject().apply {
                put("id", "wa_${name}_${doc.lastModified()}")
                put("name", name)
                put("url", virtualHost + Uri.encode(doc.uri.toString()))
                put("mimeType", doc.type ?: "")
                put("size", doc.length())
                put("createdAt", doc.lastModified())
            }
            arr.put(item)
        }
        return arr.toString()
    }

    private fun pushStatusesToWeb() {
        val json = readStatusesJson()
        runOnUiThread {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('whatsapp-statuses-updated', { detail: $json }));",
                null
            )
        }
    }

    inner class StatusBridge {
        @JavascriptInterface
        fun hasFolderPermission(): Boolean = prefs.getString("wa_tree_uri", null) != null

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
    }
}
