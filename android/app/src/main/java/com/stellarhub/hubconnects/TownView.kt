package com.stellarhub.hubconnects

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.MotionEvent
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.ByteArrayInputStream

/** v0.16: the 3D colony. The same viewer as the desktop dashboard (desktop/town/viewer3d), bundled in the app
 *  and shown in a WebView. The app keeps fetching /api/world, /api/status and rooms itself and hands them over;
 *  3D models (/api/models, /models/...) are fetched through the app so the pair code never reaches the page.
 *  Its public functions are the same as the old 2D view, so MainActivity barely changed. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class TownView(context: Context) : WebView(context) {

    /** Asks the app to fetch a room from the hub (GET /api/interior/<id>), then hand it to setRoom. */
    var onNeedRoom: ((String) -> Unit)? = null
    var onBuildingTap: ((String) -> Unit)? = null
    /** Called when the view goes inside or back outside, so the app can update its buttons. */
    var onViewChanged: (() -> Unit)? = null
    /** Fetches a hub path (like /models/buildings/home.glb) with the pair code. Runs off the main thread. */
    var fetchBytes: ((String) -> ByteArray?)? = null

    /** Follow the resident into buildings automatically. */
    var follow = true
        set(value) { field = value; call("T3.follow = $value") }

    private var inside = false
    private var canInside = false
    private var room: String? = null
    val isInside get() = inside
    val roomName: String? get() = if (inside) room else null
    val canGoInside get() = canInside

    private val main = Handler(Looper.getMainLooper())
    private var ready = false
    private val queue = ArrayList<String>()

    init {
        setBackgroundColor(Color.BLACK)
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.mediaPlaybackRequiresUserGesture = true
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        addJavascriptInterface(Bridge(), "HubBridge")
        webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse =
                serve(req.url.host, req.url.path ?: "/")

            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest) = true   // never navigate away
        }
        loadUrl("https://$HOST/viewer3d/app.html")
    }

    /** Only our own pretend host is answered: the viewer's files from the app, models through the hub. Nothing else loads. */
    private fun serve(host: String?, path: String): WebResourceResponse {
        if (host != HOST) return empty(403)
        return try {
            when {
                path.startsWith("/viewer3d/") -> {
                    val name = path.removePrefix("/viewer3d/")
                    if (name.contains("..") || !Regex("[a-z0-9_./-]{1,80}").matches(name)) return empty(404)
                    val mime = when (name.substringAfterLast('.')) {
                        "js" -> "text/javascript"; "html" -> "text/html"; "css" -> "text/css"; else -> "application/octet-stream"
                    }
                    WebResourceResponse(mime, "utf-8", context.assets.open(name))
                }
                path == "/api/models" -> ok("application/json", fetchBytes?.invoke(path))
                Regex("/models/[a-z]+/[a-z0-9_]{1,40}\\.glb").matches(path) -> ok("model/gltf-binary", fetchBytes?.invoke(path))
                else -> empty(404)
            }
        } catch (e: Exception) {
            empty(404)
        }
    }

    private fun ok(mime: String, data: ByteArray?) =
        if (data == null) empty(404) else WebResourceResponse(mime, null, 200, "OK", mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(data))

    private fun empty(code: Int) = WebResourceResponse("text/plain", "utf-8", code, if (code == 404) "Not Found" else "Forbidden",
        emptyMap(), ByteArrayInputStream(ByteArray(0)))

    private inner class Bridge {
        @JavascriptInterface fun ready() = main.post {
            ready = true
            call("T3.follow = $follow")
            queue.forEach { evaluateJavascript(it, null) }
            queue.clear()
        }
        @JavascriptInterface fun needRoom(id: String) = main.post { onNeedRoom?.invoke(id) }
        @JavascriptInterface fun buildingTap(id: String) = main.post { onBuildingTap?.invoke(id) }
        @JavascriptInterface fun state(json: String) = main.post {
            val j = try { JSONObject(json) } catch (e: Exception) { return@post }
            val changed = j.optBoolean("inside") != inside || j.optBoolean("canGoInside") != canInside
            inside = j.optBoolean("inside")
            canInside = j.optBoolean("canGoInside")
            room = j.optString("roomName").takeIf { it.isNotBlank() && it != "null" }
            if (changed) onViewChanged?.invoke()
        }
    }

    private fun call(js: String) {
        if (ready) evaluateJavascript(js, null) else queue.add(js)
    }

    private fun q(s: String?) = if (s == null) "null" else JSONObject.quote(s)

    fun setWorld(world: JSONObject) {
        queue.removeAll { it.startsWith("T3.setWorld(") }      // only the newest world matters
        call("T3.setWorld($world)")
    }
    fun setRoom(j: JSONObject) = call("T3.setRoom($j)")
    fun roomFailed(id: String) = call("T3.roomFailed(${q(id)})")
    fun setAway(isAway: Boolean) = call("T3.setAway($isAway)")
    fun setOrbit(orbit: Boolean) = call("T3.setOrbit($orbit)")
    fun setListening(on: Boolean) = call("T3.setListening($on)")
    fun setMood(m: String?, h: Int, isAsleep: Boolean) = call("T3.setMood(${q(m)}, $h, $isAsleep)")
    fun wave() = call("T3.wave()")
    fun setLife(emoteName: String?, light: Double?, event: String?) =
        call("T3.setLife(${q(emoteName)}, ${light ?: "null"}, ${q(event)})")
    fun showInside(want: Boolean) = call("T3.showInside($want)")
    fun setPlace(loc: String, prev: String?, lastTurn: Double, act: String?, roomVersion: String?) =
        call("T3.setPlace(${q(loc)}, ${q(prev)}, $lastTurn, ${q(act)}, ${q(roomVersion)})")

    /** A picture of the colony as it looks right now. */
    fun snapshot(done: (Bitmap?) -> Unit) {
        if (!ready) { done(null); return }
        evaluateJavascript("T3.snapshot(2)") { result ->
            val url = try { JSONObject("{\"u\":$result}").optString("u") } catch (e: Exception) { "" }
            val b64 = url.substringAfter("base64,", "")
            done(if (b64.isEmpty()) null else try {
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            } catch (e: Exception) { null })
        }
    }

    /** Drags turn the camera instead of scrolling the page. */
    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) parent?.requestDisallowInterceptTouchEvent(true)
        return super.onTouchEvent(event)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val w = MeasureSpec.getSize(widthMeasureSpec)
        setMeasuredDimension(w, w * 4 / 5)
    }

    companion object {
        const val HOST = "colony.hubconnect.invalid"
    }
}
