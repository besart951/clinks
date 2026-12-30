import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../data/workspace/session.dart';
import '../../domain/session/device_unlock.dart';
import '../../domain/session/workspace_lock.dart';
import '../shared/workspace_exit.dart';

/// Security and background work are scoped to one mounted tenant.
class WorkspaceMonitor extends ChangeNotifier {
  final WorkspaceSession _session;
  final Future<void> Function() _flush;
  final DateTime Function() now;
  final WorkspaceLock _lock;
  Timer? _timer;
  Future<void>? _validating;
  bool _disposed = false, _polling = false, _unlocking = false;
  bool _pendingLogin = false, _exiting = false;
  String? _unlockHint;

  WorkspaceMonitor(
    this._session,
    this._flush, {
    required bool authenticated,
    this.now = DateTime.now,
  }) : _lock = WorkspaceLock(
         now(),
         locked: _session.offline && !authenticated || !_session.accessValid,
       );

  bool get expired => !_session.accessValid;
  bool get restricted => _lock.locked || expired;
  String? get unlockHint => _unlockHint;
  bool get pendingLogin => _pendingLogin;

  void start() {
    if (_disposed || _timer != null) return;
    unawaited(checkLogin());
    unawaited(_flush());
    _timer = Timer.periodic(
      const Duration(seconds: 1),
      (timer) => tick(timer.tick),
    );
  }

  @visibleForTesting
  void tick(int count) {
    if (_disposed) return;
    _observe(_lock.checkInactivity);
    if (!restricted && count % 12 == 0) unawaited(checkLogin());
    if (count % 60 == 0) unawaited(check());
    if (count % 15 == 0) unawaited(_flush());
    if (count % 30 == 0) notifyListeners();
  }

  void _observe(void Function(DateTime) update) {
    if (_disposed) return;
    final before = _lock.revision;
    update(now());
    if (expired && !_lock.locked) _lock.lock();
    if (before != _lock.revision) {
      _unlockHint = null;
      notifyListeners();
    }
  }

  void activity() => _observe(_lock.activity);

  void pause() => _lock.pause(now());

  void resume() {
    _observe(_lock.resume);
    unawaited(check());
  }

  Future<void> checkLogin() async {
    if (_session.offline || _polling || _disposed) return;
    _polling = true;
    try {
      final next = await _session.pendingLogins();
      if (!_disposed && next != _pendingLogin) {
        _pendingLogin = next;
        notifyListeners();
      }
    } catch (_) {
      // Requests can still be opened manually.
    } finally {
      _polling = false;
    }
  }

  Future<void> check() =>
      _validating ??= _validate().whenComplete(() => _validating = null);

  Future<void> _validate() async {
    if (_disposed) return;
    if (expired && !_lock.locked) lock();
    try {
      await _session.validateAccess();
    } catch (_) {
      // A failed check never extends the local lease.
    } finally {
      if (!_disposed) {
        if (expired && !_lock.locked) _lock.lock();
        notifyListeners();
      }
    }
  }

  /// A pending local edit must be explained even while the navigator is hidden.
  Future<String?> tryExit(Future<WorkspaceExit> Function() leave) async {
    if (_disposed || _exiting) return null;
    _exiting = true;
    WorkspaceExit result;
    try {
      final pending = await _session.hasPending();
      if (_disposed) return null;
      result = pending ? WorkspaceExit.pending : await leave();
    } catch (_) {
      result = WorkspaceExit.failed;
    } finally {
      _exiting = false;
    }
    final hint = result.messageKey;
    if (!_disposed && restricted && hint != null) {
      _unlockHint = hint;
      notifyListeners();
    }
    return hint;
  }

  void lock() {
    if (_disposed) return;
    _lock.lock();
    _unlockHint = null;
    notifyListeners();
  }

  Future<void> unlock(String prompt) async {
    if (_disposed || _unlocking || !restricted) return;
    _unlocking = true;
    try {
      if (!_lock.locked) lock();
      final revision = _lock.revision;
      if (expired) await check();
      if (_disposed || expired || revision != _lock.revision) return;
      DeviceUnlock result;
      try {
        result = await _session.unlock(prompt);
      } catch (_) {
        result = DeviceUnlock.unavailable;
      }
      if (_disposed || expired || revision != _lock.revision) return;
      _unlockHint = result.messageKey;
      if (result == DeviceUnlock.confirmed) _lock.confirm(revision, now());
      notifyListeners();
    } finally {
      _unlocking = false;
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    super.dispose();
  }
}
