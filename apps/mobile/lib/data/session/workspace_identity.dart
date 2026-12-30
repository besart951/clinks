import '../../domain/session/workspace_access.dart';
import '../rows.dart';
import 'account_snapshot.dart';
import 'session_client.dart';

/// An attached database can request credentials but cannot switch accounts.
abstract interface class ReplicaSession {
  int get scope;
  bool get signedIn;
  Future<String?> syncToken();

  Future<Object?> authorized(
    String path, {
    RowData? body,
    bool delete = false,
    required void Function() guard,
  });
}

/// A connection never handles refresh tokens or parses an account response.
abstract interface class WorkspaceIdentity implements ReplicaSession {
  String? get scopeKey;
  Future<bool> get hasRefresh;
  void useOfflineLease();

  Future<WorkspaceAccess?> select(
    String tenant, {
    required void Function() guard,
    required Future<void> Function() detach,
  });

  Future<WorkspaceAccess?> verify(void Function() guard);
}

final class RemoteWorkspaceIdentity implements WorkspaceIdentity {
  final WorkspaceSession _tokens;
  final Future<AccountSnapshot> Function({void Function()? guard}) _load;
  final DateTime Function() _now;

  RemoteWorkspaceIdentity(this._tokens, this._load, this._now);

  @override
  int get scope => _tokens.scope;
  @override
  String? get scopeKey => _tokens.scopeKey;
  @override
  bool get signedIn => _tokens.signedIn;
  @override
  Future<bool> get hasRefresh => _tokens.hasRefresh;
  @override
  void useOfflineLease() => _tokens.invalidate();
  @override
  Future<String?> syncToken() => _tokens.validToken(_now());

  @override
  Future<Object?> authorized(
    String path, {
    RowData? body,
    bool delete = false,
    required void Function() guard,
  }) => _tokens.authorized(path, body: body, delete: delete, guard: guard);

  @override
  Future<WorkspaceAccess?> select(
    String tenant, {
    required void Function() guard,
    required Future<void> Function() detach,
  }) async {
    final next = await authorized(
      '/me/tenant',
      body: {'tenantId': tenant},
      guard: guard,
    );
    guard();
    // Keep the current connection until the server accepts the switch, then
    // disconnect it before replacing the credentials used by PowerSync.
    await detach();
    guard();
    await _tokens.adopt(next as RowData);
    guard();
    return (await _load(guard: guard)).active;
  }

  @override
  Future<WorkspaceAccess?> verify(void Function() guard) async {
    if (!signedIn) await _tokens.refresh();
    guard();
    if (!signedIn) return null;
    return (await _load(guard: guard)).active;
  }
}
