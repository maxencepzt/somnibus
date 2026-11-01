package expo.modules.somnibusnative.alarm

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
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
 * Moitié haute : « Descends à … » (deux lignes au plus, taille réduite si besoin) et le texte,
 * défilables. Moitié basse : un énorme bouton « Je suis réveillé » ancré en bas. Tailles en sp
 * (respectent la taille de police système), contraste élevé (blanc sur bleu nuit, bouton jaune /
 * texte noir), titre annoncé comme en-tête par TalkBack, retour haptique au clic. Le retour arrière
 * ne ferme pas l'alarme.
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

  /**
   * Mise en page pensée pour la police et l'affichage au maximum :
   * - moitié haute : zone défilable centrée (titre réduit pour tenir sur deux lignes au plus,
   *   puis texte secondaire) ;
   * - moitié basse : le bouton « Je suis réveillé », ancré en bas, occupe toute la moitié (poids 1),
   *   texte auto-ajusté (deux lignes au plus).
   */
  private fun buildContent(intent: Intent?): View {
    val program = AlarmEngine.main.currentProgram
    val title = program?.title?.takeIf { it.isNotEmpty() }
      ?: intent?.getStringExtra(AlarmNotifier.EXTRA_TITLE)?.takeIf { it.isNotEmpty() }
      ?: "Réveille-toi"
    val body = program?.body ?: intent?.getStringExtra(AlarmNotifier.EXTRA_BODY) ?: ""

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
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

    // Moitié haute : texte défilable si la police est énorme.
    val texts = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
    }
    val titleView = TextView(this).apply {
      text = title
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, TITLE_MAX_SP)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      maxLines = 2
      ellipsize = TextUtils.TruncateAt.END
      ViewCompat.setAccessibilityHeading(this, true)
    }
    fitToTwoLines(titleView)
    texts.addView(titleView, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    if (body.isNotEmpty()) {
      val bodyView = TextView(this).apply {
        text = body
        setTextColor(SECONDARY_TEXT)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
        gravity = Gravity.CENTER
      }
      val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
      lp.topMargin = dp(12)
      texts.addView(bodyView, lp)
    }
    val scroll = ScrollView(this).apply {
      isFillViewport = true
      addView(texts, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
    }
    root.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

    // Moitié basse : le bouton.
    val button = Button(this).apply {
      text = "Je suis réveillé"
      isAllCaps = false
      setTextColor(BUTTON_TEXT)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      maxLines = 2
      setAutoSizeTextTypeUniformWithConfiguration(20, 44, 2, TypedValue.COMPLEX_UNIT_SP)
      background = GradientDrawable().apply {
        cornerRadius = dp(32).toFloat()
        setColor(BUTTON_BACKGROUND)
      }
      contentDescription = "Je suis réveillé. Arrête l'alarme."
      setOnClickListener { view -> onAwake(view) }
    }
    val buttonLp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
    buttonLp.topMargin = dp(16)
    root.addView(button, buttonLp)

    // Titre de fenêtre : annoncé par TalkBack à l'ouverture.
    setTitle("$title. $body")
    return root
  }

  /** Réduit la taille du titre (de [TITLE_MAX_SP] à [TITLE_MIN_SP]) jusqu'à tenir sur deux lignes. */
  private fun fitToTwoLines(view: TextView) {
    var fittedWidth = -1
    view.addOnLayoutChangeListener { v, left, _, right, _, _, _, _, _ ->
      val width = (right - left) - v.paddingLeft - v.paddingRight
      if (width <= 0 || width == fittedWidth) return@addOnLayoutChangeListener
      fittedWidth = width
      val text = view.text
      val paint = TextPaint(view.paint)
      var size = TITLE_MAX_SP
      while (size > TITLE_MIN_SP) {
        paint.textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, size, resources.displayMetrics)
        val layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, width).build()
        if (layout.lineCount <= 2) break
        size -= 2f
      }
      view.post { view.setTextSize(TypedValue.COMPLEX_UNIT_SP, size) }
    }
  }

  private fun onAwake(view: View) {
    TripController.onUserAcknowledged(this)
    // Après l'arrêt du vibreur d'alarme, sinon l'annulation couperait aussi ce retour haptique.
    val feedback = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      HapticFeedbackConstants.CONFIRM
    } else {
      HapticFeedbackConstants.VIRTUAL_KEY
    }
    view.performHapticFeedback(feedback)
    finishAndRemoveTask()
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()

  companion object {
    private const val TITLE_MAX_SP = 40f
    private const val TITLE_MIN_SP = 22f
    private val BACKGROUND = Color.rgb(0x0B, 0x10, 0x20)
    private val SECONDARY_TEXT = Color.rgb(0xE6, 0xE9, 0xF2)
    private val BUTTON_BACKGROUND = Color.rgb(0xFF, 0xD5, 0x4F)
    private val BUTTON_TEXT = Color.rgb(0x0B, 0x10, 0x20)
  }
}
