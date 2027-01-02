import '../../domain/time/work_time.dart';

abstract interface class TimeRepository {
  Future<void> clockChange(
    String? kind,
    DateTime now, {
    StampLocation? location,
  });
  Future<void> submit(String start);
}
