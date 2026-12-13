import 'dart:convert';
import 'dart:developer' as developer;

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import 'package:powersync/powersync.dart';

import 'models.g.dart';

class ApiFailure implements Exception {
  final String message;
  final int status;
  ApiFailure(this.message, this.status);
}

class MobileBackend extends PowerSyncBackendConnector {
  static const api = String.fromEnvironment('CLINKS_API');
  static const syncEndpoint = String.fromEnvironment('CLINKS_SYNC');
  final String locale;
  final store = const FlutterSecureStorage();
  SessionTokens? session;
  int _context = 0;
  Future<void>? refreshing;
  PowerSyncDatabase? database;
  String? challenge;
  String? verification;
  List<TenantSummary> tenants = [];
  final void Function()? onSessionExpired;
  Future<void> cleanup = Future.value();
  MobileBackend(this.locale, {this.onSessionExpired});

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

  Future<dynamic> request(String path, {Map<String, dynamic>? body}) async {
    final url = Uri.parse('$api$path');
    final headers = {
      'Accept-Language': locale,
      'X-Clinks-Client': 'native',
      'Content-Type': 'application/json',
      if (session != null) 'Authorization': 'Bearer ${session!.accessToken}',
    };
    final response =
        await (body == null
                ? http.get(url, headers: headers)
                : http.post(url, headers: headers, body: jsonEncode(body)))
            .timeout(const Duration(seconds: 15));
    dynamic data;
    if (response.body.isNotEmpty) {
      try {
        data = jsonDecode(utf8.decode(response.bodyBytes));
      } on FormatException {
        data = null;
      }
    }
    if (response.statusCode >= 400) {
      final error = data is Map ? data['error'] : null;
      final message = error is Map && error['message'] is String
          ? error['message'] as String
          : (response.reasonPhrase ?? 'HTTP ${response.statusCode}');
      throw ApiFailure(message, response.statusCode);
    }
    return data;
  }

  Future<void> adopt(Map<String, dynamic> body, {bool rotation = false}) async {
    final context = rotation ? _context : ++_context;
    final next = SessionTokens.fromJson(body);
    if (next.refreshToken != null) {
      await store.write(key: 'refresh', value: next.refreshToken!);
    }
    if (context == _context) session = next;
  }

  Future<void> login(String email, String password) async {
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
    final previous = database;
    database = null;
    if (previous != null) await _close(previous, clear: true);
    await adopt(next);
    final path =
        databasePath ??
        '${(await getApplicationSupportDirectory()).path}/workspace.db';
    final db = PowerSyncDatabase(
      schema: const Schema([
        Table('parties', [
          Column.text('tenant_id'),
          Column.text('kind'),
          Column.text('display_name'),
          Column.integer('archived'),
        ]),
      ]),
      path: path,
    );
    try {
      await db.initialize();
      // Clear records from an interrupted prior session before publishing the new query.
      await db.disconnectAndClear();
      await db.connect(connector: this);
      database = db;
    } catch (_) {
      await db.close();
      rethrow;
    }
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

  static const _permanentSyncStatuses = {400, 403, 404, 409, 410, 413};

  @override
  Future<void> uploadData(PowerSyncDatabase database) async {
    final tx = await database.getNextCrudTransaction();
    if (tx == null) return;
    await uploadTransaction(tx, database.getCrudBatch);
  }

  Future<void> uploadTransaction(
    CrudTransaction tx,
    Future<CrudBatch?> Function({int limit}) readBatch,
  ) async {
    final batch = tx.crud.length > 500 ? await readBatch(limit: 500) : null;
    if (tx.crud.length > 500 && batch == null) return;
    final entries = batch?.crud ?? tx.crud;
    await fetchCredentials();
    try {
      await authorized(
        '/sync/write',
        body: {
          'ops': [
            for (final op in entries)
              {
                'op': op.op.json,
                'table': op.table,
                'id': op.id,
                if (op.opData != null) 'data': op.opData,
              },
          ],
        },
      );
    } on ApiFailure catch (error) {
      if (!_permanentSyncStatuses.contains(error.status)) rethrow;
    }
    await (batch?.complete ?? tx.complete)();
  }

  void _expire() {
    _context++;
    session = null;
    tenants = [];
    challenge = verification = null;
    final db = database;
    database = null;
    if (db != null) {
      // Leave the connector callback before disconnecting its database.
      cleanup = Future(() => _close(db, clear: true))
          .catchError((Object error, StackTrace stack) {
            // open() always clears the database before reconnecting.
            developer.log(
              'Expired database cleanup failed',
              error: error,
              stackTrace: stack,
            );
          });
    }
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
    final db = database;
    database = null;
    if (db != null) await _close(db, clear: false);
    await cleanup;
  }

  Future<void> logout() async {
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
    }
  }
}
