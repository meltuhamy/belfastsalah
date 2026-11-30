package com.meltuhamy.londonsalah.widget

import android.graphics.Bitmap
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.GLES30
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.cos
import kotlin.math.sin

/**
 * Proof that the Sea shader runs natively: the two GLSL strings the web
 * renderer uses, compiled in an offscreen EGL context and read back as a PNG.
 * Nothing from three.js is involved - one triangle and a handful of uniforms.
 */
@RunWith(AndroidJUnit4::class)
class SeaGlesSpikeTest {

    private val width = 898
    private val height = 512

    @Test
    fun rendersTheSeaShaderOffscreen() {
        // The app's own assets, the ones SeaGl compiles: one copy of the
        // shader, generated from src/lib/realSkyShader.ts.
        val assets = InstrumentationRegistry.getInstrumentation().targetContext.assets
        val vertex = assets.open("real-sky/vertex.glsl").bufferedReader().readText()
        val fragment = assets.open("real-sky/fragment.glsl").bufferedReader().readText()

        val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        check(display != EGL14.EGL_NO_DISPLAY) { "no EGL display" }
        val version = IntArray(2)
        check(EGL14.eglInitialize(display, version, 0, version, 1)) { "eglInitialize failed" }

        val configAttribs = intArrayOf(
            EGL14.EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT,
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_NONE
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val count = IntArray(1)
        check(EGL14.eglChooseConfig(display, configAttribs, 0, configs, 0, 1, count, 0)) {
            "eglChooseConfig failed"
        }
        check(count[0] > 0) { "no EGL config" }
        val config = configs[0]!!

        val surface = EGL14.eglCreatePbufferSurface(
            display,
            config,
            intArrayOf(EGL14.EGL_WIDTH, width, EGL14.EGL_HEIGHT, height, EGL14.EGL_NONE),
            0
        )
        check(surface != EGL14.EGL_NO_SURFACE) { "no pbuffer" }

        val context = EGL14.eglCreateContext(
            display,
            config,
            EGL14.EGL_NO_CONTEXT,
            intArrayOf(EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE),
            0
        )
        check(context != EGL14.EGL_NO_CONTEXT) { "no EGL context" }
        check(EGL14.eglMakeCurrent(display, surface, surface, context)) { "eglMakeCurrent failed" }

        try {
            val program = link(vertex, fragment)
            GLES30.glUseProgram(program)

            val quad = ByteBuffer.allocateDirect(9 * 4)
                .order(ByteOrder.nativeOrder())
                .asFloatBuffer()
                .apply {
                    put(floatArrayOf(-1f, -1f, 0f, 3f, -1f, 0f, -1f, 3f, 0f))
                    position(0)
                }
            val buffer = IntArray(1)
            GLES30.glGenBuffers(1, buffer, 0)
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, buffer[0])
            GLES30.glBufferData(
                GLES30.GL_ARRAY_BUFFER, 9 * 4, quad, GLES30.GL_STATIC_DRAW
            )
            GLES30.glEnableVertexAttribArray(0)
            GLES30.glVertexAttribPointer(0, 3, GLES30.GL_FLOAT, false, 0, 0)

            val blank = texture(1, 1, ByteBuffer.allocateDirect(4), 0)
            val sky = texture(width, height, null, 0)
            val fbo = IntArray(1)
            GLES30.glGenFramebuffers(1, fbo, 0)
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, fbo[0])
            GLES30.glFramebufferTexture2D(
                GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0,
                GLES30.GL_TEXTURE_2D, sky, 0
            )
            check(
                GLES30.glCheckFramebufferStatus(GLES30.GL_FRAMEBUFFER) ==
                    GLES30.GL_FRAMEBUFFER_COMPLETE
            ) { "framebuffer incomplete" }

            fun uniform(name: String) = GLES30.glGetUniformLocation(program, name)
            fun f(name: String, value: Float) = GLES30.glUniform1f(uniform(name), value)
            fun v2(name: String, x: Float, y: Float) =
                GLES30.glUniform2f(uniform(name), x, y)
            fun v3(name: String, x: Float, y: Float, z: Float) =
                GLES30.glUniform3f(uniform(name), x, y, z)

            // Duhr, Istanbul, 27 November 2026: the real-sky fixture's own moment.
            val el = 28.252852
            val az = 179.557006
            val bearing = 189.942589
            fun direction(e: Double, a: Double): FloatArray {
                val er = Math.toRadians(e)
                val ar = Math.toRadians(a)
                return floatArrayOf(
                    (cos(er) * sin(ar)).toFloat(),
                    sin(er).toFloat(),
                    (-cos(er) * cos(ar)).toFloat()
                )
            }
            val sun = direction(el, az)
            val disc = direction(el, az)
            v2("uRes", width.toFloat(), height.toFloat())
            f("uSkyScale", 1f)
            v3("uSun", sun[0], sun[1], sun[2])
            v3("uDisc", disc[0], disc[1], disc[2])
            f("uAzC", bearing.toFloat())
            f("uDegPx", 130f / width)
            f("uHorizon", 0.55f * height)
            f("uExposure", 0.55f)
            f("uSunR", 1.6f)
            f("uHaze", 1.1f)
            f("uBloom", 0.35f)
            f("uGive", 0f)
            f("uWind", 2f)
            f("uTime", 6f)
            f("uFajrAge", 382f)
            f("uDusk", -3.47f)
            f("uMaskFade", 1f)
            f("uSkyFade", 1f)
            f("uAzSky", bearing.toFloat())
            f("uAzSkyPrev", bearing.toFloat())

            GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, sky)
            GLES30.glUniform1i(uniform("uSky"), 0)
            GLES30.glActiveTexture(GLES30.GL_TEXTURE1)
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, blank)
            GLES30.glUniform1i(uniform("uSkyPrev"), 1)
            GLES30.glActiveTexture(GLES30.GL_TEXTURE2)
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, blank)
            GLES30.glUniform1i(uniform("uMask"), 2)
            GLES30.glActiveTexture(GLES30.GL_TEXTURE3)
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, blank)
            GLES30.glUniform1i(uniform("uMaskPrev"), 3)

            GLES30.glViewport(0, 0, width, height)

            // Pass 0: the atmosphere, into the sky texture.
            f("uPass", 0f)
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, fbo[0])
            GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)

            // Pass 1: the sky, sun and sea, onto the pbuffer.
            f("uPass", 1f)
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
            GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, 3)

            val error = GLES30.glGetError()
            assertTrue("GL error $error", error == GLES30.GL_NO_ERROR)

            val pixels = ByteBuffer.allocateDirect(width * height * 4)
                .order(ByteOrder.nativeOrder())
            GLES30.glReadPixels(0, 0, width, height, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, pixels)

            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            val out = IntArray(width * height)
            pixels.position(0)
            for (y in 0 until height) {
                for (x in 0 until width) {
                    val r = pixels.get().toInt() and 0xff
                    val g = pixels.get().toInt() and 0xff
                    val b = pixels.get().toInt() and 0xff
                    pixels.get()
                    // GL rows run bottom-up; the image wants them top-down.
                    out[(height - 1 - y) * width + x] =
                        (0xff shl 24) or (r shl 16) or (g shl 8) or b
                }
            }
            bitmap.setPixels(out, 0, width, 0, 0, width, height)
            val file = File(
                InstrumentationRegistry.getInstrumentation().targetContext
                    .getExternalFilesDir(null),
                "sea-gles.png"
            )
            file.parentFile?.mkdirs()
            file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }

            val colours = out.toHashSet()
            assertTrue("the frame is blank", colours.size > 1000)
            println("SEA GLES: wrote ${file.absolutePath}, ${colours.size} colours")
        } finally {
            EGL14.eglMakeCurrent(
                display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT
            )
            EGL14.eglDestroyContext(display, context)
            EGL14.eglDestroySurface(display, surface)
            EGL14.eglTerminate(display)
        }
    }

    private fun texture(width: Int, height: Int, pixels: ByteBuffer?, unit: Int): Int {
        val ids = IntArray(1)
        GLES30.glGenTextures(1, ids, 0)
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + unit)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, ids[0])
        GLES30.glTexImage2D(
            GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RGBA, width, height, 0,
            GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, pixels
        )
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE)
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
        return ids[0]
    }

    private fun link(vertex: String, fragment: String): Int {
        val vs = shader(GLES30.GL_VERTEX_SHADER, vertex)
        val fs = shader(GLES30.GL_FRAGMENT_SHADER, fragment)
        val program = GLES30.glCreateProgram()
        GLES30.glAttachShader(program, vs)
        GLES30.glAttachShader(program, fs)
        GLES30.glBindAttribLocation(program, 0, "position")
        GLES30.glLinkProgram(program)
        val status = IntArray(1)
        GLES30.glGetProgramiv(program, GLES30.GL_LINK_STATUS, status, 0)
        check(status[0] == GLES30.GL_TRUE) {
            "link failed: ${GLES30.glGetProgramInfoLog(program)}"
        }
        return program
    }

    private fun shader(type: Int, source: String): Int {
        val id = GLES30.glCreateShader(type)
        GLES30.glShaderSource(id, source)
        GLES30.glCompileShader(id)
        val status = IntArray(1)
        GLES30.glGetShaderiv(id, GLES30.GL_COMPILE_STATUS, status, 0)
        check(status[0] == GLES30.GL_TRUE) {
            "compile failed: ${GLES30.glGetShaderInfoLog(id)}\n$source"
        }
        return id
    }

    private companion object {
        const val EGL_OPENGL_ES3_BIT = 0x40
        const val EGL_CONTEXT_CLIENT_VERSION = 0x3098
    }
}
