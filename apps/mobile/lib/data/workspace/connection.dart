import '../../domain/session/tenant.g.dart';
import '../../domain/session/workspace_access.dart';
import '../../domain/sync/pending_changes.dart';
import '../local/encrypted_database.dart';
import '../local/workspace_writes.dart';
import '../rows.dart';
import '../session/workspace_identity.dart';
import '../transport.dart';
import 'active.dart';
import 'cache_key.dart';
import 'lease.dart';
import 'ports.dart';
import 'replica.dart';

/// Only the currently selected tenant can publish a database or renew a lease.
/// Credentials and permission scope are checked again on every reconnection.
final class WorkspaceConnection {
  final String api, syncEndpoint;
  final WorkspaceLease lease;
  final WorkspaceIdentity identity;
  final DatabaseFactory openDatabase;
  final WorkspaceServices Function(ActiveWorkspace) bind;
  WorkspaceServices? _services;

  /// A workspace becomes available only after the connection and lease are ready.
  WorkspaceServices? get services =>
      _replica?.current == true ? _services : null;
  Future<bool> hasPending() => pendingChanges(_replica?.database);

  final DateTime Function() now;
  final void Function() expire;

  final String accessMessage;

  WorkspaceConnection({
    required this.accessMessage,
    required this.api,
    required this.syncEndpoint,
    required this.lease,
    required this.identity,
    required this.openDatabase,
    required this.bind,
    required this.now,
    required this.expire,
  });

  final _writes = WorkspaceWrites();
  WorkspaceReplica? _replica;
  int _generation = 0;
  Future<void>? _checking;
  WorkspaceAccess? get access =>
      _replica?.current == true ? _replica?.access : null;
  bool get accessValid => _replica?.accessValid ?? false;
  bool get offline => _replica?.offline ?? !identity.signedIn;

  Future<Object?> authorized(
    String path, {
    RowData? body,
    bool delete = false,
  }) async {
    final expected = _generation;
    return identity.authorized(
      path,
      body: body,
      delete: delete,
      guard: () => _requireOnline(expected),
    );
  }

  void _requireOnline(int expected) {
    _check(expected);
    if (offline || (_replica != null && !accessValid)) {
      throw StateError('Workspace not verified');
    }
  }

  void _check(int expected) {
    if (_generation != expected) throw StateError('Workspace changed');
  }

  /// Only voluntary exits wait. Revocation and app shutdown always detach.
  Future<void> whenSynced(Future<void> Function() leave) {
    final db = _replica?.database;
    final expected = _generation;
    return _writes.whenIdle(() async {
      if (db != null && await pendingChanges(db)) throw const PendingChanges();
      _check(expected);
      await leave();
    });
  }

  Future<void> open(TenantSummary tenant, {String? databasePath}) =>
      whenSynced(() => _open(tenant, databasePath));

  Future<void> _open(TenantSummary tenant, String? databasePath) async {
    final expected = ++_generation;
    final grant = await identity.select(
      tenant.id,
      guard: () => _requireOnline(expected),
      detach: () => _detach(clearLease: true),
    );
    _check(expected);
    if (grant == null || grant.tenant.id != tenant.id) {
      throw ApiFailure(accessMessage, 403);
    }
    await _attach(grant, databasePath, expected, verified: true);
  }

  Future<bool> restoreOffline() => _writes.whenIdle(_restoreOffline);

  Future<bool> _restoreOffline() async {
    if (_replica != null) return false;
    final expected = ++_generation;
    final scope = identity.scope;
    final grant = await lease.read(scopeKey: identity.scopeKey);
    if (grant == null || !await identity.hasRefresh) {
      return false;
    }
    _check(expected);
    if (!grant.valid(now()) || scope != identity.scope) return false;
    identity.useOfflineLease();
    await _attach(grant, null, expected, verified: false);
    return true;
  }

  Future<void> validateAccess() {
    final replica = _replica;
    if (replica == null || !replica.current) return Future.value();
    if (_checking case final pending?) return pending;
    final check = _validate(replica, _generation);
    _checking = check;
    return check.whenComplete(() {
      if (identical(check, _checking)) _checking = null;
    });
  }

  Future<void> _validate(WorkspaceReplica replica, int expected) async {
    bool active() => expected == _generation && replica.current;
    try {
      final grant = await identity.verify(() => _check(expected));
      if (!active() || !identity.signedIn) return;
      if (grant == null ||
          grant.scope(api) != replica.access.scope(api) ||
          !grant.valid(now())) {
        expire();
        return;
      }
      await lease.renew(grant, scopeKey: identity.scopeKey);
      if (active()) await replica.renew(grant);
    } on ApiFailure catch (error) {
      if (error.status != 401 && error.status != 403) rethrow;
      if (active()) expire();
    }
  }

  Future<void> _attach(
    WorkspaceAccess grant,
    String? path,
    int expected, {
    required bool verified,
  }) async {
    final scope = identity.scope;
    final db = await openDatabase(grant.scope(api), path);
    final replica = WorkspaceReplica(
      database: db,
      access: grant,
      identity: identity,
      scope: scope,
      now: now,
      writes: _writes,
      endpoint: syncEndpoint,
      verified: verified,
    );
    if (expected != _generation || !replica.accessValid) {
      await replica.close(clearData: false);
      throw StateError('Workspace expired');
    }
    _replica = replica;
    try {
      if (verified) {
        await replica.connect();
        _check(expected);
        await lease.renew(grant, scopeKey: identity.scopeKey);
        _check(expected);
      }
      replica.requireAccess();
      _services = bind(replica);
    } catch (_) {
      if (identical(replica, _replica)) await close(clearLease: true);
      rethrow;
    }
  }

  Future<void> close({bool clearLease = false, bool clearData = false}) {
    _generation++;
    return _detach(clearLease: clearLease, clearData: clearData);
  }

  Future<void> _detach({
    required bool clearLease,
    bool clearData = false,
  }) async {
    final replica = _replica;
    replica?.detach();
    _services = null;
    _checking = null;
    _replica = null;
    try {
      if (clearLease) await lease.clear();
    } finally {
      await replica?.close(clearData: clearData);
    }
  }
}
