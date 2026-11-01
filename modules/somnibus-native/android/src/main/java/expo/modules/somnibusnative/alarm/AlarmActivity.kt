package expo.modules.somnibusnative.alarm

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.somnibusnative.trip.TripController

/**
 * Écran d'alarme natif, ouvert par l'intent plein écran de la notification (écran verrouillé
 * ou éteint, app en arrière-plan ou processus relancé sans JS).
 *
 * Très grand « Descends à … » et un énorme bouton « Je suis réveillé ». Tailles en sp (respectent
 * la taille de police système), contraste élevé (blanc sur bleu nuit, bouton jaune / texte noir),
 * titre annoncé comme en-tête par TalkBack. Le retour arrière ne ferme pas l'alarme.
 */
class AlarmActivity : Activity() {
  private val stateListener = AlarmEngine.StateListener { playing -> if (!playing) finishAndRemoveTask() }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    showOverLockScreen()
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    if (!AlarmEngine.main.isPlaying) {
      // Notification périmée (alarme déjà arrêtée) : rien à afficher.
      finishAndRemoveTask()
      return
    }

    setContentView(buildContent(intent))
    AlarmEngine.main.addStateListener(stateListener)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) registerBackBlocker()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    setContentView(buildContent(intent))
  }

  override fun onDestroy() {
    AlarmEngine.main.removeStateListener(stateListener)
    super.onDestroy()
  }

  @Deprecated("Remplacé par OnBackInvokedCallback sur API 33+")
  override fun onBackPressed() {
    // Volontairement ignoré : seule l'action « Je suis réveillé » arrête l'alarme.
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun registerBackBlocker() {
    onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { }
  }

  private fun showOverLockScreen() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
  }

  private fun buildContent(intent: Intent?): View {
    val program = AlarmEngine.main.currentProgram
    val title = program?.title?.takeIf { it.isNotEmpty() }
      ?: intent?.getStringExtra(AlarmNotifier.EXTRA_TITLE)?.takeIf { it.isNotEmpty() }
      ?: "Réveille-toi"
    val body = program?.body ?: intent?.getStringExtra(AlarmNotifier.EXTRA_BODY) ?: ""

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setBackgroundColor(BACKGROUND)
      layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    }
    val pad = dp(24)
    root.setPadding(pad, pad, pad, pad)
    // Edge-to-edge (cible SDK 35+) : on décale le contenu hors des barres système.
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      view.setPadding(pad + bars.left, pad + bars.top, pad + bars.right, pad + bars.bottom)
      insets
    }

    val spacerTop = View(this)
    root.addView(spacerTop, LinearLayout.LayoutParams(0, 0, 1f))

    val titleView = TextView(this).apply {
      text = title
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 40f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      ViewCompat.setAccessibilityHeading(this, true)
    }
    root.addView(titleView, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

    if (body.isNotEmpty()) {
      val bodyView = TextView(this).apply {
        text = body
        setTextColor(SECONDARY_TEXT)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
        gravity = Gravity.CENTER
      }
      val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      lp.topMargin = dp(16)
      root.addView(bodyView, lp)
    }

    val spacerBottom = View(this)
    root.addView(spacerBottom, LinearLayout.LayoutParams(0, 0, 1f))

    val button = Button(this).apply {
      text = "Je suis réveillé"
      isAllCaps = false
      setTextColor(BUTTON_TEXT)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 30f)
      typeface = Typeface.DEFAULT_BOLD
      minHeight = dp(140)
      background = GradientDrawable().apply {
        cornerRadius = dp(28).toFloat()
        setColor(BUTTON_BACKGROUND)
      }
      contentDescription = "Je suis réveillé. Arrête l'alarme."
      setOnClickListener { onAwake() }
    }
    root.addView(button, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

    // Titre de fenêtre : annoncé par TalkBack à l'ouverture.
    setTitle("$title. $body")
    return root
  }

  private fun onAwake() {
    TripController.onUserAcknowledged(this)
    finishAndRemoveTask()
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()

  companion object {
    private val BACKGROUND = Color.rgb(0x0B, 0x10, 0x20)
    private val SECONDARY_TEXT = Color.rgb(0xE6, 0xE9, 0xF2)
    private val BUTTON_BACKGROUND = Color.rgb(0xFF, 0xD5, 0x4F)
    private val BUTTON_TEXT = Color.rgb(0x0B, 0x10, 0x20)
  }
}
