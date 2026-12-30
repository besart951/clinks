import 'dart:async';

/// A token can rotate while the previous registration is waiting on the
/// server. A queued event belongs only to the subscription that received it.
final class PushRenewals {
  StreamSubscription<String>? _subscription;
  bool get active => _subscription != null;

  void start(
    Stream<String> tokens,
    Future<void> Function(String token, bool Function() current) submit,
  ) {
    if (active) return;
    late final StreamSubscription<String> subscription;
    bool current() => identical(_subscription, subscription);
    void disconnected() {
      if (current()) unawaited(stop());
    }

    subscription = tokens.listen(
      (token) async {
        try {
          await submit(token, current);
        } catch (_) {
          // Retry using the latest platform token on the next preferences read.
          disconnected();
        }
      },
      onError: (Object _) => disconnected(),
      onDone: disconnected,
    );
    _subscription = subscription;
  }

  Future<void> stop() async {
    final subscription = _subscription;
    _subscription = null;
    await subscription?.cancel();
  }
}
