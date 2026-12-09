package com.vidsaver.statussaver

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

/**
 * Periodic WorkManager worker that safely checks for:
 * 1) Today's Indian / Maharashtra festival greetings
 * 2) Unseen WhatsApp statuses ("Don't Miss Status!")
 */
class StatusCheckWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : Worker(appContext, workerParams) {

    override fun doWork(): Result {
        return try {
            StatusNotificationManager.runScheduledCheck(applicationContext)
            Result.success()
        } catch (_: Throwable) {
            Result.success()
        }
    }
}
