import 'dart:async';

import 'package:uuid/uuid.dart';

import 'data/local/encrypted_database.dart';
import 'data/rows.dart';
import 'data/secrets/device_secrets.dart';
import 'data/secrets/secret_slot.dart';
import 'data/session/account_repository.dart';
import 'data/session/device_keys.dart';
import 'data/session/device_lock.dart';
import 'data/session/devices.dart';
import 'data/session/firebase_push.dart';
import 'data/session/push.dart';
import 'data/session/push_notifications.dart';
import 'data/session/remote_devices.dart';
import 'data/session/sign_in.dart';
import 'data/session/token_session.dart';
import 'data/session/workspace_identity.dart';
import 'data/transport.dart';
import 'data/workspace/connection.dart';
import 'data/workspace/lease.dart';
import 'data/workspace/ports.dart';
import 'data/workspace/repository.dart';
import 'data/workspace/session.dart';
import 'domain/session/phone_pairing.dart';
import 'domain/session/tenant.g.dart';
import 'domain/session/tokens.g.dart';

export 'data/transport.dart' show ApiFailure;

class MobileBackend implements HomeSession, SignIn, SessionStartup {
  static const api = String.fromEnvironment('CLINKS_API');
  static const syncEndpoint = String.fromEnvironment('CLINKS_SYNC');
  @override
  final String locale;
  final PushProvider pushProvider;
  late final _push = DevicePush(authorized, pushProvider);
  @override
  PushPreferences get push => _push.current;

  void _resumePush() {
    if (accessValid && !offline) unawaited(_push.current.resume());
  }

  final DeviceLock deviceLock;
  final SecretProvider _slot;
  final Transport transport;
  final DatabaseFactory? _openDatabase;
  final SigningKeys Function() makeKeys;
  final DateTime Function() now;
  WorkspaceServices? get workspace => _workspace.services;
  @override
  bool get accessValid => _workspace.accessValid;
  @override
  bool get signedIn => session != null;
  @override
  bool get directoryReady => _accounts.account != null;
  @override
  Future<DeviceUnlock> unlock(String reason) => deviceLock.unlock(reason);
  @override
  Future<bool> pendingLogins() async =>
      (await devices.phoneStatus()).requests.isNotEmpty;
  @override
  bool get offline => _workspace.offline;

  final void Function()? onSessionExpired;
  Future<void> _cleanup = Future.value();
  MobileBackend(
    this.locale, {
    required this._accessMessage,
    this.onSessionExpired,
    this.pushProvider = const FirebasePush(),
    this.now = DateTime.now,
    this.deviceLock = const DeviceLock(),
    SecretProvider? secrets,
    required this.transport,
    this._openDatabase,
    this.makeKeys = DeviceKeys.new,
  }) : _slot = secrets ?? DeviceSecrets().open;

  final String _accessMessage;
  late final tokens = TokenSession(
    accessMessage: _accessMessage,
    transport: transport,
    refreshToken: _slot('refresh'),
    savedScopeKey: _lease.savedScopeKey,
    onExpired: _expire,
  );
  late final _accounts = AccountRepository(tokens, now: now);
  late final _lease = StoredWorkspaceLease(_slot('workspace.v1.$api'));
  late final _workspace = WorkspaceConnection(
    accessMessage: _accessMessage,
    api: api,
    syncEndpoint: syncEndpoint,
    lease: _lease,
    identity: RemoteWorkspaceIdentity(tokens, _accounts.load, now),
    bind: WorkspaceRepository.new,
    openDatabase: _openDatabase ?? EncryptedDatabase(_slot).open,
    now: now,
    expire: _expire,
  );
  @override
  DeviceRepository get devices => RemoteDevices(
    send: authorized,
    delete: (path) => _workspace.authorized(path, delete: true),
    makeKeys: makeKeys,
    newAlias: () => const Uuid().v7(),
    session: _deviceSession,
    secrets: _slot,
  );
  DeviceSession _deviceSession() {
    final user = _workspace.access?.user ?? _accounts.account?.userId;
    if (user == null) throw ApiFailure(_accessMessage, 401);
    return (user: user, scope: tokens.scope);
  }

  @override
  int get sessionScope => tokens.scope;
  SessionTokens? get session => tokens.current;
  @override
  List<TenantSummary> get tenants => _accounts.tenants;
  @override
  bool get needsCode => _accounts.needsCode;
  @override
  void cancelChallenge() => _accounts.cancelChallenge();
  @override
  Future<bool> get hasRefresh => tokens.hasRefresh;
  Future<Object?> authorized(String path, {RowData? body}) =>
      _workspace.authorized(path, body: body);
  @override
  Future<void> login(String email, String password) async {
    await _cleanup;
    _push.detach();
    await _lease.clear();
    await _accounts.login(email, password);
  }

  @override
  Future<void> confirm(String code) => _accounts.confirm(code);
  @override
  Future<void> refresh() => tokens.refresh();
  @override
  Future<void> loadTenants() async {
    final scope = tokens.scope;
    final directory = await _accounts.load();
    await _lease.retainMatching(
      directory.active,
      api,
      current: () => scope == tokens.scope,
    );
  }

  @override
  Future<void> open(TenantSummary tenant, {String? databasePath}) async {
    await _cleanup;
    await _workspace.open(tenant, databasePath: databasePath);
    _resumePush();
  }

  @override
  Future<void> leave() =>
      _workspace.whenSynced(() => _workspace.close(clearLease: true));
  @override
  Future<bool> restoreOffline() => _workspace.restoreOffline();
  @override
  Future<void> validateAccess() async {
    await _workspace.validateAccess();
    _resumePush();
  }

  @override
  Future<bool> hasPending() => _workspace.hasPending();

  void _expire() {
    _push.detach();
    tokens.invalidate();
    _accounts.clear();
    _cleanup = _workspace.close(clearLease: true);
    onSessionExpired?.call();
  }

  @override
  Future<void> close() async {
    _push.detach();
    await _workspace.close();
    await _cleanup;
  }

  @override
  Future<void> logout() => _workspace.whenSynced(_logout);

  Future<void> _logout() async {
    _push.detach();
    _accounts.clear();
    await Future.wait([
      _cleanup,
      _workspace.close(clearLease: true, clearData: true),
      tokens.revoke(),
    ]);
  }
}
