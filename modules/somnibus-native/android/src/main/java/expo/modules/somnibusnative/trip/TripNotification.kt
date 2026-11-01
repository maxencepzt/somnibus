package expo.modules.somnibusnative.trip

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import androidx.core.app.NotificationCompat
import expo.modules.somnibusnative.NativeTripPhase
import expo.modules.somnibusnative.NativeTripStatus
import expo.modules.somnibusnative.core.Notifications

/**
 * Notification persistante du service : ligne, arrêt de réveil, arrêts restants. Pas d'action
 * d'arrêt : toucher la notification ouvre l'app sur l'écran du trajet, où l'arrêt exige un appui
 * maintenu (décision produit : aucun arrêt de trajet natif depuis la notification).
 */
object TripNotification {
  private const val REQUEST_CONTENT = 4301
  private const val REQUEST_REPOST = 4303
  private const val REQUEST_INTERRUPTED = 4304

  fun build(context: Context, status: NativeTripStatus?, tracking: Boolean): Notification {
    Notifications.ensureChannels(context)
    val builder = NotificationCompat.Builder(context, Notifications.TRIP_CHANNEL_ID)
      .setSmallIcon(Notifications.smallIcon)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)

    Notifications.launchAppPendingIntent(context, REQUEST_CONTENT)?.let { builder.setContentIntent(it) }

    if (status != null && tracking) {
      builder
        .setContentTitle(title(status))
        .setContentText(text(status))
        .setStyle(NotificationCompat.BigTextStyle().bigText(text(status)))
      parseColor(status.lineColor)?.let { builder.setColor(it) }
    } else if (tracking) {
      builder.setContentTitle("Somnibus").setContentText("Suivi du trajet en cours")
    } else {
      builder.setContentTitle("Somnibus").setContentText("Alarme en cours")
    }

    if (tracking) {
      // Android 14+ : l'utilisateur peut balayer une notification de service ; on la republie.
      val repost = Intent(context, TripService::class.java).setAction(TripService.ACTION_REPOST)
      builder.setDeleteIntent(PendingIntent.getService(context, REQUEST_REPOST, repost, Notifications.immutableFlags()))
    }
    return builder.build()
  }

  /**
   * Notification ordinaire (pas de service) quand le système a refusé de reprendre le suivi,
   * typiquement après une relance sans « Toujours autoriser ». Toucher ouvre l'app, qui relance
   * le trajet au premier plan.
   */
  fun showTrackingInterrupted(context: Context) {
    Notifications.ensureChannels(context)
    if (!Notifications.canPostAny(context)) return
    val builder = NotificationCompat.Builder(context, Notifications.STATUS_CHANNEL_ID)
      .setSmallIcon(Notifications.smallIcon)
      .setContentTitle("Suivi interrompu")
      .setContentText("Ouvre Somnibus pour reprendre le suivi de ton trajet.")
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setAutoCancel(true)
    Notifications.launchAppPendingIntent(context, REQUEST_INTERRUPTED)?.let { builder.setContentIntent(it) }
    try {
      Notifications.manager(context).notify(Notifications.TRACKING_INTERRUPTED_NOTIFICATION_ID, builder.build())
    } catch (e: SecurityException) {
      // POST_NOTIFICATIONS retirée entre-temps
    }
  }

  fun cancelTrackingInterrupted(context: Context) {
    Notifications.manager(context).cancel(Notifications.TRACKING_INTERRUPTED_NOTIFICATION_ID)
  }

  fun title(status: NativeTripStatus): String {
    val line = status.lineShortName.ifEmpty { "Trajet" }
    return if (status.destinationName.isNotEmpty()) "Ligne $line → ${status.destinationName}" else "Ligne $line"
  }

  fun text(status: NativeTripStatus): String {
    if (status.phase == NativeTripPhase.ALARMING) return "Réveil : descends à ${status.wakeStationName}"
    val n = status.stopsBeforeWake.toInt().coerceAtLeast(0)
    val remaining = when (n) {
      0 -> "prochain arrêt"
      1 -> "1 arrêt avant"
      else -> "$n arrêts avant"
    }
    return "Réveil à ${status.wakeStationName} · $remaining"
  }

  private fun parseColor(value: String): Int? =
    try {
      if (value.isEmpty()) null else Color.parseColor(if (value.startsWith("#")) value else "#$value")
    } catch (e: IllegalArgumentException) {
      null
    }
}
