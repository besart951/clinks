import '../../domain/time/work_time.dart';

/// One-shot device location lookup for clock-in and clock-out; never tracks continuously.
abstract interface class LocationCapture {
  Future<StampLocation?> current();
}
