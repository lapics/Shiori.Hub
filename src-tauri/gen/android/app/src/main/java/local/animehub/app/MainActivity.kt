package local.animehub.app

import android.content.pm.ActivityInfo
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  private var playing = false
  private val root: View by lazy { findViewById(android.R.id.content) }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // The page keeps clear of the system bars and the keyboard; a video takes the whole screen.
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      if (playing) view.setPadding(0, 0, 0, 0) else view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      insets
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(Phone(), "Phone")
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        webView.evaluateJavascript("window.goBack?.() ?? false") { if (it != "true") moveTaskToBack(true) }
      }
    })
  }

  /** What the page cannot do by itself; called from ui/js as window.Phone. */
  inner class Phone {
    @JavascriptInterface
    fun player(on: Boolean) = runOnUiThread {
      playing = on
      requestedOrientation = if (on) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
      val bars = WindowCompat.getInsetsController(window, root)
      bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      if (on) {
        bars.hide(WindowInsetsCompat.Type.systemBars())
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      } else {
        bars.show(WindowInsetsCompat.Type.systemBars())
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      }
      ViewCompat.requestApplyInsets(root)
    }

    /** Colour under the system bars, "r,g,b", and whether their icons have to be dark. */
    @JavascriptInterface
    fun bars(light: Boolean, colour: String) = runOnUiThread {
      val (r, g, b) = colour.split(",").map { it.trim().toInt() }
      root.setBackgroundColor(Color.rgb(r, g, b))
      WindowCompat.getInsetsController(window, root).apply {
        isAppearanceLightStatusBars = light
        isAppearanceLightNavigationBars = light
      }
    }
  }
}
