import Foundation
import Metal

/**
 * Sea drawn by the GPU in the widget itself, as Android's SeaGl draws it:
 * the web card's own shader, turned into Metal by
 * scripts/widgets/real-sky-shaders.mjs (SeaShaderSource), so the widget
 * shows the card's sky at full resolution rather than the CPU painter's.
 *
 * Compiled from source the first time a process draws (about half a second;
 * the build machines then need no Metal toolchain), and kept. Both passes are
 * drawn once, the fades settled and the water still, as on Android.
 *
 * Nil wherever Metal cannot be had or draws nothing - SeaPainter then paints
 * the sky on the CPU, as before.
 */
enum SeaMetal {

    /** The atmosphere is drawn at this share of the picture's pixels, as on the card. */
    static let skyScale: Float = 0.5

    private struct Kit {
        let device: MTLDevice
        let queue: MTLCommandQueue
        let pipeline: MTLComputePipelineState
        let blank: MTLTexture
    }

    private static let lock = NSLock()
    private static var kit: Kit?
    private static var failed = false

    /** How long the last compile and the last frame took, in ms, for the logs. */
    private(set) static var lastCompileMs: Double = 0
    private(set) static var lastDrawMs: Double = 0

    private static func ready() -> Kit? {
        if let kit { return kit }
        if failed { return nil }
        let started = Date()
        guard let device = MTLCreateSystemDefaultDevice(),
              let queue = device.makeCommandQueue() else {
            failed = true
            return nil
        }
        do {
            let library = try device.makeLibrary(source: SeaShaderSource.metal, options: nil)
            guard let function = library.makeFunction(name: "seaPass") else {
                failed = true
                return nil
            }
            let pipeline = try device.makeComputePipelineState(function: function)
            let blankDescriptor = MTLTextureDescriptor.texture2DDescriptor(
                pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false
            )
            blankDescriptor.usage = [.shaderRead]
            guard let blank = device.makeTexture(descriptor: blankDescriptor) else {
                failed = true
                return nil
            }
            var zero: [UInt8] = [0, 0, 0, 0]
            blank.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: &zero, bytesPerRow: 4)
            let made = Kit(device: device, queue: queue, pipeline: pipeline, blank: blank)
            kit = made
            lastCompileMs = Date().timeIntervalSince(started) * 1000
            return made
        } catch {
            NSLog("PrayerWidget: Sea shader does not compile: \(error)")
            failed = true
            return nil
        }
    }

    /**
     * The picture, `width` x `height`, as RGBA rows from the top, opaque;
     * `uniforms` by the shader's own names. Nil where it cannot be drawn.
     */
    static func draw(width: Int, height: Int, uniforms: [String: [Float]]) -> [UInt8]? {
        lock.lock()
        defer { lock.unlock() }
        guard width > 0, height > 0, let kit = ready() else { return nil }
        let started = Date()

        var buffer = [Float](repeating: 0, count: SeaShaderSource.floats)
        for (name, values) in uniforms {
            guard let slot = SeaShaderSource.uniforms[name] else { continue }
            for i in 0..<min(slot.count, values.count) { buffer[slot.offset + i] = values[i] }
        }
        func set(_ name: String, _ value: Float) {
            if let slot = SeaShaderSource.uniforms[name] { buffer[slot.offset] = value }
        }
        set("uRes", Float(width))
        if let slot = SeaShaderSource.uniforms["uRes"] { buffer[slot.offset + 1] = Float(height) }
        set("uSkyScale", skyScale)

        let skyW = max(1, Int((Float(width) * skyScale).rounded()))
        let skyH = max(1, Int((Float(height) * skyScale).rounded()))
        let skyDescriptor = MTLTextureDescriptor.texture2DDescriptor(
            pixelFormat: .rgba8Unorm, width: skyW, height: skyH, mipmapped: false
        )
        skyDescriptor.usage = [.shaderRead, .shaderWrite]
        skyDescriptor.storageMode = .private
        let outDescriptor = MTLTextureDescriptor.texture2DDescriptor(
            pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: false
        )
        outDescriptor.usage = [.shaderWrite]
        outDescriptor.storageMode = .shared
        guard let sky = kit.device.makeTexture(descriptor: skyDescriptor),
              let out = kit.device.makeTexture(descriptor: outDescriptor),
              let commands = kit.queue.makeCommandBuffer() else { return nil }

        func pass(_ index: Float, into target: MTLTexture, reading: MTLTexture) -> Bool {
            set("uPass", index)
            guard let encoder = commands.makeComputeCommandEncoder() else { return false }
            encoder.setComputePipelineState(kit.pipeline)
            encoder.setTexture(target, index: 0)
            encoder.setTexture(reading, index: 1)
            encoder.setTexture(kit.blank, index: 2)
            encoder.setBytes(buffer, length: buffer.count * MemoryLayout<Float>.size, index: 0)
            let w = kit.pipeline.threadExecutionWidth
            let h = max(1, kit.pipeline.maxTotalThreadsPerThreadgroup / w)
            let group = MTLSize(width: w, height: h, depth: 1)
            let groups = MTLSize(
                width: (target.width + w - 1) / w,
                height: (target.height + h - 1) / h,
                depth: 1
            )
            encoder.dispatchThreadgroups(groups, threadsPerThreadgroup: group)
            encoder.endEncoding()
            return true
        }
        // Pass 0, the atmosphere, never reads the texture it draws into.
        guard pass(0, into: sky, reading: kit.blank), pass(1, into: out, reading: sky) else { return nil }
        commands.commit()
        commands.waitUntilCompleted()
        if let error = commands.error {
            NSLog("PrayerWidget: Sea frame failed: \(error)")
            return nil
        }

        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        pixels.withUnsafeMutableBytes { raw in
            out.getBytes(
                raw.baseAddress!, bytesPerRow: width * 4,
                from: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0
            )
        }
        // A GPU that quietly draws nothing leaves a flat frame: paint it instead.
        var seen = Set<UInt32>()
        var i = 0
        while i < pixels.count && seen.count < 8 {
            seen.insert(UInt32(pixels[i]) << 16 | UInt32(pixels[i + 1]) << 8 | UInt32(pixels[i + 2]))
            i += 28
        }
        if seen.count < 8 { return nil }
        lastDrawMs = Date().timeIntervalSince(started) * 1000
        return pixels
    }
}
