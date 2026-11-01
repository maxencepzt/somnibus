package expo.modules.somnibusnative.audio

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.somnibusnative.NativeAudioRoute
import expo.modules.somnibusnative.core.SomnibusEvents

/**
 * Surveille la présence d'écouteurs (filaires, USB, Bluetooth A2DP / LE Audio, aides auditives).
 *
 * Deux sources : AudioDeviceCallback (ajout / retrait de périphérique) et
 * ACTION_AUDIO_BECOMING_NOISY (envoyé par le système juste AVANT que la sortie bascule sur
 * le haut-parleur). Les observateurs internes (AlarmEngine) sont notifiés de façon synchrone
 * sur le thread principal pour couper le son sans délai.
 *
 * Référence-comptée : active tant qu'au moins un « propriétaire » l'a démarrée
 * (module Expo vivant, alarme en cours, aperçu).
 */
object AudioRouteMonitor {
  private const val TAG = "SomnibusAudioRoute"

  fun interface Listener {
    /** `noisy` : vrai si l'appel vient de ACTION_AUDIO_BECOMING_NOISY (perte imminente). */
    fun onRouteChanged(route: NativeAudioRoute, noisy: Boolean)
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val owners = mutableSetOf<String>()
  private val listeners = mutableSetOf<Listener>()
  private var appContext: Context? = null
  private var lastRoute: NativeAudioRoute? = null

  private val deviceCallback = object : AudioDeviceCallback() {
    override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) = refresh(noisy = false)
    override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) = refresh(noisy = false)
  }

  private val noisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
        // La sortie va basculer sur le haut-parleur : on signale la perte tout de suite,
        // même si getDevices liste encore l'appareil.
        val route = NativeAudioRoute().apply { headphones = false; kind = "none" }
        notify(route, noisy = true)
        // Puis on relit l'état réel un peu plus tard.
        mainHandler.postDelayed({ refresh(noisy = false) }, 300)
      }
    }
  }

  /** Toujours appeler sur le thread principal. */
  fun start(context: Context, owner: String) {
    val ctx = context.applicationContext
    if (owners.isEmpty()) {
      appContext = ctx
      val am = audioManager(ctx)
      am.registerAudioDeviceCallback(deviceCallback, mainHandler)
      ContextCompat.registerReceiver(
        ctx,
        noisyReceiver,
        IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
        ContextCompat.RECEIVER_NOT_EXPORTED
      )
      lastRoute = current(ctx)
    }
    owners.add(owner)
  }

  /** Toujours appeler sur le thread principal. */
  fun stop(owner: String) {
    if (!owners.remove(owner) || owners.isNotEmpty()) return
    val ctx = appContext ?: return
    try {
      audioManager(ctx).unregisterAudioDeviceCallback(deviceCallback)
      ctx.unregisterReceiver(noisyReceiver)
    } catch (e: IllegalArgumentException) {
      Log.w(TAG, "unregister failed", e)
    }
    appContext = null
  }

  fun addListener(listener: Listener) {
    listeners.add(listener)
  }

  fun removeListener(listener: Listener) {
    listeners.remove(listener)
  }

  private fun refresh(noisy: Boolean) {
    val ctx = appContext ?: return
    val route = current(ctx)
    if (route.sameAs(lastRoute)) return
    notify(route, noisy)
  }

  private fun notify(route: NativeAudioRoute, noisy: Boolean) {
    val changed = !route.sameAs(lastRoute)
    lastRoute = route
    listeners.toList().forEach { it.onRouteChanged(route, noisy) }
    if (changed) SomnibusEvents.emitAudioRoute(route)
  }

  fun audioManager(context: Context): AudioManager =
    context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

  /** État courant des sorties audio. */
  fun current(context: Context): NativeAudioRoute {
    val devices = try {
      audioManager(context).getDevices(AudioManager.GET_DEVICES_OUTPUTS)
    } catch (e: RuntimeException) {
      emptyArray()
    }
    var kind = "none"
    for (device in devices) {
      val k = headphoneKind(device.type) ?: continue
      // Filaire prioritaire : c'est la sortie qu'Android choisit quand les deux sont présents.
      if (k == "wired") {
        kind = "wired"
        break
      }
      kind = k
    }
    return NativeAudioRoute().apply {
      headphones = kind != "none"
      this.kind = kind
    }
  }

  fun isHeadphoneDevice(type: Int): Boolean = headphoneKind(type) != null

  /** Écouteur de sortie à privilégier (filaire d'abord, comme le routage Android), ou null. */
  fun headphoneDevice(context: Context): AudioDeviceInfo? {
    val devices = try {
      audioManager(context).getDevices(AudioManager.GET_DEVICES_OUTPUTS)
    } catch (e: RuntimeException) {
      return null
    }
    val candidates = devices.filter { headphoneKind(it.type) != null }
    return candidates.firstOrNull { headphoneKind(it.type) == "wired" } ?: candidates.firstOrNull()
  }

  /**
   * Types considérés comme des écouteurs. Exclus volontairement : SCO (le média n'y passe pas),
   * enceintes BLE, diffusion BLE, sorties ligne, HDMI.
   */
  fun headphoneKind(type: Int): String? = when (type) {
    AudioDeviceInfo.TYPE_WIRED_HEADSET,
    AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
    AudioDeviceInfo.TYPE_USB_HEADSET,
    AudioDeviceInfo.TYPE_USB_DEVICE -> "wired"
    AudioDeviceInfo.TYPE_BLUETOOTH_A2DP -> "bluetooth"
    else -> when {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && type == AudioDeviceInfo.TYPE_HEARING_AID -> "bluetooth"
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && type == AudioDeviceInfo.TYPE_BLE_HEADSET -> "bluetooth"
      else -> null
    }
  }
}
