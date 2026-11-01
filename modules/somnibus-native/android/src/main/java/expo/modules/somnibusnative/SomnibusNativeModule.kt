package expo.modules.somnibusnative

import android.content.Context
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.somnibusnative.alarm.AlarmEngine
import expo.modules.somnibusnative.audio.AudioRouteMonitor
import expo.modules.somnibusnative.bench.BenchRunner
import expo.modules.somnibusnative.bench.DriverPreferences
import expo.modules.somnibusnative.core.AppState
import expo.modules.somnibusnative.core.SomnibusError
import expo.modules.somnibusnative.core.SomnibusEvents
import expo.modules.somnibusnative.permissions.PermissionsGateway
import expo.modules.somnibusnative.safetynet.SafetyNetScheduler
import expo.modules.somnibusnative.trip.TripController
import expo.modules.somnibusnative.trip.TripService
import java.util.Locale

/**
 * Module Expo « SomnibusNative » (Android). Signatures identiques à
 * modules/somnibus-native/src/SomnibusNativeModule.ts.
 *
 * Le module n'est qu'une façade : la logique vit dans des singletons natifs (TripController,
 * AlarmEngine, SafetyNetScheduler…) qui fonctionnent aussi sans JS. Le module s'attache au bus
 * SomnibusEvents pour recevoir leurs événements tant que le runtime JS existe.
 */
class SomnibusNativeModule : Module() {
  private val eventSink = SomnibusEvents.Sink { name, body -> sendEvent(name, body) }

  /** Propriétaire propre à cette instance : un rechargement JS crée un nouveau module avant de détruire l'ancien. */
  private val audioOwner = "module@" + System.identityHashCode(this)

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private val permissionsGateway by lazy {
    PermissionsGateway(
      contextProvider = { appContext.reactContext?.applicationContext },
      activityProvider = { appContext.currentActivity },
      expoPermissions = { appContext.permissions }
    )
  }

  override fun definition() = ModuleDefinition {
    Name("SomnibusNative")

    Events(*NativeEvents.ALL)

    OnCreate {
      SomnibusEvents.attach(eventSink)
      SomnibusEvents.runOnMain {
        appContext.reactContext?.let { AudioRouteMonitor.start(it, audioOwner) }
      }
    }

    OnDestroy {
      SomnibusEvents.detach(eventSink)
      SomnibusEvents.runOnMain { AudioRouteMonitor.stop(audioOwner) }
    }

    OnActivityEntersForeground {
      AppState.isInForeground = true
      SomnibusEvents.runOnMain { permissionsGateway.onHostResume() }
    }

    OnActivityEntersBackground {
      AppState.isInForeground = false
    }

    // Trajet ------------------------------------------------------------------

    AsyncFunction("startTrip") { session: NativeTripSession ->
      // L'appel JS est forcément fait app au premier plan : on le note (le hook d'activité peut être en retard).
      AppState.isInForeground = true
      runCatchingSomnibus { TripController.startTrip(context, session) }
    }

    AsyncFunction("stopTrip") {
      TripController.stopTrip(context)
    }

    AsyncFunction("getActiveTrip") {
      // Un trajet périmé est arrêté et effacé : null.
      val trip = TripController.loadActive(context) ?: return@AsyncFunction null
      NativeActiveTrip().apply {
        sessionId = trip.sessionId
        payload = trip.payload
        alarming = trip.alarming
      }
    }

    AsyncFunction("updateTripStatus") { status: NativeTripStatus ->
      TripController.updateStatus(context, status)
    }

    AsyncFunction("endTripStatus") {
      TripController.endStatus()
    }

    // Alarme ------------------------------------------------------------------

    AsyncFunction("playAlarm") { program: NativeAlarmProgram ->
      if (program.steps.isEmpty()) {
        throw CodedException("ERR_INVALID_PROGRAM", "Le programme d'alarme ne contient aucune étape.", null)
      }
      val ctx = context
      TripService.acquireKeepAlive(ctx, TripService.REASON_ALARM)
      AlarmEngine.main.play(ctx, program, fullScreen = !AppState.isInForeground)
    }

    AsyncFunction("stopAlarm") {
      AlarmEngine.main.stop(emitStopped = true)
    }

    AsyncFunction("preview") { vibration: NativeVibrationSpec?, sound: NativeSoundSpec?, durationMs: Double ->
      if (AlarmEngine.main.isPlaying) {
        throw CodedException("ERR_ALARM_PLAYING", "Aperçu impossible pendant une alarme.", null)
      }
      val step = NativeAlarmStep().apply {
        afterMs = 0.0
        this.sound = sound
        this.vibration = vibration
      }
      val program = NativeAlarmProgram().apply {
        steps = listOf(step)
        onHeadphonesLost = vibration ?: NativeVibrationSpec()
      }
      AlarmEngine.preview.play(context, program, fullScreen = false, autoStopMs = durationMs.toLong().coerceAtLeast(1L))
    }

    AsyncFunction("stopPreview") {
      AlarmEngine.preview.stop(emitStopped = false)
    }

    // Filet de sécurité -------------------------------------------------------

    AsyncFunction("scheduleSafetyNet") { atMs: Double, title: String, body: String ->
      runCatchingSomnibus { SafetyNetScheduler.schedule(context, atMs.toLong(), title, body) }
    }

    AsyncFunction("cancelSafetyNet") {
      SafetyNetScheduler.cancel(context)
    }

    // Audio -------------------------------------------------------------------

    AsyncFunction("getAudioRoute") {
      AudioRouteMonitor.current(context)
    }

    AsyncFunction("getMediaVolume") {
      val am = AudioRouteMonitor.audioManager(context)
      val max = am.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC)
      if (max <= 0) 0.0 else am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC).toDouble() / max.toDouble()
    }

    // Permissions et appareil -------------------------------------------------

    AsyncFunction("getPermissionStatus") { kind: NativePermissionKind, promise: Promise ->
      SomnibusEvents.runOnMain { permissionsGateway.status(kind) { promise.resolve(it) } }
    }

    AsyncFunction("requestPermission") { kind: NativePermissionKind, promise: Promise ->
      SomnibusEvents.runOnMain { permissionsGateway.request(kind) { promise.resolve(it) } }
    }

    AsyncFunction("openPermissionSettings") { kind: NativePermissionKind, promise: Promise ->
      SomnibusEvents.runOnMain {
        when (permissionsGateway.openSettings(kind)) {
          PermissionsGateway.OpenResult.OPENED -> promise.resolve(null)
          PermissionsGateway.OpenResult.NO_FOREGROUND_ACTIVITY ->
            promise.reject("ERR_NO_FOREGROUND_ACTIVITY", "Les réglages ne s'ouvrent que depuis l'app au premier plan.", null)
          PermissionsGateway.OpenResult.UNAVAILABLE ->
            promise.reject("ERR_SETTINGS_UNAVAILABLE", "Aucun écran de réglage disponible pour ${kind.value}.", null)
        }
      }
    }

    AsyncFunction("getDeviceInfo") {
      NativeDeviceInfo().apply {
        platform = "android"
        osVersion = Build.VERSION.RELEASE ?: Build.VERSION.SDK_INT.toString()
        manufacturer = (Build.MANUFACTURER ?: "").lowercase(Locale.ROOT)
        model = Build.MODEL ?: ""
      }
    }

    // Banc d'essai ------------------------------------------------------------

    AsyncFunction("getAvailableVibrationDrivers") {
      BenchRunner.availableDrivers
    }

    AsyncFunction("setPreferredVibrationDrivers") { drivers: List<NativeVibrationDriver> ->
      DriverPreferences.save(context, drivers.map { it.value })
    }

    AsyncFunction("runBenchTest") { test: NativeBenchTest ->
      if (TripController.loadActive(context) != null || AlarmEngine.main.isPlaying) {
        throw CodedException("ERR_TRIP_ACTIVE", "Banc d'essai impossible pendant un trajet ou une alarme.", null)
      }
      AppState.isInForeground = true
      BenchRunner.run(context, test)
    }

    AsyncFunction("stopBenchTest") {
      BenchRunner.stop()
    }
  }

  private inline fun runCatchingSomnibus(block: () -> Unit) {
    try {
      block()
    } catch (e: SomnibusError) {
      throw CodedException(e.code, e.message, e.cause)
    }
  }
}
