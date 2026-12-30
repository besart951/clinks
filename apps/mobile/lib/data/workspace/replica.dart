import 'package:powersync/powersync.dart';

import '../../domain/session/workspace_access.dart';
import '../local/workspace_writes.dart';
import '../rows.dart';
import '../session/workspace_identity.dart';
import '../sync/sync_connector.dart';
import 'active.dart';

/// One encrypted replica belongs to one login for its entire lifetime.
/// Renewing that login may extend access. Replacing it cannot revive old callbacks.
final class WorkspaceReplica implements ActiveWorkspace {
  @override
  final PowerSyncDatabase database;
  @override
  final WorkspaceWrites writes;
  final ReplicaSession _identity;
  final DateTime Function() _now;
  final String _endpoint;
  final int _scope;
  WorkspaceAccess _access;
  bool _verified;
  bool _detached = false;

  WorkspaceReplica({
    required this.database,
    required this.writes,
    required this._access,
    required this._identity,
    required this._scope,
    required this._now,
    required this._endpoint,
    required this._verified,
  });

  @override
  WorkspaceAccess get access => _access;

  bool get current => !_detached && _scope == _identity.scope;
  @override
  bool get accessValid => current && access.valid(_now());
  @override
  bool get offline => !current || !_verified || !_identity.signedIn;

  void requireAccess() {
    if (!accessValid) throw StateError('Workspace expired');
  }

  void _requireOnline() {
    requireAccess();
    if (offline) throw StateError('Workspace not verified');
  }

  @override
  Future<Object?> authorized(String path, {RowData? body}) =>
      _identity.authorized(path, body: body, guard: _requireOnline);

  Future<void> connect() async {
    _requireOnline();
    final status = database.currentStatus;
    if (status.connected || status.connecting) return;
    await database.connect(
      connector: WorkspaceConnector(
        writes: writes,
        endpoint: _endpoint,
        token: _identity.syncToken,
        send: authorized,
        valid: () => accessValid && !offline,
      ),
    );
    _requireOnline();
  }

  Future<void> renew(WorkspaceAccess renewed) {
    _access = renewed;
    _verified = true;
    return connect();
  }

  /// Invalidate repository calls immediately, before any asynchronous cleanup.
  void detach() => _detached = true;

  Future<void> close({required bool clearData}) async {
    detach();
    try {
      if (clearData) await database.disconnectAndClear();
    } finally {
      await database.close();
    }
  }
}
