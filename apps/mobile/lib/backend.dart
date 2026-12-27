import 'dart:async';
import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:powersync/powersync.dart';
import 'package:uuid/uuid.dart';

import 'access.dart';
import 'data/device_keys.dart';
import 'data/device_lock.dart';
import 'data/encrypted_database.dart';
import 'data/phone_api.dart';
import 'data/sync_upload.dart';
import 'data/transport.dart';
import 'domain/phone_pairing.dart';
import 'models.g.dart';
import 'push.dart';

export 'data/transport.dart' show ApiFailure;

class MobileBackend extends PowerSyncBackendConnector {
  static const api = String.fromEnvironment('CLINKS_API');
  static const syncEndpoint = String.fromEnvironment('CLINKS_SYNC');
  final String locale;
  late final push = PushNotifications(authorized);
  Future<void> loadPush() async {
    try {
      await push.load();
    } catch (_) {
      /* Remain available without a platform push token. */
    }
  }

  final DeviceLock deviceLock;
  final FlutterSecureStorage store;
  final Transport transport;
  final DatabaseFactory openDatabase;
  final SigningKeys Function() makeKeys;
  SessionTokens? session;
  int _context = 0;
  Future<void>? refreshing;
  PowerSyncDatabase? database;
  WorkspaceAccess? access;
  RowData? account;
  String get _lease => 'workspace.v1.$api';
  bool get offline => session == null;
  String? challenge;
  String? verification;
  List<TenantSummary> tenants = [];
  final void Function()? onSessionExpired;
  Future<void> cleanup = Future.value();
  MobileBackend(
    this.locale, {
    this.onSessionExpired,
    this.deviceLock = const DeviceLock(),
    this.store = const FlutterSecureStorage(),
    Transport? transport,
    DatabaseFactory? openDatabase,
    this.makeKeys = DeviceKeys.new,
  }) : transport = transport ?? HttpTransport(api, locale),
       openDatabase = openDatabase ?? EncryptedDatabase(store).open;

  Future<dynamic> authorized(String path, {Map<String, dynamic>? body}) async {
    final previous = session;
    final context = _context;
    try {
      return await request(path, body: body);
    } on ApiFailure catch (error) {
      if (previous == null ||
          error.status != 401 ||
          session == null ||
          context != _context) {
        rethrow;
      }
      if (identical(session, previous)) await refresh();
      if (session == null || context != _context) rethrow;
      return request(path, body: body);
    }
  }

  Future<dynamic> request(String path, {RowData? body}) =>
      transport.request(path, session?.accessToken, body: body);

  Future<void> adopt(Map<String, dynamic> body, {bool rotation = false}) async {
    final context = rotation ? _context : ++_context;
    final next = SessionTokens.fromJson(body);
    if (next.refreshToken != null) {
      await store.write(key: 'refresh', value: next.refreshToken!);
    }
    if (context == _context) session = next;
  }

  Future<bool> get hasRefresh async => await store.read(key: 'refresh') != null;
  String get _phoneKey => 'phone.${account!['user']['id']}';
  PhonePairing phonePairing() {
    final key = _phoneKey;
    return PhonePairing(
      keys: makeKeys(),
      api: RemotePhoneApi(authorized),
      newAlias: () => const Uuid().v7(),
      read: () => store.read(key: key),
      save: (value) => store.write(key: key, value: value),
    );
  }

  Future<void> clearPendingPhone(String id) async {
    final key = _phoneKey;
    if ((await phonePairing().pending())?.id == id) {
      await store.delete(key: key);
    }
  }

  Future<RowData> phoneStatus() async => await authorized('/me/phones');
  Future<List<dynamic>> listSessions() async =>
      await authorized('/me/sessions');
  Future<void> revokePhone(String id) async {
    await authorized('/me/phones/revoke', body: {'id': id});
  }

  Future<void> endSession(String id) async {
    await fetchCredentials();
    final active = session;
    if (active == null) throw ApiFailure('', 401);
    await transport.request(
      '/me/sessions/$id',
      active.accessToken,
      delete: true,
    );
  }

  Future<void> login(String email, String password) async {
    await store.delete(key: _lease);
    final data = await request(
      '/auth/sign-in',
      body: {'email': email, 'password': password},
    );
    challenge = data['challengeId'];
    verification = data['verificationId'];
    if (data['session'] != null) {
      await adopt(data['session']);
      await loadTenants();
    }
  }

  Future<void> confirm(String code) async {
    final data = challenge != null
        ? await request(
            '/auth/two-factor',
            body: {'challengeId': challenge, 'code': code},
          )
        : await request(
            '/auth/verify-email',
            body: {'verificationId': verification, 'code': code},
          );
    await adopt(data);
    challenge = null;
    verification = null;
    await loadTenants();
  }

  Future<void> loadTenants() async {
    final account = await authorized('/me');
    this.account = account;
    tenants = [
      for (final tenant in account['tenants']) TenantSummary.fromJson(tenant),
    ];
  }

  Future<void> refresh() =>
      refreshing ??= _refresh().whenComplete(() => refreshing = null);

  Future<void> _refresh() async {
    final context = _context;
    final token = await store.read(key: 'refresh');
    if (context != _context) return;
    if (token == null) {
      if (session != null) _expire();
      return;
    }
    try {
      final tokens = await request(
        '/auth/refresh',
        body: {'refreshToken': token},
      );
      if (_context == context) await adopt(tokens, rotation: true);
    } on ApiFailure catch (error) {
      if (error.status == 401 && _context == context) {
        await store.delete(key: 'refresh');
        if (_context == context) _expire();
      }
      rethrow;
    }
  }

  Future<void> open(TenantSummary tenant, {String? databasePath}) async {
    await cleanup;
    final next = await authorized('/me/tenant', body: {'tenantId': tenant.id});
    await leave();
    await adopt(next);
    await loadTenants();
    final grant = WorkspaceAccess.fromAccount(
      account!,
      tenant.id,
      DateTime.now(),
    );
    if (grant == null || account!['tenantId'] != tenant.id) {
      throw ApiFailure('', 403);
    }
    await _attach(grant, databasePath);
    await store.write(key: _lease, value: jsonEncode(grant.toJson()));
  }

  Future<void> leave() async {
    final db = database;
    database = null;
    access = null;
    if (db != null) await db.close();
    await store.delete(key: _lease);
  }

  Future<bool> restoreOffline() async {
    final saved = await store.read(key: _lease);
    if (saved == null || await store.read(key: 'refresh') == null) return false;
    final grant = WorkspaceAccess.restore(jsonDecode(saved));
    if (!grant.valid(DateTime.now())) return false;
    session = null;
    await _attach(grant, null);
    return true;
  }

  Future<void> validateAccess() async {
    final grant = access;
    if (grant == null) return;
    final db = database;
    try {
      if (offline) await refresh();
      if (session == null) return;
      await loadTenants();
      if (!identical(db, database)) return;
      final current = WorkspaceAccess.fromAccount(
        account!,
        grant.tenant.id,
        DateTime.now(),
      );
      if (current == null ||
          account!['tenantId'] != grant.tenant.id ||
          current.scope(api) != grant.scope(api)) {
        _expire();
        return;
      }
      access = current;
      await store.write(key: _lease, value: jsonEncode(current.toJson()));
      if (identical(db, database) &&
          db != null &&
          !db.currentStatus.connected &&
          !db.currentStatus.connecting) {
        await db.connect(connector: this);
      }
    } on ApiFailure catch (e) {
      if (e.status == 401 || e.status == 403) {
        if (database == db) _expire();
      } else {
        rethrow;
      }
    }
  }

  Future<void> _attach(WorkspaceAccess grant, String? customPath) async {
    final db = await openDatabase(grant.scope(api), customPath);
    try {
      if (!offline) await db.connect(connector: this);
      database = db;
      access = grant;
    } catch (_) {
      await db.close();
      rethrow;
    }
  }

  Future<bool> hasPending() async {
    final db = database;
    return db != null &&
        ((await db.getNextCrudTransaction()) != null ||
            (await db.getOptional('SELECT id FROM pending_actions LIMIT 1')) !=
                null);
  }

  // This connector outlives its databases. The session already caches the current
  // tenant's token and coalesces refreshes. Never reuse the SDK's previous token
  // or a prefetch that started for another database.
  @override
  Future<PowerSyncCredentials?> getCredentialsCached() => fetchCredentials();

  @override
  Future<PowerSyncCredentials?> prefetchCredentials() => fetchCredentials();

  @override
  Future<PowerSyncCredentials?> fetchCredentials() async {
    if (session == null ||
        DateTime.parse(session!.expiresAt)
            .isBefore(DateTime.now().add(const Duration(minutes: 1)))) {
      await refresh();
    }
    return session == null
        ? null
        : PowerSyncCredentials(
            endpoint: syncEndpoint,
            token: session!.accessToken,
          );
  }

  @override
  Future<void> uploadData(PowerSyncDatabase database) async {
    if (!identical(database, this.database)) return;
    final tx = await database.getNextCrudTransaction();
    if (tx == null || !identical(database, this.database)) return;
    await uploadTransaction(tx, database.getCrudBatch);
  }

  Future<void> uploadTransaction(
    CrudTransaction tx,
    Future<CrudBatch?> Function({int limit}) readBatch,
  ) {
    final current = database;
    final generation = _context;
    return SyncUpload(
      db: current,
      valid: () => _context == generation && identical(current, database),
      fetchCredentials: fetchCredentials,
      authorized: authorized,
    ).uploadTransaction(tx, readBatch);
  }

  void _expire() {
    push.close();
    _context++;
    session = null;
    tenants = [];
    challenge = verification = null;
    final db = database;
    database = null;
    access = null;
    account = null;
    cleanup = Future(() async {
      await store.delete(key: _lease);
      await db?.close();
    });
    onSessionExpired?.call();
  }

  Future<void> _close(PowerSyncDatabase db, {required bool clear}) async {
    try {
      if (clear) await db.disconnectAndClear();
    } finally {
      await db.close();
    }
  }

  Future<void> close() async {
    push.close();
    final db = database;
    database = null;
    if (db != null) await _close(db, clear: false);
    await cleanup;
  }

  Future<void> logout() async {
    push.close();
    _context++;
    final db = database;
    database = null;
    Future<void> revoke() async {
      try {
        // Rotation may have stored a new refresh token before noticing logout.
        await refreshing;
      } finally {
        final token = await store.read(key: 'refresh');
        if (token != null || session != null) {
          await request('/auth/sign-out', body: {'refreshToken': ?token});
        }
      }
    }

    try {
      await Future.wait([
        cleanup,
        if (db != null) _close(db, clear: true),
        revoke(),
      ]);
    } finally {
      session = null;
      tenants = [];
      challenge = null;
      verification = null;
      await store.delete(key: 'refresh');
      await store.delete(key: _lease);

      access = null;
      account = null;
    }
  }
}
