package expo.modules.somnibusnative.alarm

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import expo.modules.somnibusnative.NativeAlarmProgram
import expo.modules.somnibusnative.core.Notifications

/**
 * Notification d'alarme : catégorie ALARM, importance haute, intent plein écran vers AlarmActivity,
 * action « Je suis réveillé ».
 *
 * Doublons : quand l'app est au premier plan, JS affiche son propre écran d'alarme ; on publie alors
 * une notification discrète (canal d'importance basse, silencieuse, sans heads-up ni plein écran),
 * qui garde seulement l'action d'arrêt. Hors premier plan (écran verrouillé, autre app, processus
 * relancé sans JS), canal d'importance haute et intent plein écran vers AlarmActivity.
 */
object AlarmNotifier {
  private const val TAG = "SomnibusAlarmNotifier"
  const val EXTRA_TITLE = "somnibus.alarm.title"
  const val EXTRA_BODY = "somnibus.alarm.body"

  fun show(context: Context, program: NativeAlarmProgram, fullScreen: Boolean) {
    val ctx = context.applicationContext
    Notifications.ensureChannels(ctx)

    val activityIntent = Intent(ctx, AlarmActivity::class.java).apply {
      putExtra(EXTRA_TITLE, program.title)
      putExtra(EXTRA_BODY, program.body)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
    }
    val fullScreenPi = PendingIntent.getActivity(ctx, REQUEST_FULL_SCREEN, activityIntent, Notifications.immutableFlags())

    val stopIntent = Intent(ctx, AlarmActionReceiver::class.java).setAction(AlarmActionReceiver.ACTION_STOP_ALARM)
    val stopPi = PendingIntent.getBroadcast(ctx, REQUEST_STOP, stopIntent, Notifications.immutableFlags())

    val contentPi = if (fullScreen) fullScreenPi else (Notifications.launchAppPendingIntent(ctx, REQUEST_CONTENT) ?: fullScreenPi)

    val channel = if (fullScreen) Notifications.ALARM_CHANNEL_ID else Notifications.ALARM_QUIET_CHANNEL_ID
    val builder = NotificationCompat.Builder(ctx, channel)
      .setSmallIcon(Notifications.smallIcon)
      .setContentTitle(program.title.ifEmpty { "Réveille-toi" })
      .setContentText(program.body)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(if (fullScreen) NotificationCompat.PRIORITY_MAX else NotificationCompat.PRIORITY_LOW)
      .setSilent(!fullScreen)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setOnlyAlertOnce(true)
      .setContentIntent(contentPi)
      .addAction(0, "Je suis réveillé", stopPi)
    if (fullScreen) {
      // Android 14+ : sans l'accès « intents plein écran », le système affiche un heads-up à la place.
      builder.setFullScreenIntent(fullScreenPi, true)
    }

    if (!Notifications.canPost(ctx)) {
      Log.w(TAG, "notifications not allowed: alarm plays without notification/full-screen UI")
      return
    }
    try {
      Notifications.manager(ctx).notify(Notifications.ALARM_NOTIFICATION_ID, builder.build())
    } catch (e: SecurityException) {
      Log.w(TAG, "notify failed", e)
    }
  }

  fun cancel(context: Context) {
    Notifications.manager(context.applicationContext).cancel(Notifications.ALARM_NOTIFICATION_ID)
  }

  /** Android 14+ : l'app peut-elle utiliser un intent plein écran ? Avant 14 : toujours vrai. */
  fun canUseFullScreenIntent(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    return nm.canUseFullScreenIntent()
  }

  private const val REQUEST_FULL_SCREEN = 4201
  private const val REQUEST_STOP = 4202
  private const val REQUEST_CONTENT = 4203
}
