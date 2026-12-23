import Capacitor
import UIKit

/**
 * Turns the screen to landscape from a button, and gives it back (MEL-444),
 * for the full screen today card: src/lib/screenRotation.ts. Registered by
 * MainViewController, like the other plugins that live in the app.
 *
 * iOS turns an app to match what its view controller supports, rotation lock
 * or not. So Capacitor's list of orientations is narrowed to landscape, and
 * put back afterwards.
 */
@objc(ScreenRotationPlugin)
public class ScreenRotationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ScreenRotationPlugin"
    public let jsName = "ScreenRotation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "canRotate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "landscape", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "release", returnType: CAPPluginReturnPromise),
    ]

    /// Capacitor's own list, while it is narrowed.
    private var usual: [Int]?

    /// Not on an iPad: an app that can share the screen may not turn it.
    @objc func canRotate(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["value": UIDevice.current.userInterfaceIdiom == .phone])
        }
    }

    @objc func landscape(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController as? CAPBridgeViewController else {
                call.reject("No view controller")
                return
            }
            if self.usual == nil {
                self.usual = controller.supportedOrientations
            }
            controller.supportedOrientations = [
                UIInterfaceOrientation.landscapeLeft.rawValue,
                UIInterfaceOrientation.landscapeRight.rawValue,
            ]
            // Held on its side with the lock on, the phone keeps that side up.
            let mask: UIInterfaceOrientationMask =
                UIDevice.current.orientation == .landscapeRight ? .landscapeLeft : .landscapeRight
            self.turn(controller, to: mask)
            call.resolve()
        }
    }

    @objc func release(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let controller = self.bridge?.viewController as? CAPBridgeViewController,
               let usual = self.usual {
                controller.supportedOrientations = usual
                self.usual = nil
                // Back to upright, unless the phone itself is on its side.
                // Before iOS 16 the device's orientation says only what
                // `turn` set it to, so there it is always back to upright.
                var onItsSide = false
                if #available(iOS 16.0, *) {
                    onItsSide = UIDevice.current.orientation.isLandscape
                }
                self.turn(controller, to: onItsSide ? .all : .portrait)
            }
            call.resolve()
        }
    }

    private func turn(_ controller: UIViewController, to mask: UIInterfaceOrientationMask) {
        if #available(iOS 16.0, *) {
            controller.setNeedsUpdateOfSupportedInterfaceOrientations()
            guard mask != .all else { return }
            controller.view.window?.windowScene?.requestGeometryUpdate(
                .iOS(interfaceOrientations: mask)
            ) { error in
                NSLog("ScreenRotation: \(error.localizedDescription)")
            }
        } else {
            if mask != .all {
                let to: UIInterfaceOrientation =
                    mask == .portrait ? .portrait : mask == .landscapeLeft ? .landscapeLeft : .landscapeRight
                UIDevice.current.setValue(to.rawValue, forKey: "orientation")
            }
            UIViewController.attemptRotationToDeviceOrientation()
        }
    }
}
