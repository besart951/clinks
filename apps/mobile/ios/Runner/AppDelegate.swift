import CoreLocation
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private let locationHelper = OneShotLocationHelper()

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    if let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "ClinksLocation") {
      let channel = FlutterMethodChannel(
        name: "ch.clinks.clinks_mobile/location",
        binaryMessenger: registrar.messenger()
      )
      channel.setMethodCallHandler { [weak self] call, result in
        guard call.method == "getCurrentPosition" else {
          result(FlutterMethodNotImplemented)
          return
        }
        guard let self = self else {
          result(nil)
          return
        }
        self.locationHelper.request(completion: result)
      }
    }
  }
}

private final class OneShotLocationHelper: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private var completion: FlutterResult?
  private var timeoutWork: DispatchWorkItem?

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
  }

  func request(completion: @escaping FlutterResult) {
    if self.completion != nil {
      completion(nil)
      return
    }
    self.completion = completion
    let work = DispatchWorkItem { [weak self] in
      self?.finish(location: nil)
    }
    timeoutWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 6.0, execute: work)

    let status: CLAuthorizationStatus
    if #available(iOS 14.0, *) {
      status = manager.authorizationStatus
    } else {
      status = CLLocationManager.authorizationStatus()
    }
    switch status {
    case .notDetermined:
      manager.requestWhenInUseAuthorization()
    case .authorizedWhenInUse, .authorizedAlways:
      manager.requestLocation()
    default:
      finish(location: nil)
    }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard completion != nil else { return }
    if #available(iOS 14.0, *) {
      switch manager.authorizationStatus {
      case .authorizedWhenInUse, .authorizedAlways:
        manager.requestLocation()
      case .notDetermined:
        break
      default:
        finish(location: nil)
      }
    }
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    finish(location: locations.last)
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    finish(location: nil)
  }

  private func finish(location: CLLocation?) {
    timeoutWork?.cancel()
    timeoutWork = nil
    guard let done = completion else { return }
    completion = nil
    guard let location = location else {
      done(nil)
      return
    }
    let accuracy: Any = location.horizontalAccuracy >= 0
      ? min(100_000, max(0, Int(location.horizontalAccuracy.rounded())))
      : NSNull()
    done([
      "lat": location.coordinate.latitude,
      "lng": location.coordinate.longitude,
      "accuracyM": accuracy,
    ])
  }
}
