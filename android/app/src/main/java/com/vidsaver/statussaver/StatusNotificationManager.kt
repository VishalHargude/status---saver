package com.vidsaver.statussaver

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * Battery-friendly, Play-Policy-safe Notification Manager for Status Saver:
 * 1) "Don't Miss Status!" alerts showing exact unseen photo/video/sticker counts + newest photo preview
 * 2) Beautiful Indian & Maharashtra Festival greeting notifications with custom rendered greeting cards
 */
object StatusNotificationManager {

    private const val PREFS_NAME = "status_saver_prefs"
    private const val KEY_TREE_URI = "wa_tree_uri"
    private const val KEY_SEEN_STATUS_KEYS = "notif_seen_status_keys"
    private const val KEY_UNSEEN_ENABLED = "notif_unseen_enabled"
    private const val KEY_FESTIVAL_ENABLED = "notif_festival_enabled"
    private const val KEY_LAST_UNSEEN_NOTIF_MS = "notif_last_unseen_ms"
    private const val KEY_LAST_UNSEEN_SIG = "notif_last_unseen_sig"
    private const val KEY_LAST_APP_OPEN_MS = "notif_last_app_open_ms"
    private const val KEY_LAST_FESTIVAL_DATE = "notif_last_festival_date"

    private const val CHANNEL_UNSEEN = "status_unseen_alerts"
    private const val CHANNEL_FESTIVAL = "festival_wishes_alerts"

    private const val NOTIF_ID_UNSEEN = 4101
    private const val NOTIF_ID_FESTIVAL = 4102
    private const val WORK_NAME = "status_saver_periodic_notifications"

    private const val MIN_UNSEEN_COOLDOWN_MS = 4 * 60 * 60 * 1000L // 4 hours between alerts
    private const val MIN_AWAY_BEFORE_ALERT_MS = 90 * 60 * 1000L   // 90 mins away from app

    private val SAFFRON_ACCENT = Color.parseColor("#EA580C")

    data class UnseenScanResult(
        val totalUnseen: Int,
        val photos: Int,
        val videos: Int,
        val stickers: Int,
        val signature: String,
        val newestImageUri: Uri?
    )

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

        val unseenChannel = NotificationChannel(
            CHANNEL_UNSEEN,
            "Don't Miss Status Alerts",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Smart reminders when you have unseen WhatsApp statuses before they disappear in 24 hours."
            enableLights(true)
            lightColor = SAFFRON_ACCENT
            setShowBadge(true)
        }

        val festivalChannel = NotificationChannel(
            CHANNEL_FESTIVAL,
            "Festival Wishes & Greetings",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Warm festival wishes and celebration cards for Indian & Maharashtra festivals."
            enableLights(true)
            lightColor = SAFFRON_ACCENT
            setShowBadge(true)
        }

        nm.createNotificationChannel(unseenChannel)
        nm.createNotificationChannel(festivalChannel)
    }

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun isUnseenEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_UNSEEN_ENABLED, true)
    }

    fun isFestivalEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_FESTIVAL_ENABLED, true)
    }

    fun setPreferences(context: Context, unseenEnabled: Boolean, festivalEnabled: Boolean) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putBoolean(KEY_UNSEEN_ENABLED, unseenEnabled)
            .putBoolean(KEY_FESTIVAL_ENABLED, festivalEnabled)
            .apply()
        if (!unseenEnabled) {
            cancelUnseenNotification(context)
        }
        if (unseenEnabled || festivalEnabled) {
            schedulePeriodicChecks(context)
        }
    }

    fun getPrefsJson(context: Context): String {
        val todayFestival = FestivalCalendar.getFestivalForDate()
        return JSONObject().apply {
            put("granted", hasNotificationPermission(context))
            put("unseenEnabled", isUnseenEnabled(context))
            put("festivalEnabled", isFestivalEnabled(context))
            put("todayFestivalTitle", todayFestival?.title ?: "")
        }.toString()
    }

    fun schedulePeriodicChecks(context: Context) {
        try {
            ensureChannels(context)
            val request = PeriodicWorkRequestBuilder<StatusCheckWorker>(
                3, TimeUnit.HOURS,
                30, TimeUnit.MINUTES
            ).build()
            WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                request
            )
        } catch (_: Throwable) {
        }
    }

    fun recordAppOpened(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putLong(KEY_LAST_APP_OPEN_MS, System.currentTimeMillis()).apply()
        cancelUnseenNotification(context)
    }

    fun cancelUnseenNotification(context: Context) {
        try {
            NotificationManagerCompat.from(context).cancel(NOTIF_ID_UNSEEN)
        } catch (_: Throwable) {
        }
    }

    /**
     * Marks all currently visible statuses in the gallery as "seen" so background notifications
     * ONLY count genuinely new, unseen statuses the user has not opened yet.
     */
    fun markStatusesSeen(context: Context, statusesJson: String) {
        if (statusesJson.length <= 2) return
        try {
            val arr = JSONArray(statusesJson)
            if (arr.length() == 0) return
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val existing = prefs.getStringSet(KEY_SEEN_STATUS_KEYS, null)?.toMutableSet() ?: LinkedHashSet()
            val freshKeys = ArrayList<String>(arr.length())
            var addedAny = false
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val name = obj.optString("name", "")
                val created = obj.optLong("createdAt", 0L)
                if (name.isNotBlank()) {
                    val key = "$name|$created"
                    freshKeys.add(key)
                    if (existing.add(key)) {
                        addedAny = true
                    }
                }
            }
            if (freshKeys.isEmpty()) return
            val now = System.currentTimeMillis()
            val lastOpen = prefs.getLong(KEY_LAST_APP_OPEN_MS, 0L)
            if (!addedAny && now - lastOpen < 60_000L) {
                cancelUnseenNotification(context)
                return
            }
            // Keep preferences compact (latest ~260 keys)
            val trimmed: Set<String> = if (existing.size > 260) {
                (freshKeys + existing.toList().takeLast(140)).toSet()
            } else {
                existing
            }
            prefs.edit()
                .putStringSet(KEY_SEEN_STATUS_KEYS, trimmed)
                .putLong(KEY_LAST_APP_OPEN_MS, now)
                .apply()
            cancelUnseenNotification(context)
        } catch (_: Throwable) {
        }
    }

    /**
     * Called by WorkManager every ~3 hours in the background.
     */
    fun runScheduledCheck(context: Context) {
        if (!hasNotificationPermission(context)) return
        ensureChannels(context)

        val cal = Calendar.getInstance()
        val hour = cal.get(Calendar.HOUR_OF_DAY)
        val minute = cal.get(Calendar.MINUTE)
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        // 1. Festival Greeting Notification (once per festival day, after 7:00 AM)
        if (isFestivalEnabled(context) && hour >= 7) {
            val todayKey = FestivalCalendar.getTodayDateKey(cal)
            val lastSentDate = prefs.getString(KEY_LAST_FESTIVAL_DATE, "") ?: ""
            if (lastSentDate != todayKey) {
                val todayFestival = FestivalCalendar.getFestivalForDate(cal)
                if (todayFestival != null) {
                    if (postFestivalNotification(context, todayFestival)) {
                        prefs.edit().putString(KEY_LAST_FESTIVAL_DATE, todayKey).apply()
                    }
                }
            }
        }

        // 2. Unseen Statuses Reminder ("Don't Miss Status!") — daytime only (8:00 AM - 9:30 PM)
        val inDaytime = (hour in 8..20) || (hour == 21 && minute <= 30)
        if (!isUnseenEnabled(context) || !inDaytime) return

        val now = System.currentTimeMillis()
        val lastAppOpen = prefs.getLong(KEY_LAST_APP_OPEN_MS, 0L)
        if (lastAppOpen > 0L && now - lastAppOpen < MIN_AWAY_BEFORE_ALERT_MS) return

        val lastAlertMs = prefs.getLong(KEY_LAST_UNSEEN_NOTIF_MS, 0L)
        if (lastAlertMs > 0L && now - lastAlertMs < MIN_UNSEEN_COOLDOWN_MS) return

        val scan = scanUnseenStatuses(context)
        if (scan.totalUnseen <= 0) return

        val lastSig = prefs.getString(KEY_LAST_UNSEEN_SIG, "") ?: ""
        if (scan.signature == lastSig && now - lastAlertMs < 12 * 60 * 60 * 1000L) return

        if (postUnseenStatusNotification(context, scan)) {
            prefs.edit()
                .putLong(KEY_LAST_UNSEEN_NOTIF_MS, now)
                .putString(KEY_LAST_UNSEEN_SIG, scan.signature)
                .apply()
        }
    }

    /**
     * Checks today's festival wish when the user opens the app (in case phone was off in morning).
     */
    fun checkTodayFestivalOnLaunch(context: Context) {
        if (!hasNotificationPermission(context) || !isFestivalEnabled(context)) return
        ensureChannels(context)
        val cal = Calendar.getInstance()
        val todayKey = FestivalCalendar.getTodayDateKey(cal)
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (prefs.getString(KEY_LAST_FESTIVAL_DATE, "") == todayKey) return
        val todayFestival = FestivalCalendar.getFestivalForDate(cal) ?: return
        if (postFestivalNotification(context, todayFestival)) {
            prefs.edit().putString(KEY_LAST_FESTIVAL_DATE, todayKey).apply()
        }
    }

    /**
     * Instant preview/test notifications triggered from Notification Settings modal.
     */
    fun sendPreviewNotification(context: Context, kind: String): Boolean {
        if (!hasNotificationPermission(context)) return false
        ensureChannels(context)
        return if (kind == "festival") {
            val fest = FestivalCalendar.getTodayOrNextFestival()
            postFestivalNotification(context, fest)
        } else {
            val scan = scanUnseenStatuses(context)
            val previewScan = if (scan.totalUnseen > 0) {
                scan
            } else {
                UnseenScanResult(
                    totalUnseen = 6,
                    photos = 4,
                    videos = 2,
                    stickers = 0,
                    signature = "preview",
                    newestImageUri = scan.newestImageUri
                )
            }
            postUnseenStatusNotification(context, previewScan)
        }
    }

    private fun buildLaunchPendingIntent(context: Context, requestCode: Int, target: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("notif_source", target)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getActivity(context, requestCode, intent, flags)
    }

    @SuppressLint("MissingPermission")
    private fun postUnseenStatusNotification(context: Context, scan: UnseenScanResult): Boolean {
        return try {
            val count = scan.totalUnseen
            val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
            val variant = ((System.currentTimeMillis() / 1000L) % 2L).toInt()

            val parts = ArrayList<String>(3)
            if (scan.photos > 0) parts.add("${scan.photos} ${if (scan.photos == 1) "Photo" else "Photos"}")
            if (scan.videos > 0) parts.add("${scan.videos} ${if (scan.videos == 1) "Video" else "Videos"}")
            if (scan.stickers > 0) parts.add("${scan.stickers} ${if (scan.stickers == 1) "Sticker" else "Stickers"}")
            val breakdown = if (parts.isNotEmpty()) parts.joinToString(" • ") else "$count new statuses"

            val title = when {
                count == 1 -> "1 unseen status waiting for you"
                hour < 12 && variant == 0 -> "$count new statuses this morning"
                hour < 12 -> "Don't miss $count unseen statuses"
                hour in 12..16 && scan.videos >= 2 && variant == 0 ->
                    "${scan.videos} new video statuses posted"
                hour in 12..16 -> "$count unseen statuses from your contacts"
                variant == 0 -> "$count statuses expiring within 24 hours"
                else -> "Don't miss today's $count unseen statuses"
            }

            val shortText = "$breakdown • Tap to view & save in HD before they disappear."
            val expandedText =
                "$breakdown — तुम्ही अजून हे स्टेटस पाहिले नाहीत. २४ तासांत गायब होण्यापूर्वी HD मध्ये पहा आणि सेव्ह करा."

            val previewBitmap = scan.newestImageUri?.let { decodeSmallPreviewBitmap(context, it) }
            val openPendingIntent = buildLaunchPendingIntent(context, 101, "unseen_status")

            val builder = NotificationCompat.Builder(context, CHANNEL_UNSEEN)
                .setSmallIcon(R.drawable.ic_stat_status_saver)
                .setColor(SAFFRON_ACCENT)
                .setSubText("Don't Miss Status")
                .setContentTitle(title)
                .setContentText(shortText)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .setNumber(count)
                .setContentIntent(openPendingIntent)
                .addAction(0, "View Statuses", openPendingIntent)

            if (previewBitmap != null) {
                builder.setLargeIcon(previewBitmap)
                builder.setStyle(
                    NotificationCompat.BigPictureStyle()
                        .bigPicture(previewBitmap)
                        .bigLargeIcon(null as Bitmap?)
                        .setBigContentTitle(title)
                        .setSummaryText(shortText)
                )
            } else {
                builder.setStyle(
                    NotificationCompat.BigTextStyle()
                        .setBigContentTitle(title)
                        .bigText(expandedText)
                )
            }

            NotificationManagerCompat.from(context).notify(NOTIF_ID_UNSEEN, builder.build())
            true
        } catch (_: Throwable) {
            false
        }
    }

    @SuppressLint("MissingPermission")
    private fun postFestivalNotification(context: Context, festival: FestivalWish): Boolean {
        return try {
            val cardBitmap = FestivalCalendar.renderFestivalCardBitmap(festival)
            val openPendingIntent = buildLaunchPendingIntent(context, 102, "festival_wish")
            val builder = NotificationCompat.Builder(context, CHANNEL_FESTIVAL)
                .setSmallIcon(R.drawable.ic_stat_status_saver)
                .setColor(SAFFRON_ACCENT)
                .setSubText("Festival Wishes")
                .setContentTitle(festival.title)
                .setContentText(festival.subtitle)
                .setCategory(NotificationCompat.CATEGORY_SOCIAL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .setContentIntent(openPendingIntent)
                .addAction(0, "Open Status Saver", openPendingIntent)

            if (cardBitmap != null) {
                builder.setLargeIcon(cardBitmap)
                builder.setStyle(
                    NotificationCompat.BigPictureStyle()
                        .bigPicture(cardBitmap)
                        .bigLargeIcon(null as Bitmap?)
                        .setBigContentTitle(festival.title)
                        .setSummaryText(festival.subtitle)
                )
            } else {
                builder.setStyle(
                    NotificationCompat.BigTextStyle()
                        .setBigContentTitle(festival.title)
                        .bigText(festival.subtitle)
                )
            }

            NotificationManagerCompat.from(context).notify(NOTIF_ID_FESTIVAL, builder.build())
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun decodeSmallPreviewBitmap(context: Context, uri: Uri): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
            val srcW = bounds.outWidth
            val srcH = bounds.outHeight
            if (srcW <= 0 || srcH <= 0) return null

            var sample = 1
            while (srcW / (sample * 2) >= 512 && srcH / (sample * 2) >= 512) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sample
                inPreferredConfig = Bitmap.Config.RGB_565
            }
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, opts)
            }
        } catch (_: Throwable) {
            null
        }
    }

    private fun scanUnseenStatuses(context: Context): UnseenScanResult {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val seenKeys = prefs.getStringSet(KEY_SEEN_STATUS_KEYS, emptySet()) ?: emptySet()

        val trees = getAuthorizedStatusTrees(context, prefs.getString(KEY_TREE_URI, null))
        if (trees.isEmpty()) {
            return UnseenScanResult(0, 0, 0, 0, "", null)
        }

        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        )

        var unseenPhotos = 0
        var unseenVideos = 0
        var unseenStickers = 0
        var newestUnseenPhotoTime = -1L
        var newestUnseenPhotoUri: Uri? = null
        var fallbackAnyPhotoTime = -1L
        var fallbackAnyPhotoUri: Uri? = null
        val unseenIds = ArrayList<String>()

        fun scanDir(treeUri: Uri, parentDocId: String, depth: Int) {
            if (depth > 2) return
            val childrenUri = try {
                DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
            } catch (_: Exception) {
                return
            }
            try {
                context.contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                    val idxId = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                    val idxName = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    val idxMime = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                    val idxMod = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)

                    while (cursor.moveToNext()) {
                        try {
                            val docId = if (idxId >= 0) cursor.getString(idxId) else continue
                            val name = if (idxName >= 0) cursor.getString(idxName) else continue
                            if (docId.isNullOrBlank() || name.isNullOrBlank()) continue
                            val lower = name.lowercase()
                            if (
                                lower == ".nomedia" ||
                                lower.startsWith(".pending") ||
                                lower.startsWith(".trashed") ||
                                lower.endsWith(".tmp") ||
                                lower.endsWith(".part")
                            ) continue

                            val mime = if (idxMime >= 0) cursor.getString(idxMime)?.lowercase() ?: "" else ""
                            if (mime == DocumentsContract.Document.MIME_TYPE_DIR.lowercase()) {
                                if (depth < 2) scanDir(treeUri, docId, depth + 1)
                                continue
                            }

                            val lastMod = if (idxMod >= 0) cursor.getLong(idxMod) else 0L
                            val isSticker = lower.endsWith(".webp") || mime == "image/webp"
                            val isVideo = lower.endsWith(".mp4") || lower.endsWith(".3gp") ||
                                lower.endsWith(".mkv") || lower.endsWith(".webm") ||
                                lower.endsWith(".mov") || mime.startsWith("video/")
                            val isPhoto = !isSticker && !isVideo && (
                                lower.endsWith(".jpg") || lower.endsWith(".jpeg") ||
                                    lower.endsWith(".png") || lower.endsWith(".gif") ||
                                    mime.startsWith("image/")
                                )

                            if (!isPhoto && !isVideo && !isSticker) continue

                            val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                            if (isPhoto && lastMod >= fallbackAnyPhotoTime) {
                                fallbackAnyPhotoTime = lastMod
                                fallbackAnyPhotoUri = docUri
                            }

                            val key = "$name|$lastMod"
                            if (key !in seenKeys) {
                                unseenIds.add(key)
                                when {
                                    isVideo -> unseenVideos++
                                    isSticker -> unseenStickers++
                                    else -> {
                                        unseenPhotos++
                                        if (lastMod >= newestUnseenPhotoTime) {
                                            newestUnseenPhotoTime = lastMod
                                            newestUnseenPhotoUri = docUri
                                        }
                                    }
                                }
                            }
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
                val statusRoots = resolveStatusRoots(context, treeUri, treeDocId)
                if (statusRoots.isNotEmpty()) {
                    for (root in statusRoots) scanDir(treeUri, root, 0)
                } else {
                    scanDir(treeUri, treeDocId, 0)
                }
            } catch (_: Exception) {
                continue
            }
        }

        unseenIds.sort()
        val total = unseenPhotos + unseenVideos + unseenStickers
        val signature = if (total == 0) "" else "${total}_${unseenIds.joinToString(",").hashCode()}"
        return UnseenScanResult(
            totalUnseen = total,
            photos = unseenPhotos,
            videos = unseenVideos,
            stickers = unseenStickers,
            signature = signature,
            newestImageUri = newestUnseenPhotoUri ?: fallbackAnyPhotoUri
        )
    }

    private fun getAuthorizedStatusTrees(context: Context, savedUri: String?): List<Uri> {
        val result = LinkedHashMap<String, Uri>()
        val persisted = try {
            context.contentResolver.persistedUriPermissions.filter { it.isReadPermission }
        } catch (_: Exception) {
            emptyList()
        }
        val persistedSet = persisted.map { it.uri.toString() }.toSet()
        if (!savedUri.isNullOrBlank() && savedUri in persistedSet) {
            result[savedUri] = Uri.parse(savedUri)
        }
        for (perm in persisted) {
            val s = perm.uri.toString()
            val lower = s.lowercase()
            if (lower.contains("statuses") || lower.contains("whatsapp") || result.isEmpty()) {
                result.putIfAbsent(s, perm.uri)
            }
        }
        return result.values.toList()
    }

    private fun resolveStatusRoots(context: Context, treeUri: Uri, treeDocId: String): List<String> {
        val cleanRoot = treeDocId.trimEnd('/')
        val lower = cleanRoot.lowercase()
        if (
            lower.endsWith("/.statuses") ||
            lower.endsWith(":.statuses") ||
            lower.endsWith("/statuses") ||
            lower.endsWith(":statuses")
        ) {
            return listOf(cleanRoot)
        }
        val candidates = listOf(
            "$cleanRoot/.Statuses",
            "$cleanRoot/Statuses",
            "$cleanRoot/Media/.Statuses",
            "$cleanRoot/WhatsApp/Media/.Statuses",
            "$cleanRoot/WhatsApp Business/Media/.Statuses",
            "$cleanRoot/com.whatsapp/WhatsApp/Media/.Statuses",
            "$cleanRoot/com.whatsapp.w4b/WhatsApp Business/Media/.Statuses"
        )
        val found = ArrayList<String>()
        for (c in candidates) {
            try {
                val u = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, c)
                val ok = context.contentResolver.query(
                    u,
                    arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
                    null, null, null
                )?.use { true } ?: false
                if (ok) found.add(c)
            } catch (_: Exception) {
            }
        }
        return found
    }
}
