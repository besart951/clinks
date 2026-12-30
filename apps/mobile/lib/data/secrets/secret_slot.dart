import '../serial_queue.dart';

typedef SecretProvider = SecretSlot Function(String key);

/// Serialize access to a single secure-storage entry. One failed write must
/// neither hide the error from its caller nor block later work.
final class SecretSlot {
  final Future<String?> Function() _read;
  final Future<void> Function(String?) _write;
  final _queue = SerialQueue();

  SecretSlot(this._read, this._write);

  Future<String?> read() => _queue.run(_read);
  Future<void> write(String? value) => _queue.run(() => _write(value));

  Future<String> readOrCreate(String Function() create) => _queue.run(() async {
    final saved = await _read();
    if (saved != null) return saved;
    final value = create();
    await _write(value);
    return value;
  });

  Future<bool> replaceIf(bool Function(String?) matches, String? next) =>
      _queue.run(() async {
        final current = await _read();
        if (!matches(current)) return false;
        if (current != next) await _write(next);
        return true;
      });
}
