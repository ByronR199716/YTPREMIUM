package expo.modules.noutubeview

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * YTPremium: "Mis descargas". Como en SpotTube, las descargas nuevas se guardan en la carpeta
 * propia de la app (sin permisos, siempre legible sin internet) y se reproducen desde ahí.
 * Las descargas anteriores siguen en la carpeta Descargas (content://) y también se muestran.
 */
object NouOffline {
  private const val THUMB_DIR = "offline-thumbs"
  private const val MEDIA_DIR = "Descargas"
  private val MEDIA_EXTENSIONS = setOf("mp4", "webm", "mkv", "m4a", "mp3", "opus", "ogg", "aac", "3gp", "mov")

  /** Carpeta propia de la app donde quedan las descargas nuevas. */
  fun mediaDir(context: Context): File {
    val dir = context.getExternalFilesDir(MEDIA_DIR) ?: File(context.filesDir, MEDIA_DIR)
    dir.mkdirs()
    return dir
  }

  /** Mueve el archivo terminado de yt-dlp a la carpeta de la app y devuelve su file://. */
  fun saveToAppFolder(context: Context, source: File): Uri {
    val dir = mediaDir(context)
    val base = source.nameWithoutExtension.take(150).ifBlank { "video" }
    val ext = source.extension.ifBlank { "mp4" }
    var target = File(dir, "$base.$ext")
    var n = 1
    while (target.exists()) target = File(dir, "$base (${n++}).$ext")
    if (!source.renameTo(target)) {
      source.inputStream().use { input -> target.outputStream().use { input.copyTo(it) } }
      source.delete()
    }
    if (!target.isFile || target.length() <= 0L) throw Exception("No se pudo guardar la descarga")
    return Uri.fromFile(target)
  }

  /** true: hay internet comprobado; false: sin internet; null: no se sabe. */
  fun isOnline(context: Context): Boolean? = try {
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
    val caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
    caps != null &&
      caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
      caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED)
  } catch (_: Throwable) {
    null
  }

  private fun isFileUri(uri: Uri) = uri.scheme == "file"

  private fun thumbFile(context: Context, key: String): File {
    val safe = key.replace(Regex("[^A-Za-z0-9_-]"), "_").take(60).ifBlank { "item" }
    return File(File(context.filesDir, THUMB_DIR).apply { mkdirs() }, "$safe.jpg")
  }

  private fun saveBitmap(bitmap: Bitmap, file: File): Boolean = try {
    val scaled = if (bitmap.width > 640) {
      Bitmap.createScaledBitmap(bitmap, 640, (bitmap.height * 640f / bitmap.width).toInt().coerceAtLeast(1), true)
    } else bitmap
    FileOutputStream(file).use { scaled.compress(Bitmap.CompressFormat.JPEG, 85, it) }
    file.length() > 0
  } catch (_: Throwable) {
    file.delete()
    false
  }

  private fun downloadThumb(url: String, file: File): Boolean {
    try {
      val conn = URL(url).openConnection() as HttpURLConnection
      conn.connectTimeout = 6_000
      conn.readTimeout = 10_000
      try {
        if (conn.responseCode != 200) return false
        val bitmap = conn.inputStream.use { BitmapFactory.decodeStream(it) } ?: return false
        // YouTube responde con una imagen gris de 120x90 cuando esa miniatura no existe.
        if (bitmap.width < 200) return false
        return saveBitmap(bitmap, file)
      } finally {
        conn.disconnect()
      }
    } catch (_: Throwable) {
      return false
    }
  }

  /** Datos de un archivo descargado. Nunca lanza: lo que no se pueda leer queda vacío. */
  fun prepare(context: Context, uriString: String, thumbUrls: List<String>, key: String): Map<String, Any> {
    val uri = Uri.parse(uriString)
    var durationMs = 0L
    var hasVideo = false
    var width = 0
    var height = 0
    var thumbnail = ""
    val file = thumbFile(context, key)
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(context, uri)
      durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      hasVideo = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) == "yes"
      width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      if (thumbUrls.any { downloadThumb(it, file) }) {
        thumbnail = Uri.fromFile(file).toString()
      } else {
        val frame = if (hasVideo) {
          retriever.getFrameAtTime((durationMs * 1000L / 10L).coerceAtLeast(0L), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        } else {
          retriever.embeddedPicture?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
        }
        if (frame != null && saveBitmap(frame, file)) thumbnail = Uri.fromFile(file).toString()
      }
    } catch (_: Throwable) {
      if (thumbnail.isBlank() && thumbUrls.any { downloadThumb(it, file) }) thumbnail = Uri.fromFile(file).toString()
    } finally {
      try { retriever.release() } catch (_: Throwable) {}
    }
    val info = query(context, uri)
    val mime = info?.mime.orEmpty()
    return mapOf(
      "durationMs" to durationMs.toDouble(),
      "hasVideo" to (hasVideo || mime.startsWith("video/")),
      "width" to width,
      "height" to height,
      "thumbnail" to thumbnail,
      "size" to (info?.size ?: 0L).toDouble(),
      "mime" to mime,
      "name" to info?.name.orEmpty(),
    )
  }

  private data class Info(val name: String, val mime: String, val size: Long)

  private fun query(context: Context, uri: Uri): Info? = try {
    if (isFileUri(uri)) {
      val file = File(uri.path.orEmpty())
      if (!file.isFile) null
      else Info(
        file.name,
        MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase()).orEmpty(),
        file.length(),
      )
    } else context.contentResolver.query(
      uri,
      arrayOf(MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.MIME_TYPE, MediaStore.MediaColumns.SIZE),
      null, null, null,
    )?.use { c ->
      if (!c.moveToFirst()) null
      else Info(c.getString(0).orEmpty(), c.getString(1).orEmpty(), c.getLong(2))
    }
  } catch (_: Throwable) {
    null
  }

  /** true si el archivo sigue en el teléfono y la app lo puede leer. */
  fun exists(context: Context, uriString: String): Boolean {
    val uri = Uri.parse(uriString)
    val info = query(context, uri) ?: return false
    if (info.size <= 0L) return false
    if (isFileUri(uri)) return File(uri.path.orEmpty()).canRead()
    return try {
      context.contentResolver.openFileDescriptor(uri, "r")?.use { true } ?: false
    } catch (_: Throwable) {
      false
    }
  }

  /** Videos y audios de la carpeta de la app y los que versiones anteriores guardaron en Descargas. */
  fun listOwn(context: Context): List<Map<String, Any>> {
    val own = mediaDir(context).listFiles().orEmpty()
      .filter { it.isFile && it.length() > 0L && it.extension.lowercase() in MEDIA_EXTENSIONS }
      .map { file ->
        mapOf<String, Any>(
          "uri" to Uri.fromFile(file).toString(),
          "name" to file.name,
          "mime" to MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase()).orEmpty(),
          "size" to file.length().toDouble(),
          "addedAt" to file.lastModified().toDouble(),
        )
      }
    return own + listOldDownloads(context)
  }

  private fun listOldDownloads(context: Context): List<Map<String, Any>> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return emptyList()
    val collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI
    val projection = arrayOf(
      MediaStore.MediaColumns._ID,
      MediaStore.MediaColumns.DISPLAY_NAME,
      MediaStore.MediaColumns.MIME_TYPE,
      MediaStore.MediaColumns.SIZE,
      MediaStore.MediaColumns.DATE_ADDED,
    )
    val (selection, args) = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      "${MediaStore.MediaColumns.OWNER_PACKAGE_NAME} = ? AND ${MediaStore.MediaColumns.IS_PENDING} = 0" to arrayOf(context.packageName)
    } else {
      "${MediaStore.MediaColumns.IS_PENDING} = 0" to null
    }
    val out = mutableListOf<Map<String, Any>>()
    try {
      context.contentResolver.query(collection, projection, selection, args, "${MediaStore.MediaColumns.DATE_ADDED} DESC")?.use { c ->
        while (c.moveToNext()) {
          val name = c.getString(1).orEmpty()
          val mime = c.getString(2).orEmpty()
          val ext = name.substringAfterLast('.', "").lowercase()
          val isMedia = mime.startsWith("video/") || mime.startsWith("audio/") || ext in MEDIA_EXTENSIONS
          if (!isMedia || c.getLong(3) <= 0L) continue
          out.add(
            mapOf(
              "uri" to ContentUris.withAppendedId(collection, c.getLong(0)).toString(),
              "name" to name,
              "mime" to mime,
              "size" to c.getLong(3).toDouble(),
              "addedAt" to (c.getLong(4) * 1000L).toDouble(),
            ),
          )
        }
      }
    } catch (_: Throwable) {
    }
    return out
  }

  /** Borra el archivo del teléfono y su miniatura. true si ya no existe. */
  fun delete(context: Context, uriString: String, key: String): Boolean {
    thumbFile(context, key).delete()
    val uri = Uri.parse(uriString)
    if (isFileUri(uri)) {
      val file = File(uri.path.orEmpty())
      // Solo se borra dentro de la carpeta de la app.
      if (file.canonicalPath.startsWith(mediaDir(context).canonicalPath)) file.delete()
      return !file.exists()
    }
    return try {
      context.contentResolver.delete(Uri.parse(uriString), null, null)
      !exists(context, uriString)
    } catch (_: Throwable) {
      !exists(context, uriString)
    }
  }
}
