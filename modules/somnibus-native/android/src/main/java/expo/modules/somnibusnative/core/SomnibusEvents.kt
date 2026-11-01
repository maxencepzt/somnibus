package expo.modules.somnibusnative.core

import android.os.Handler
import android.os.Looper
import android.util.Log
import expo.modules.somnibusnative.NativeAlarmTriggerEvent
import expo.modules.somnibusnative.NativeAudioRoute
import expo.modules.somnibusnative.NativeEvents
import expo.modules.somnibusnative.NativeLocationFix
import expo.modules.somnibusnative.NativeTrackingError

/**
 * Bus interne entre le natif (service, receivers, moteur d'alarme) et le module Expo.
 *
 * Le module s'y attache dans OnCreate et s'en détache dans OnDestroy. Sans module attaché
 * (processus relancé par un receiver, JS pas encore démarré), les émissions sont ignorées :
 * le natif fonctionne seul et l'état utile est persisté (TripStore) pour que JS le relise
 * avec getActiveTrip au démarrage.
 */
object SomnibusEvents {
  private const val TAG = "SomnibusEvents"

  fun interface Sink {
    fun emit(name: String, body: Map<String, Any?>)
  }

  @Volatile
  private var sink: Sink? = null

  private val mainHandler = Handler(Looper.getMainLooper())

  /** Vrai si un module Expo (donc un runtime JS) est attaché. */
  val isJsAttached: Boolean
    get() = sink != null

  fun attach(newSink: Sink) {
    sink = newSink
  }

  /** Ne détache que si c'est bien le sink courant (rechargement JS en dev : nouveau module créé avant destruction de l'ancien). */
  fun detach(oldSink: Sink) {
    if (sink === oldSink) {
      sink = null
    }
  }

  /** Émet vers JS si attaché. Retourne vrai si l'événement a été transmis. */
  fun emit(name: String, body: Map<String, Any?>): Boolean {
    val current = sink ?: return false
    return try {
      current.emit(name, body)
      true
    } catch (e: Throwable) {
      // Runtime JS en cours de destruction : on ne fait jamais planter le natif pour un événement.
      Log.w(TAG, "emit $name failed", e)
      false
    }
  }

  fun emitLocation(fix: NativeLocationFix) = emit(NativeEvents.ON_LOCATION, fix.toMap())

  fun emitNativeAlarm(source: String, at: Double) =
    emit(NativeEvents.ON_NATIVE_ALARM, NativeAlarmTriggerEvent().apply { this.source = source; this.at = at }.toMap())

  fun emitAlarmEvent(body: Map<String, Any?>) = emit(NativeEvents.ON_ALARM_EVENT, body)

  fun emitAudioRoute(route: NativeAudioRoute) = emit(NativeEvents.ON_AUDIO_ROUTE_CHANGE, route.toMap())

  fun emitTrackingError(code: String, message: String) =
    emit(NativeEvents.ON_TRACKING_ERROR, NativeTrackingError().apply { this.code = code; this.message = message }.toMap())

  fun runOnMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else mainHandler.post(block)
  }
}
