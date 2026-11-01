package expo.modules.somnibusnative.safetynet

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import expo.modules.somnibusnative.core.Notifications
import expo.modules.somnibusnative.core.SomnibusError
import expo.modules.somnibusnative.permissions.PermissionChecks

/**
 * Filet n° 3 : AlarmManager.setAlarmClock à l'heure estimée + marge. Une alarme « réveil » est
 * exacte, traverse Doze, affiche l'icône réveil dans la barre d'état, et autorise le démarrage d'un
 * service au premier plan depuis l'arrière-plan quand elle sonne.
 *
 * Android 12+ : nécessite SCHEDULE_EXACT_ALARM accordée (refusée par défaut sur Android 14+ pour
 * une nouvelle installation) ; sinon rejet avec ERR_EXACT_ALARM_DENIED. Effacé au redémarrage du
 * téléphone : BootReceiver le reprogramme depuis SharedPreferences.
 */
object SafetyNetScheduler {
  private const val PREFS = "somnibus.safetynet"
  private const val KEY_AT = "atMs"
  private const val KEY_TITLE = "title"
  private const val KEY_BODY = "body"
  private const val REQUEST_OPERATION = 4501
  private const val REQUEST_SHOW = 4502

  class Scheduled(val atMs: Long, val title: String, val body: String)

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun operation(context: Context): PendingIntent {
    val intent = Intent(context, SafetyNetReceiver::class.java).setAction(SafetyNetReceiver.ACTION_FIRE)
    return PendingIntent.getBroadcast(context, REQUEST_OPERATION, intent, Notifications.immutableFlags())
  }

  /** Remplace un filet existant. @throws SomnibusError */
  fun schedule(context: Context, atMs: Long, title: String, body: String) {
    val ctx = context.applicationContext
    if (atMs <= System.currentTimeMillis()) {
      // Même code qu'iOS : une heure passée est une erreur d'appel, pas un déclenchement immédiat.
      throw SomnibusError("ERR_SAFETY_NET_IN_PAST", "L'heure du filet est déjà passée.")
    }
    if (!PermissionChecks.canScheduleExactAlarms(ctx)) {
      throw SomnibusError(
        "ERR_EXACT_ALARM_DENIED",
        "Les alarmes exactes ne sont pas autorisées (Réglages > Applis > Alarmes et rappels)."
      )
    }
    prefs(ctx).edit()
      .putLong(KEY_AT, atMs)
      .putString(KEY_TITLE, title)
      .putString(KEY_BODY, body)
      .commit()
    arm(ctx, atMs)
  }

  /** (Re)programme l'alarme système. @throws SomnibusError */
  fun arm(context: Context, atMs: Long) {
    val ctx = context.applicationContext
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val show = Notifications.launchAppPendingIntent(ctx, REQUEST_SHOW) ?: operation(ctx)
    try {
      am.setAlarmClock(AlarmManager.AlarmClockInfo(atMs, show), operation(ctx))
    } catch (e: SecurityException) {
      throw SomnibusError("ERR_EXACT_ALARM_DENIED", e.message ?: "Alarme exacte refusée.", e)
    }
  }

  /** Idempotent. */
  fun cancel(context: Context) {
    val ctx = context.applicationContext
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.cancel(operation(ctx))
    prefs(ctx).edit().clear().commit()
  }

  fun load(context: Context): Scheduled? {
    val p = prefs(context)
    if (!p.contains(KEY_AT)) return null
    return Scheduled(p.getLong(KEY_AT, 0L), p.getString(KEY_TITLE, "") ?: "", p.getString(KEY_BODY, "") ?: "")
  }

  /** Le filet a sonné : on oublie sa programmation. */
  fun clearStored(context: Context) {
    prefs(context).edit().clear().commit()
  }
}
