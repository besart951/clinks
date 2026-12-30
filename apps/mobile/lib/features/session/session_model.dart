import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../data/api_failure.dart';
import '../../data/session/sign_in.dart';
import '../../domain/session/tenant.g.dart';
import '../../domain/sync/pending_changes.dart';
import '../shared/workspace_exit.dart';
import 'session_recovery.dart';

/// Coordinates sign-in, device verification and tenant selection. Credentials
/// stay in the form, persistence and token rotation stay in the session.
class SessionModel extends ChangeNotifier {
  final SignIn _session;
  final String Function(String) t;
  final bool configured;
  final SessionRecovery _recovery;
  SessionModel(
    this._session,
    this.t, {
    required this._recovery,
    required this.configured,
  });

  bool _busy = false, _disposed = false;
  bool get busy => _busy;
  String? _error;
  String? get error => _error;
  bool get needsCode => _session.needsCode;
  bool get signedIn => _session.signedIn;
  bool get directoryReady => signedIn && _session.directoryReady;
  List<TenantSummary> get tenants =>
      directoryReady ? _session.tenants : const [];

  Future<void> start() => _run(() async {
    if (!configured) {
      _error = t('ui.ws.mobile.config');
      return;
    }
    final notice = await _recovery.reopen(
      t('ui.mobile.unlock'),
      () => !_disposed,
    );
    if (notice != null) _error = t(notice);
  });

  Future<void> login(String email, String password) =>
      _run(() => _session.login(email, password));
  Future<void> confirm(String code) => _run(() => _session.confirm(code));
  Future<void> reloadDirectory() => _run(() async {
    if (signedIn && !directoryReady) await _session.loadTenants();
  });

  Future<void> select(TenantSummary tenant) => _run(() async {
    final current = tenants.where((entry) => entry.id == tenant.id).firstOrNull;
    if (current != null) await _session.open(current);
  });
  Future<WorkspaceExit> exit(bool logout) async {
    var result = WorkspaceExit.failed;
    await _run(() async {
      try {
        if (logout) {
          await _session.logout();
        } else {
          await _session.loadTenants();
          await _session.leave();
        }
        result = WorkspaceExit.completed;
      } on PendingChanges {
        result = WorkspaceExit.pending;
        _error = t('ui.mobile.signout_pending');
      }
    });
    return result;
  }

  void cancelChallenge() {
    if (_busy || _disposed) return;
    _session.cancelChallenge();
    _error = null;
    notifyListeners();
  }

  void expired() {
    if (!_disposed) notifyListeners();
  }

  Future<void> _run(Future<void> Function() work) async {
    if (_busy || _disposed) return;
    _busy = true;
    _error = null;
    notifyListeners();
    try {
      await work();
    } on ApiFailure catch (e) {
      _error = e.message;
    } on NetworkUnavailable {
      _error = t('error.ws.offline');
    } catch (_) {
      _error = t('error.internal');
    } finally {
      _busy = false;
      if (_disposed) {
        await _session.close();
      } else {
        notifyListeners();
      }
    }
  }

  @override
  void dispose() {
    _disposed = true;
    if (!_busy) unawaited(_session.close());
    super.dispose();
  }
}
