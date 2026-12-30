import 'dart:async';
import 'dart:io';

import 'package:clinks_mobile/data/local/schema.g.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/session/account_repository.dart';
import 'package:clinks_mobile/data/session/token_session.dart';
import 'package:clinks_mobile/data/session/workspace_identity.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:clinks_mobile/data/workspace/connection.dart';
import 'package:clinks_mobile/data/workspace/lease.dart';
import 'package:clinks_mobile/data/workspace/repository.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

import 'support/workspace.dart';

class _Transport implements Transport {
  final Future<dynamic> Function(String, String?) send;
  _Transport(this.send);
  final deletes = <bool>[];
  @override
  Future<dynamic> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  }) {
    deletes.add(delete);
    return send(path, token);
  }
}

RowData _session(String id) => {
  'accessToken': id,
  'refreshToken': 'refresh-$id',
  'expiresAt': '2030-01-01T00:00:00Z',
};

void main() {
  String? stored;
  late SecretSlot slot;
  setUp(() {
    stored = null;
    slot = SecretSlot(() async => stored, (v) async => stored = v);
  });
  TokenSession session(Future<dynamic> Function(String, String?) send) =>
      TokenSession(
        accessMessage: 'access changed',
        transport: _Transport(send),
        refreshToken: slot,
        onExpired: () => fail('unexpected expiry'),
      );

  for (final action in ['adoption', 'rotation']) {
    test(
      'an access-only $action cannot reuse an earlier refresh token',
      () async {
        final accessOnly = _session('b')..remove('refreshToken');
        final tokens = session((path, token) async => accessOnly);
        await tokens.adopt(_session('a'));
        if (action == 'adoption') {
          await tokens.adopt(accessOnly);
        } else {
          await tokens.refresh();
        }
        expect(tokens.current?.accessToken, 'b');
        expect(await tokens.hasRefresh, isFalse);
        expect(stored, isNull);
      },
    );
  }

  test(
    'sign-in and code confirmation never forward another account’s bearer',
    () async {
      final sent = <String, String?>{};
      final tokens = session((path, token) async {
        sent[path] = token;
        return switch (path) {
          '/auth/sign-in' => <String, dynamic>{'verificationId': 'pending'},
          '/auth/verify-email' => _session('b'),
          '/me' => <String, dynamic>{
            'user': <String, dynamic>{'id': 'second'},
            'tenants': <RowData>[],
          },
          _ => fail('unexpected $path'),
        };
      });
      await tokens.adopt(_session('a'));
      final accounts = AccountRepository(tokens);
      await accounts.login('user@example.test', 'password');
      await accounts.confirm('123456');
      expect(sent, {
        '/auth/sign-in': null,
        '/auth/verify-email': null,
        '/me': 'b',
      });
      expect(accounts.account?.userId, 'second');
    },
  );

  test(
    'cancelling a pending challenge discards even an in-flight confirmation',
    () async {
      final pending = Completer<RowData>();
      final tokens = session((path, _) async {
        if (path == '/auth/sign-in') {
          return <String, dynamic>{'challengeId': 'challenge'};
        }
        if (path == '/auth/two-factor') return pending.future;
        fail('unexpected $path');
      });
      final accounts = AccountRepository(tokens);
      await accounts.login('user@example.test', 'password');
      final confirmation = accounts.confirm('123456');
      accounts.cancelChallenge();
      pending.complete(_session('late'));
      await confirmation;
      expect(tokens.current, isNull);
      expect(accounts.needsCode, isFalse);
      expect(stored, isNull);
    },
  );

  test(
    'never retries an action for a different workspace after renewal',
    () async {
      final calls = <String>[];
      var expired = 0;
      late final TokenSession tokens;
      tokens = TokenSession(
        accessMessage: 'access changed',
        transport: _Transport((path, token) async {
          calls.add(path);
          if (path == '/auth/refresh') {
            return {..._session('b'), 'scopeKey': 'second'};
          }
          if (token == 'a') throw ApiFailure('expired', 401);
          return token;
        }),
        refreshToken: slot,
        onExpired: () {
          expired++;
          tokens.invalidate();
        },
      );
      await tokens.adopt({..._session('a'), 'scopeKey': 'first'});
      await expectLater(
        tokens.authorized('/work', body: {'title': 'private'}),
        throwsA(
          isA<ApiFailure>().having(
            (error) => error.message,
            'localized message',
            'access changed',
          ),
        ),
      );
      expect(expired, 1);
      expect(tokens.current, isNull);
      expect(stored, isNull);
      expect(calls, ['/work', '/auth/refresh']);
    },
  );
  test('a late unauthorized call reuses a completed rotation', () async {
    final late = Completer<void>();
    var rotations = 0;
    final tokens = session((path, token) async {
      if (path == '/auth/refresh') {
        rotations++;
        return {..._session('b'), 'scopeKey': 'same'};
      }
      if (token == 'a') {
        if (path == '/late') await late.future;
        throw ApiFailure('expired', 401);
      }
      return token;
    });
    await tokens.adopt({..._session('a'), 'scopeKey': 'same'});
    final pending = tokens.authorized('/late');
    expect(await tokens.authorized('/first'), 'b');
    late.complete();
    expect(await pending, 'b');
    expect(rotations, 1);
  });
  test(
    'concurrent 401s share one refresh and retry with the new token',
    () async {
      final rotation = Completer<RowData>();
      final requested = Completer<void>();
      var refreshes = 0;
      final tokens = session((path, token) async {
        if (path == '/auth/refresh') {
          refreshes++;
          if (!requested.isCompleted) requested.complete();
          return rotation.future;
        }
        if (token == 'a') throw ApiFailure('expired', 401);
        return token;
      });
      await tokens.adopt(_session('a'));
      final calls = Future.wait(
        List.generate(3, (_) => tokens.authorized('/me')),
      );
      await requested.future;
      rotation.complete(_session('b'));
      expect(await calls, ['b', 'b', 'b']);
      expect(stored, 'refresh-b');
      expect(refreshes, 1);
    },
  );
  test(
    'renewal for a previous tenant never returns the replacement access token',
    () async {
      final requested = Completer<void>(), resume = Completer<RowData>();
      final tokens = session((_, _) async {
        requested.complete();
        return resume.future;
      });
      await tokens.adopt(_session('a'));
      final token = tokens.validToken(DateTime.utc(2030));
      await requested.future;
      await tokens.adopt(_session('b'));
      resume.complete(_session('late'));
      expect(await token, isNull);
      expect(tokens.current?.accessToken, 'b');
      expect(stored, 'refresh-b');
    },
  );
  test('session revocation retains DELETE across token rotation', () async {
    final transport = _Transport((path, token) async {
      if (path == '/auth/refresh') return _session('b');
      if (token == 'a') throw ApiFailure('expired', 401);
      return null;
    });
    final tokens = TokenSession(
      accessMessage: 'access changed',
      transport: transport,
      refreshToken: slot,
      onExpired: () => fail('unexpected'),
    );
    await tokens.adopt(_session('a'));
    await tokens.authorized('/me/sessions/other', delete: true);
    expect(transport.deletes, [true, false, true]);
  });
  test('a new login cannot inherit the previous tenant directory when the account read fails', () async {
    final tokens = session((path, token) async {
      if (token == 'b') throw const SocketException('offline');
      return <String, dynamic>{
        'user': <String, dynamic>{'id': 'first'},
        'tenants': [
          <String, dynamic>{
            'id': 'a',
            'industry': 'spitex',
            'name': 'First',
            'enabledModules': ['spitex'],
          },
        ],
      };
    });
    final accounts = AccountRepository(tokens);
    await tokens.adopt(_session('a'));
    await accounts.load();
    expect(accounts.tenants.single.id, 'a');
    await tokens.adopt(_session('b'));
    await expectLater(accounts.load(), throwsA(isA<SocketException>()));
    expect(accounts.account, isNull);
    expect(accounts.tenants, isEmpty);
  });
  test('old successful responses cannot populate a new account', () async {
    final delayed = Completer<RowData>();
    final tokens = session((_, _) => delayed.future);
    await tokens.adopt(_session('a'));
    final accounts = AccountRepository(tokens);
    final check = expectLater(accounts.load(), throwsStateError);
    await tokens.adopt(_session('b'));
    delayed.complete({'tenants': <RowData>[]});
    await check;
    expect(accounts.account, isNull);
    expect(stored, 'refresh-b');
  });
  test('a delayed secure-store write cannot overwrite a new session', () async {
    final writing = Completer<void>(), resume = Completer<void>();
    slot = SecretSlot(() async => stored, (value) async {
      if (value == 'refresh-a') {
        writing.complete();
        await resume.future;
      }
      stored = value;
    });
    final tokens = session((_, _) async => null);
    final first = expectLater(tokens.adopt(_session('a')), throwsStateError);
    await writing.future;
    final second = tokens.adopt(_session('b'));
    resume.complete();
    await Future.wait([first, second]);
    expect(stored, 'refresh-b');
    expect(tokens.current?.accessToken, 'b');
  });
  for (final delayedStep in ['success', 'rejection', 'renewal']) {
    test(
      'leaving a workspace ignores delayed $delayedStep even when the login is still active',
      () async {
        final started = Completer<void>(), resume = Completer<void>();
        final sent = <String>[];
        final tokens = session((path, token) async {
          sent.add(path);
          final refreshing = path == '/auth/refresh';
          if (refreshing == (delayedStep == 'renewal') &&
              !started.isCompleted) {
            started.complete();
            await resume.future;
          }
          if (refreshing) return _session('renewed');
          if (delayedStep != 'success' && token == 'a') {
            throw ApiFailure('expired', 401);
          }
          return {'accepted': true};
        });
        await tokens.adopt(_session('a'));
        final connection = WorkspaceConnection(
          bind: WorkspaceRepository.new,
          accessMessage: 'access changed',
          api: 'api',
          syncEndpoint: 'sync',
          lease: StoredWorkspaceLease(
            SecretSlot(() async => null, (value) async {}),
          ),
          identity: RemoteWorkspaceIdentity(
            tokens,
            AccountRepository(tokens).load,
            DateTime.now,
          ),
          openDatabase: (_, _) async => fail('no database needed'),
          now: DateTime.now,
          expire: () => fail('the global session remains valid'),
        );
        final result = expectLater(
          connection.authorized('/me/phones', body: {'label': 'name'}),
          throwsStateError,
        );
        await started.future;
        await connection.close(clearLease: true);
        resume.complete();
        await result;
        expect(sent, [
          '/me/phones',
          if (delayedStep == 'renewal') '/auth/refresh',
        ]);
        expect(tokens.current, isNotNull);
      },
    );
  }

  test('offline requests stay queued until the renewed token has a verified workspace', () async {
    final dir = await Directory.systemTemp.createTemp('clinks-tenant-check-');
    addTearDown(() => dir.delete(recursive: true));
    final db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${dir.path}/offline.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    final grant = accessFor();
    String? lease = encodeLease(grant);
    final verify = Completer<RowData>(), requested = Completer<void>();
    final requests = <String>[];
    stored = 'refresh-a';
    final tokens = session((path, _) async {
      requests.add(path);
      if (path == '/auth/refresh') return _session('a');
      if (path == '/me') {
        requested.complete();
        return verify.future;
      }
      return null;
    });
    final workspace = WorkspaceConnection(
      bind: WorkspaceRepository.new,
      accessMessage: 'access changed',
      api: 'api',
      syncEndpoint: 'sync',
      lease: StoredWorkspaceLease(
        SecretSlot(() async => lease, (value) async => lease = value),
      ),
      identity: RemoteWorkspaceIdentity(
        tokens,
        AccountRepository(tokens).load,
        DateTime.now,
      ),
      openDatabase: (_, _) async => db,
      now: () => grant.checked,
      expire: () => fail('transient failure cannot expire the offline grant'),
    );
    addTearDown(workspace.close);
    expect(await workspace.restoreOffline(), true);
    final repo = workspace.services!;
    expect(workspace.services, same(repo));
    await repo.outbox.accessFile('a', 'client');
    final validation = expectLater(
      workspace.validateAccess(),
      throwsA(isA<SocketException>()),
    );
    await requested.future;
    final offlineWhileChecking = workspace.offline;
    await repo.outbox.flush();
    verify.completeError(const SocketException('offline'));
    await validation;
    await repo.outbox.flush();
    expect(requests, ['/auth/refresh', '/me']);
    expect(offlineWhileChecking, true);
    expect(workspace.offline, true);
    expect(await db.getAll('SELECT id FROM pending_actions'), hasLength(1));
    await expectLater(workspace.authorized('/chat'), throwsStateError);
    expect(requests, ['/auth/refresh', '/me']);
    expect(workspace.access, isNotNull);
  });
  test(
    'closing an opening offline workspace closes its late database',
    () async {
      final opening = Completer<void>(), resume = Completer<void>();
      final dir = await Directory.systemTemp.createTemp('clinks-lease-');
      addTearDown(() => dir.delete(recursive: true));
      final db = PowerSyncDatabase(
        schema: workspaceSchema,
        path: '${dir.path}/lease.db',
        encryption: const EncryptionOptions(key: 'test only'),
      );
      await db.initialize();
      final grant = accessFor();
      String? lease = encodeLease(grant);
      stored = 'refresh-a';
      final tokens = session((_, _) async => null);
      final workspace = WorkspaceConnection(
        bind: WorkspaceRepository.new,
        accessMessage: 'access changed',
        api: 'api',
        syncEndpoint: 'sync',
        lease: StoredWorkspaceLease(
          SecretSlot(() async => lease, (value) async => lease = value),
        ),
        identity: RemoteWorkspaceIdentity(
          tokens,
          AccountRepository(tokens).load,
          DateTime.now,
        ),
        openDatabase: (_, _) async {
          opening.complete();
          await resume.future;
          return db;
        },
        now: () => grant.checked,
        expire: () => fail('unexpected'),
      );
      final restore = expectLater(workspace.restoreOffline(), throwsStateError);
      await opening.future;
      await workspace.close(clearLease: true);
      resume.complete();
      await restore;
      expect(db.closed, true);
      expect(workspace.services, isNull);
      expect(workspace.access, isNull);
      expect(lease, isNull);
    },
  );
}
