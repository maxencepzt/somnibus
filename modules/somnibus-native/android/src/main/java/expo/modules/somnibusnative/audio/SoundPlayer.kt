package expo.modules.somnibusnative.audio

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.AudioRouting
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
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
 * Route 'headphones' : USAGE_MEDIA / CONTENT_TYPE_MUSIC.
 * - Refusée si aucun écouteur n'est présent, ou (API < 28) si la sortie média n'est pas un écouteur.
 * - API 28+ : `setPreferredDevice(écouteur)` avant `start()`, lecture démarrée à volume 0, puis
 *   vérification de `routedDevice` : si le système a routé ailleurs que vers un écouteur, le son
 *   reste muet et l'appelant reçoit [Result.LEAKED]. Un écouteur de routage coupe ensuite le son
 *   si la sortie bascule sur le haut-parleur en cours de lecture.
 * - Volume média (STREAM_MUSIC) à 0 : lecture inutile, [Result.SILENT].
 *
 * Route 'any' : USAGE_ALARM (volume « Alarme », ignore le mode silencieux). Si le son embarqué
 * est introuvable ou illisible, repli sur la sonnerie d'alarme par défaut du téléphone.
 */
class SoundPlayer(context: Context) {
  enum class Result {
    /** Le son joue (sur un écouteur pour la route 'headphones'). */
    PLAYING,

    /** Route 'headphones' sans écouteur : rien n'a été joué. */
    NO_HEADPHONES,

    /** Route 'headphones' routée vers autre chose qu'un écouteur : coupé avant d'être audible. */
    LEAKED,

    /** Route 'headphones' avec un volume média nul : rien d'audible. */
    SILENT,

    /** Ressource absente ou erreur MediaPlayer (et, pour 'any', sonnerie par défaut indisponible). */
    FAILED
  }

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

  /** Joue (ou ajuste le volume du son déjà en cours). */
  fun play(spec: NativeSoundSpec): Result {
    val volume = spec.volume.coerceIn(0.0, 1.0).toFloat()
    if (spec.route == NativeSoundRoute.HEADPHONES) {
      val check = headphonesPreflight()
      if (check != Result.PLAYING) {
        stop()
        return check
      }
    }
    val existing = player
    if (existing != null && currentSoundId == spec.soundId && currentRoute == spec.route) {
      existing.setVolume(volume, volume)
      return Result.PLAYING
    }
    stop()

    val resId = resolveSound(appContext, spec.soundId)
    val result = if (resId != 0) start(spec.route, volume, rawUri(resId), spec.soundId) else Result.FAILED
    if (result == Result.FAILED && spec.route == NativeSoundRoute.ANY) {
      Log.w(TAG, "sound '${spec.soundId}' unavailable, falling back to the default alarm ringtone")
      val fallback = defaultAlarmUri() ?: return Result.FAILED
      return start(NativeSoundRoute.ANY, volume, fallback, FALLBACK_ID)
    }
    return result
  }

  /** Coupe immédiatement. Idempotent. */
  fun stop() {
    val mp = player
    player = null
    currentSoundId = null
    currentRoute = null
    if (mp != null) release(mp)
    abandonFocus()
  }

  private fun headphonesPreflight(): Result {
    val am = AudioRouteMonitor.audioManager(appContext)
    if (!AudioRouteMonitor.current(appContext).headphones) return Result.NO_HEADPHONES
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P && !legacyMediaGoesToHeadphones(am)) return Result.NO_HEADPHONES
    if (am.getStreamVolume(AudioManager.STREAM_MUSIC) <= 0) return Result.SILENT
    return Result.PLAYING
  }

  /** API 26-27 : pas de routedDevice ; on s'appuie sur l'état de routage historique d'AudioManager. */
  @Suppress("DEPRECATION")
  private fun legacyMediaGoesToHeadphones(am: AudioManager): Boolean = am.isWiredHeadsetOn || am.isBluetoothA2dpOn

  private fun start(route: NativeSoundRoute, volume: Float, uri: Uri, soundId: String): Result {
    val attributes = attributesFor(route)
    val headphones = route == NativeSoundRoute.HEADPHONES
    val mp = MediaPlayer()
    try {
      mp.setAudioAttributes(attributes)
      mp.setDataSource(appContext, uri)
      mp.isLooping = true
      // Route 'headphones' : on démarre muet et on ne monte le volume qu'une fois le routage vérifié.
      val initial = if (headphones) 0f else volume
      mp.setVolume(initial, initial)
      mp.prepare()
      if (headphones && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        AudioRouteMonitor.headphoneDevice(appContext)?.let { mp.setPreferredDevice(it) }
      }
      requestFocus(attributes)
      mp.start()
      player = mp
      currentRoute = route
      currentSoundId = soundId
      if (headphones) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          if (!isRoutedToHeadphones(mp)) {
            Log.w(TAG, "media routed to a non-headphone device, muting")
            stop()
            return Result.LEAKED
          }
          attachRoutingGuard(mp)
        }
        mp.setVolume(volume, volume)
      }
      return Result.PLAYING
    } catch (e: Exception) {
      Log.w(TAG, "MediaPlayer failed for $uri", e)
      if (player === mp) {
        player = null
        currentRoute = null
        currentSoundId = null
      }
      release(mp)
      abandonFocus()
      return Result.FAILED
    }
  }

  private fun release(mp: MediaPlayer) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) detachRoutingGuard(mp)
    try {
      // setVolume(0) d'abord : coupe la sortie même si stop() met quelques ms.
      mp.setVolume(0f, 0f)
      mp.stop()
    } catch (e: IllegalStateException) {
      // pas encore démarré ou déjà arrêté
    }
    mp.release()
  }

  /** `routedDevice` nul (routage pas encore établi) : on s'en remet à setPreferredDevice et à l'écouteur de routage. */
  @RequiresApi(Build.VERSION_CODES.P)
  private fun isRoutedToHeadphones(mp: MediaPlayer): Boolean {
    val device: AudioDeviceInfo = mp.routedDevice ?: return true
    return AudioRouteMonitor.isHeadphoneDevice(device.type)
  }

  private fun requestFocus(attributes: AudioAttributes) {
    abandonFocus()
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(attributes)
      .setAcceptsDelayedFocusGain(false)
      .setWillPauseWhenDucked(false)
      // Une alarme ne s'interrompt pas quand une autre app prend le focus : on garde la lecture.
      .setOnAudioFocusChangeListener { }
      .build()
    focusRequest = request
    AudioRouteMonitor.audioManager(appContext).requestAudioFocus(request)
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
        try {
          mp.setVolume(0f, 0f)
        } catch (e: IllegalStateException) {
          // déjà libéré
        }
        mainHandler.post { speakerLeakListener?.onSpeakerLeak() }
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

  private fun rawUri(resId: Int): Uri = Uri.parse("android.resource://${appContext.packageName}/$resId")

  private fun defaultAlarmUri(): Uri? =
    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

  companion object {
    private const val TAG = "SomnibusSound"
    private const val FALLBACK_ID = "__defaultAlarm"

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

    /**
     * Nom de ressource, même règle que le config plugin (toResourceFileName) : minuscules,
     * caractères hors [a-z0-9_] remplacés par '_', préfixe 's_' si le nom commence par un chiffre.
     * 'gentleChime' -> R.raw.gentlechime de l'app.
     */
    fun resourceName(soundId: String): String {
      val base = soundId.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9_]"), "_")
      return if (base.firstOrNull()?.isDigit() == true) "s_$base" else base
    }

    @SuppressLint("DiscouragedApi")
    fun resolveSound(context: Context, soundId: String): Int =
      context.resources.getIdentifier(resourceName(soundId), "raw", context.packageName)
  }
}
