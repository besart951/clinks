abstract interface class TimeRepository {
  Future<void> clockChange(String? kind, DateTime now);
  Future<void> submit(String start);
}
