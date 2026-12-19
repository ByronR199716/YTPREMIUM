package expo.modules.noutubeview

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.annotation.OptIn
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import org.json.JSONArray

/**
 * YTPremium: reproductor de "Mis descargas". Reproduce los archivos guardados en el teléfono,
 * sin internet, a pantalla completa. Recuerda dónde quedó cada video.
 */
@OptIn(UnstableApi::class)
class NouOfflinePlayerActivity : Activity() {
  /** Flecha "atrás" blanca, dibujada sin recursos. */
  private class BackArrowDrawable(private val stroke: Float) : android.graphics.drawable.Drawable() {
    private val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      style = android.graphics.Paint.Style.STROKE
      strokeWidth = stroke
      strokeCap = android.graphics.Paint.Cap.ROUND
      strokeJoin = android.graphics.Paint.Join.ROUND
    }
    private val size = (stroke * 10).toInt()

    override fun draw(canvas: android.graphics.Canvas) {
      val b = bounds
      val s = minOf(b.width(), b.height()) * 0.8f
      val cx = b.exactCenterX()
      val cy = b.exactCenterY()
      val path = android.graphics.Path().apply {
        moveTo(cx + s / 2, cy)
        lineTo(cx - s / 2, cy)
        moveTo(cx - s / 2 + s * 0.4f, cy - s * 0.4f)
        lineTo(cx - s / 2, cy)
        lineTo(cx - s / 2 + s * 0.4f, cy + s * 0.4f)
      }
      canvas.drawPath(path, paint)
    }

    override fun getIntrinsicWidth() = size
    override fun getIntrinsicHeight() = size
    override fun setAlpha(alpha: Int) { paint.alpha = alpha }
    override fun setColorFilter(colorFilter: android.graphics.ColorFilter?) { paint.colorFilter = colorFilter }
    @Deprecated("Deprecated in Java")
    override fun getOpacity() = android.graphics.PixelFormat.TRANSLUCENT
  }


  companion object {
    private const val EXTRA_ITEMS = "items"
    private const val EXTRA_INDEX = "index"
    private const val EXTRA_ERROR = "errorText"

    fun start(context: Context, itemsJson: String, index: Int, errorText: String) {
      val intent = Intent(context, NouOfflinePlayerActivity::class.java)
        .putExtra(EXTRA_ITEMS, itemsJson)
        .putExtra(EXTRA_INDEX, index)
        .putExtra(EXTRA_ERROR, errorText)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }
  }

  private data class Item(val uri: String, val title: String, val subtitle: String, val thumbnail: String)

  private var player: ExoPlayer? = null
  private lateinit var playerView: PlayerView
  private lateinit var topBar: LinearLayout
  private lateinit var titleView: TextView
  private lateinit var subtitleView: TextView
  private var items: List<Item> = emptyList()
  private var landscape = false
  private var orientationChosen = false

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    try {
      setUp()
    } catch (e: Throwable) {
      android.util.Log.e("NouOfflinePlayer", "No se pudo abrir el reproductor", e)
      player?.release()
      player = null
      Toast.makeText(this, "No se pudo abrir el reproductor: ${e.javaClass.simpleName} ${e.message.orEmpty()}".take(200), Toast.LENGTH_LONG).show()
      finish()
    }
  }

  private fun setUp() {
    items = parseItems(intent.getStringExtra(EXTRA_ITEMS).orEmpty())
    if (items.isEmpty()) {
      finish()
      return
    }
    val startIndex = intent.getIntExtra(EXTRA_INDEX, 0).coerceIn(0, items.size - 1)

    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    window.decorView.setBackgroundColor(Color.BLACK)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      window.attributes = window.attributes.apply {
        layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      }
    }
    WindowCompat.setDecorFitsSystemWindows(window, false)
    hideSystemBars()

    val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
    playerView = PlayerView(this).apply {
      setShowNextButton(items.size > 1)
      setShowPreviousButton(items.size > 1)
      setShowSubtitleButton(false)
      setShowShuffleButton(false)
      setArtworkDisplayMode(PlayerView.ARTWORK_DISPLAY_MODE_FIT)
      setKeepContentOnPlayerReset(true)
      controllerShowTimeoutMs = 3_500
      setControllerVisibilityListener(object : PlayerView.ControllerVisibilityListener {
        override fun onVisibilityChanged(visibility: Int) {
          if (::topBar.isInitialized) topBar.visibility = visibility
        }
      })
      setFullscreenButtonClickListener(object : PlayerView.FullscreenButtonClickListener {
        override fun onFullscreenButtonClick(isFullscreen: Boolean) {
          setLandscape(!landscape)
        }
      })
    }
    root.addView(playerView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    root.addView(buildTopBar(), FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP))
    setContentView(root)

    val exo = ExoPlayer.Builder(this).build()
    player = exo
    exo.setAudioAttributes(
      AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),
      true,
    )
    exo.setHandleAudioBecomingNoisy(true)
    exo.setMediaItems(
      items.map { item ->
        MediaItem.Builder()
          .setUri(Uri.parse(item.uri))
          .setMediaId(item.uri)
          .setMediaMetadata(MediaMetadata.Builder().setTitle(item.title).setArtist(item.subtitle).build())
          .build()
      },
      startIndex,
      NouOffline.position(this, items[startIndex].uri),
    )
    exo.addListener(object : Player.Listener {
      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        showItem(exo.currentMediaItemIndex)
        // Al pasar al siguiente, retomar donde había quedado ese video.
        if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK) {
          val saved = mediaItem?.mediaId?.let { NouOffline.position(this@NouOfflinePlayerActivity, it) } ?: 0L
          if (saved > 0L) exo.seekTo(saved)
        }
      }

      override fun onVideoSizeChanged(videoSize: VideoSize) {
        if (orientationChosen || videoSize.width <= 0 || videoSize.height <= 0) return
        orientationChosen = true
        // Video horizontal: girar a horizontal como hace YouTube.
        if (videoSize.width > videoSize.height) setLandscape(true)
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_ENDED) {
          exo.currentMediaItem?.mediaId?.let { NouOffline.savePosition(this@NouOfflinePlayerActivity, it, 0L, 0L) }
        }
      }

      override fun onPlayerError(error: PlaybackException) {
        Toast.makeText(
          this@NouOfflinePlayerActivity,
          intent.getStringExtra(EXTRA_ERROR).orEmpty().ifBlank { error.errorCodeName },
          Toast.LENGTH_LONG,
        ).show()
        if (exo.hasNextMediaItem()) {
          exo.seekToNextMediaItem()
          exo.prepare()
          exo.play()
        }
      }
    })
    playerView.player = exo
    showItem(startIndex)
    exo.prepare()
    exo.play()
  }

  private fun parseItems(json: String): List<Item> = try {
    val array = JSONArray(json)
    (0 until array.length()).mapNotNull { i ->
      val o = array.optJSONObject(i) ?: return@mapNotNull null
      val uri = o.optString("uri")
      if (uri.isBlank()) null
      else Item(uri, o.optString("title"), o.optString("subtitle"), o.optString("thumbnail"))
    }
  } catch (_: Throwable) {
    emptyList()
  }

  private fun buildTopBar(): View {
    topBar = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(Color.argb(200, 0, 0, 0), Color.TRANSPARENT),
      )
      setPadding(dp(8), dp(28), dp(16), dp(28))
    }
    val back = ImageButton(this).apply {
      setImageDrawable(BackArrowDrawable(dp(2).toFloat()))
      scaleType = android.widget.ImageView.ScaleType.CENTER
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.argb(90, 0, 0, 0))
      }
      contentDescription = "Atrás"
      setOnClickListener { finish() }
    }
    topBar.addView(back, LinearLayout.LayoutParams(dp(44), dp(44)))
    val texts = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(12), 0, 0, 0)
    }
    titleView = TextView(this).apply {
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
      typeface = Typeface.DEFAULT_BOLD
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    subtitleView = TextView(this).apply {
      setTextColor(Color.argb(200, 255, 255, 255))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    texts.addView(titleView)
    texts.addView(subtitleView)
    topBar.addView(texts, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    return topBar
  }

  private fun showItem(index: Int) {
    val item = items.getOrNull(index) ?: return
    titleView.text = item.title
    subtitleView.text = item.subtitle
    subtitleView.visibility = if (item.subtitle.isBlank()) View.GONE else View.VISIBLE
    // Para los audios: la miniatura ocupa la pantalla en lugar de un fondo negro.
    val artwork = try {
      item.thumbnail.takeIf { it.startsWith("file://") }
        ?.let { android.graphics.BitmapFactory.decodeFile(Uri.parse(it).path) }
        ?.let { BitmapDrawable(resources, it) }
    } catch (_: Throwable) {
      null
    }
    playerView.setDefaultArtwork(artwork)
  }

  private fun setLandscape(value: Boolean) {
    landscape = value
    requestedOrientation = if (value) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
    playerView.setFullscreenButtonState(value)
  }

  private fun hideSystemBars() {
    WindowCompat.getInsetsController(window, window.decorView).apply {
      systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      hide(WindowInsetsCompat.Type.systemBars())
    }
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) hideSystemBars()
  }

  private fun saveCurrentPosition() {
    val exo = player ?: return
    val id = exo.currentMediaItem?.mediaId ?: return
    if (exo.playbackState == Player.STATE_ENDED) return
    NouOffline.savePosition(this, id, exo.currentPosition, exo.duration.takeIf { it != C.TIME_UNSET } ?: 0L)
  }

  override fun onStop() {
    super.onStop()
    saveCurrentPosition()
    player?.pause()
  }

  override fun onDestroy() {
    saveCurrentPosition()
    player?.release()
    player = null
    super.onDestroy()
  }
}
