package expo.modules.somnibusnative.audio

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.AudioRouting
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.annotation.RequiresApi
import expo.modules.somnibusnative.NativeSoundRoute
import expo.modules.somnibusnative.NativeSoundSpec
import java.util.Locale

/**
 * Lecture en boucle d'un son embarqué (res/raw de l'app, copié par le config plugin).
 *
 * Route 'headphones' : USAGE_MEDIA / CONTENT_TYPE_MUSIC, refusée si aucun écouteur n'est
 * présent ; un écouteur de routage (API 28+) coupe le son si le système bascule sur le
 * haut-parleur. Route 'any' : USAGE_ALARM (volume « Alarme », ignore le mode silencieux).
 */
class SoundPlayer(context: Context) {
  fun interface SpeakerLeakListener {
    fun onSpeakerLeak()
  }

  private val appContext = context.applicationContext
  private val mainHandler = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var currentSoundId: String? = null
  private var currentRoute: NativeSoundRoute? = null
  private var focusRequest: AudioFocusRequest? = null
  private var routingListener: Any? = null

  var speakerLeakListener: SpeakerLeakListener? = null

  val isPlaying: Boolean
    get() = player != null

  val playingRoute: NativeSoundRoute?
    get() = if (player != null) currentRoute else null

  /**
   * Joue (ou ajuste) le son. Retourne faux si la lecture a été refusée
   * (route 'headphones' sans écouteurs, ressource absente, erreur MediaPlayer).
   */
  fun play(spec: NativeSoundSpec): Boolean {
    if (spec.route == NativeSoundRoute.HEADPHONES && !AudioRouteMonitor.current(appContext).headphones) {
      stop()
      return false
    }
    val volume = spec.volume.coerceIn(0.0, 1.0).toFloat()
    val existing = player
    if (existing != null && currentSoundId == spec.soundId && currentRoute == spec.route) {
      existing.setVolume(volume, volume)
      return true
    }
    stop()

    val resId = resolveSound(appContext, spec.soundId)
    if (resId == 0) {
      Log.w(TAG, "sound '${spec.soundId}' not found in res/raw")
      return false
    }
    val attributes = attributesFor(spec.route)
    val mp = MediaPlayer()
    return try {
      mp.setAudioAttributes(attributes)
      appContext.resources.openRawResourceFd(resId).use { afd ->
        mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
      }
      mp.isLooping = true
      mp.setVolume(volume, volume)
      mp.prepare()
      requestFocus(attributes)
      if (spec.route == NativeSoundRoute.HEADPHONES && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        attachRoutingGuard(mp)
      }
      mp.start()
      player = mp
      currentSoundId = spec.soundId
      currentRoute = spec.route
      true
    } catch (e: Exception) {
      Log.w(TAG, "MediaPlayer failed for ${spec.soundId}", e)
      mp.release()
      abandonFocus()
      false
    }
  }

  /** Coupe immédiatement. Idempotent. */
  fun stop() {
    val mp = player
    player = null
    currentSoundId = null
    currentRoute = null
    if (mp != null) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) detachRoutingGuard(mp)
      try {
        // setVolume(0) d'abord : coupe la sortie même si stop() met quelques ms.
        mp.setVolume(0f, 0f)
        mp.stop()
      } catch (e: IllegalStateException) {
        Log.w(TAG, "stop failed", e)
      }
      mp.release()
    }
    abandonFocus()
  }

  private fun requestFocus(attributes: AudioAttributes) {
    val am = AudioRouteMonitor.audioManager(appContext)
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(attributes)
      .setAcceptsDelayedFocusGain(false)
      .setWillPauseWhenDucked(false)
      // Une alarme ne s'interrompt pas quand une autre app prend le focus : on garde la lecture.
      .setOnAudioFocusChangeListener { }
      .build()
    focusRequest = request
    am.requestAudioFocus(request)
  }

  private fun abandonFocus() {
    val request = focusRequest ?: return
    focusRequest = null
    AudioRouteMonitor.audioManager(appContext).abandonAudioFocusRequest(request)
  }

  @RequiresApi(Build.VERSION_CODES.P)
  private fun attachRoutingGuard(mp: MediaPlayer) {
    val listener = AudioRouting.OnRoutingChangedListener { router ->
      val device: AudioDeviceInfo? = router.routedDevice
      if (device != null && !AudioRouteMonitor.isHeadphoneDevice(device.type)) {
        // Le système a routé le média vers le haut-parleur : on coupe sans attendre.
        mainHandler.post { speakerLeakListener?.onSpeakerLeak() }
        try {
          mp.setVolume(0f, 0f)
        } catch (e: IllegalStateException) {
          // déjà libéré
        }
      }
    }
    mp.addOnRoutingChangedListener(listener, mainHandler)
    routingListener = listener
  }

  @RequiresApi(Build.VERSION_CODES.P)
  private fun detachRoutingGuard(mp: MediaPlayer) {
    val listener = routingListener as? AudioRouting.OnRoutingChangedListener ?: return
    routingListener = null
    try {
      mp.removeOnRoutingChangedListener(listener)
    } catch (e: RuntimeException) {
      // ignoré
    }
  }

  companion object {
    private const val TAG = "SomnibusSound"

    fun attributesFor(route: NativeSoundRoute): AudioAttributes =
      when (route) {
        NativeSoundRoute.HEADPHONES -> AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
          .build()
        NativeSoundRoute.ANY -> AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      }

    /** 'gentleChime' -> R.raw.gentlechime de l'app (noms de ressources en minuscules). */
    @SuppressLint("DiscouragedApi")
    fun resolveSound(context: Context, soundId: String): Int {
      val name = soundId.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9_]"), "_")
      return context.resources.getIdentifier(name, "raw", context.packageName)
    }
  }
}
