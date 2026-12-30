/// A user-initiated workspace change cannot discard local work.
final class PendingChanges implements Exception {
  const PendingChanges();
}
