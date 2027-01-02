import 'dart:async';

import 'package:flutter/services.dart';

import '../data/time/location_capture.dart';
import '../domain/time/work_time.dart';

/// Zero-dependency native one-shot GPS capture via Android LocationManager / iOS CoreLocation.
class NativeLocationCapture implements LocationCapture {
  static const _channel = MethodChannel('ch.clinks.clinks_mobile/location');
  const NativeLocationCapture();

  @override
  Future<StampLocation?> current() async {
    try {
      final raw = await _channel
          .invokeMethod<Map<Object?, Object?>>('getCurrentPosition')
          .timeout(const Duration(seconds: 7), onTimeout: () => null);
      if (raw == null) return null;
      final lat = (raw['lat'] as num?)?.toDouble();
      final lng = (raw['lng'] as num?)?.toDouble();
      if (lat == null ||
          lng == null ||
          !lat.isFinite ||
          !lng.isFinite ||
          lat < -90 ||
          lat > 90 ||
          lng < -180 ||
          lng > 180) {
        return null;
      }
      final accuracyRaw = (raw['accuracyM'] as num?)?.toInt();
      final accuracyM = accuracyRaw?.clamp(0, 100000);
      return (
        lat: double.parse(lat.toStringAsFixed(6)),
        lng: double.parse(lng.toStringAsFixed(6)),
        accuracyM: accuracyM,
      );
    } on PlatformException {
      return null;
    } on MissingPluginException {
      return null;
    }
  }
}
