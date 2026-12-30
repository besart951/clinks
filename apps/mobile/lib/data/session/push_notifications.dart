import 'dart:async';

import '../serial_queue.dart';
import '../transport.dart';
import 'push.dart';
import 'push_renewals.dart';

/// The native token belongs to the device. The right to change preferences
/// ends when the login changes, even for a page that is still being closed.
final class DevicePush {
  final Request _send;
  final PushProvider _provider;
  final _queue = SerialQueue();
  PushNotifications? _current;

  DevicePush(this._send, this._provider);

  PushNotifications get current =>
      _current ??= PushNotifications(_send, _provider, queue: _queue);

  void detach() {
    _current?.close();
    _current = null;
  }
}

/// Preferences live for one login. The underlying device and its queue can
/// outlive that login, e.g. while Firebase finishes deleting an old token.
final class PushNotifications implements PushPreferences {
  final Request _send;
  final PushProvider _provider;
  final SerialQueue _queue;
  final _renewals = PushRenewals();
  bool _closed = false;
  bool _loaded = false;
  String? _registered;

  PushNotifications(this._send, this._provider, {SerialQueue? queue})
    : _queue = queue ?? SerialQueue();

  @override
  bool available = false, login = false, activity = false;

  Future<void> _run(Future<void> Function() action) {
    if (_closed) return Future.value();
    return _queue.run(() async {
      if (!_closed) await action();
    });
  }

  /// Explicitly opening the device settings always requests fresh preferences.
  @override
  Future<void> load() => _run(_load);

  /// After an offline start or a subscription failure, use the next verified
  /// connection. Healthy registrations and saved opt-outs need no network call.
  Future<void> resume() => _run(() async {
    if (!_loaded || ((login || activity) && !_renewals.active)) await _load();
  });

  Future<void> _load() async {
    try {
      await _readPreferences();
    } catch (_) {
      // Foreground polling remains usable without permission or a push service.
    }
  }

  Future<void> _readPreferences() async {
    final data = await _send('/me/push');
    if (_closed) return;
    if (data is! Map) throw const FormatException();
    _loaded = true;
    available = data['available'] == true;
    login = available && data['login'] == true;
    activity = available && data['activity'] == true;
    if (!login && !activity) {
      _registered = null;
      await _renewals.stop();
    } else if (!_renewals.active) {
      await _register(login, activity, ask: false);
    }
  }

  @override
  Future<void> change(bool login, bool activity) => _run(() async {
    if (login || activity) return _register(login, activity, ask: true);
    await _publish(false, false, null);
    await _renewals.stop();
    if (!_closed) await _provider.disable();
  });

  Future<void> _register(bool login, bool activity, {required bool ask}) async {
    await _provider.connect(ask);
    if (_closed) return;
    final listening = _renewals.active;
    // Subscribe before reading the token so that a rotation during that read
    // or the HTTP request is queued immediately behind this operation.
    if (!listening) _renewals.start(_provider.renewals, _renew);
    try {
      final token = await _provider.token();
      if (token == null) throw StateError('token');
      if (!_closed) await _publish(login, activity, token);
    } catch (_) {
      if (!listening) await _renewals.stop();
      rethrow;
    }
  }

  Future<void> _renew(String token, bool Function() current) => _run(() async {
    if (current() && (login || activity) && token != _registered) {
      await _publish(login, activity, token);
    }
  });

  Future<void> _publish(
    bool nextLogin,
    bool nextActivity,
    String? token,
  ) async {
    await _send(
      '/me/push',
      body: {'token': token, 'login': nextLogin, 'activity': nextActivity},
    );
    if (_closed) return;
    login = nextLogin;
    activity = nextActivity;
    _registered = token;
  }

  void close() {
    _closed = true;
    unawaited(_renewals.stop());
    _registered = null;
    login = activity = available = false;
  }
}
