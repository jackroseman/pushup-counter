import ExpoModulesCore
import UIKit

/**
 Caps Dynamic Type at Large (`UIContentSizeCategory.large`) on every window and
 its root view. Smaller sizes still shrink because `minimumContentSizeCategory`
 is left unset.

 `maximumContentSizeCategory` is a `UIView` property (iOS 15+). The window and
 the root view controller's `view` are both `UIView`s; `UIViewController` itself
 does not have this property. Later windows (alerts, sheets, menus) are capped
 when they become visible.

 UIKit and SwiftUI controls in the window (tab bar, navigation titles, menus,
 alerts, sheets, date pickers, Expo UI hosts) inherit the cap. React Native
 `Text` is capped separately with `maxFontSizeMultiplier`.
 */
public class DynamicTypeCapAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() {
    NotificationCenter.default.addObserver(
      forName: UIWindow.didBecomeVisibleNotification,
      object: nil,
      queue: .main
    ) { notification in
      DynamicTypeCap.apply(to: notification.object as? UIView)
    }
    DynamicTypeCap.applyToAllWindows()
  }

  public func customizeRootView(_ rootView: UIView) {
    DynamicTypeCap.apply(to: rootView)
  }

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    DynamicTypeCap.applyToAllWindows()
    return false
  }
}

enum DynamicTypeCap {
  static func apply(to view: UIView?) {
    guard let view else { return }
    view.maximumContentSizeCategory = .large
    if let window = view as? UIWindow ?? view.window {
      window.maximumContentSizeCategory = .large
      window.rootViewController?.view.maximumContentSizeCategory = .large
    }
  }

  static func applyToAllWindows() {
    for scene in UIApplication.shared.connectedScenes {
      guard let windowScene = scene as? UIWindowScene else { continue }
      for window in windowScene.windows {
        apply(to: window)
      }
    }
  }
}
