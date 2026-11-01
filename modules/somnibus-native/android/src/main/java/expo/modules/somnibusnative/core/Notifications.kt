package expo.modules.somnibusnative.core

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.content.ContextCompat
import expo.modules.somnibusnative.R

/** Canaux, identifiants et intents communs aux notifications Somnibus. */
object Notifications {
  /** Notification persistante du trajet : importance basse, silencieuse. */
  const val TRIP_CHANNEL_ID = "somnibus_trip"

  /** Alarme : importance haute (heads-up, plein écran), sans son ni vibration (joués par AlarmEngine). */
  const val ALARM_CHANNEL_ID = "somnibus_alarm_v1"

  /** Alarme quand l'app est au premier plan : l'écran JS suffit, notification discrète (pas de heads-up). */
  const val ALARM_QUIET_CHANNEL_ID = "somnibus_alarm_quiet_v1"

  /** Messages ponctuels (suivi interrompu) : importance par défaut, sans son. */
  const val STATUS_CHANNEL_ID = "somnibus_status_v1"

  const val TRIP_NOTIFICATION_ID = 4101
  const val ALARM_NOTIFICATION_ID = 4102
  const val TRACKING_INTERRUPTED_NOTIFICATION_ID = 4103

  val smallIcon: Int
    get() = R.drawable.somnibus_ic_notification

  fun manager(context: Context): NotificationManager =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /** minSdk 26 : les canaux existent toujours. Idempotent. */
  fun ensureChannels(context: Context) {
    val nm = manager(context)
    if (nm.getNotificationChannel(TRIP_CHANNEL_ID) == null) {
      val trip = NotificationChannel(TRIP_CHANNEL_ID, "Trajet en cours", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Ligne, arrêt de réveil et arrêts restants pendant un trajet."
        setShowBadge(false)
        enableVibration(false)
        setSound(null, null)
      }
      nm.createNotificationChannel(trip)
    }
    if (nm.getNotificationChannel(ALARM_CHANNEL_ID) == null) {
      val alarm = NotificationChannel(ALARM_CHANNEL_ID, "Alarme de réveil", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Alarme plein écran quand tu arrives à ton arrêt."
        setShowBadge(false)
        // Son et vibration sont joués par le moteur d'alarme (programme du domaine) :
        // le canal reste muet pour ne pas doubler ni contourner le mode écouteurs.
        enableVibration(false)
        setSound(null, null)
        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      }
      nm.createNotificationChannel(alarm)
    }
    if (nm.getNotificationChannel(ALARM_QUIET_CHANNEL_ID) == null) {
      val quiet = NotificationChannel(ALARM_QUIET_CHANNEL_ID, "Alarme (app ouverte)", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Rappel discret de l'alarme quand l'écran d'alarme de Somnibus est déjà affiché."
        setShowBadge(false)
        enableVibration(false)
        setSound(null, null)
      }
      nm.createNotificationChannel(quiet)
    }
    if (nm.getNotificationChannel(STATUS_CHANNEL_ID) == null) {
      val status = NotificationChannel(STATUS_CHANNEL_ID, "État du suivi", NotificationManager.IMPORTANCE_DEFAULT).apply {
        description = "Prévient quand le suivi d'un trajet a été interrompu par le système."
        setShowBadge(true)
        enableVibration(false)
        setSound(null, null)
      }
      nm.createNotificationChannel(status)
    }
  }

  /** Le canal d'alarme existe et n'a pas été désactivé par l'utilisateur. */
  fun isAlarmChannelEnabled(context: Context): Boolean {
    ensureChannels(context)
    val channel = manager(context).getNotificationChannel(ALARM_CHANNEL_ID) ?: return false
    return channel.importance != NotificationManager.IMPORTANCE_NONE
  }

  /** Intent qui ouvre l'app (activité de lancement), ou null si introuvable. */
  fun launchAppIntent(context: Context): Intent? =
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
    }

  fun launchAppPendingIntent(context: Context, requestCode: Int): PendingIntent? {
    val intent = launchAppIntent(context) ?: return null
    return PendingIntent.getActivity(context, requestCode, intent, immutableFlags())
  }

  fun immutableFlags(): Int = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

  /** POST_NOTIFICATIONS (13+) accordée et notifications de l'app non bloquées. */
  fun canPostAny(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS) !=
      android.content.pm.PackageManager.PERMISSION_GRANTED
    ) {
      return false
    }
    return manager(context).areNotificationsEnabled()
  }

  /** POST_NOTIFICATIONS (13+) accordée, notifications de l'app non bloquées et canal d'alarme actif. */
  fun canPost(context: Context): Boolean = canPostAny(context) && isAlarmChannelEnabled(context)
}
