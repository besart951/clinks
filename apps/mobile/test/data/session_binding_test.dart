import 'dart:convert';

import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:clinks_mobile/data/workspace/lease.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/workspace.dart';

final class _StartupApi implements Transport {
  String scope = 'session/a';
  RowData? account;
  @override
  Future<Object?> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  }) async {
    if (path == '/auth/refresh') {
      return {
        'accessToken': 'next',
        'refreshToken': 'next-refresh',
        'expiresAt': '2030-01-01T00:00:00Z',
        'scopeKey': scope,
      };
    }
    if (path == '/me') return account ?? (throw const NetworkUnavailable());
    fail('Unexpected request: $path');
  }
}

void main() {
  const key = 'workspace.v1.${MobileBackend.api}';
  late Map<String, String?> secrets;
  late _StartupApi api;
  late MobileBackend backend;
  setUp(() {
    final lease = jsonDecode(encodeLease(accessFor())) as RowData;
    secrets = {
      'refresh': 'previous',
      key: jsonEncode({...lease, 'scopeKey': 'session/a'}),
    };
    final slots = <String, SecretSlot>{};
    api = _StartupApi();
    backend = MobileBackend(
      'de-CH',
      accessMessage: 'changed',
      transport: api,
      secrets: (name) => slots.putIfAbsent(
        name,
        () => SecretSlot(
          () async => secrets[name],
          (value) async => secrets[name] = value,
        ),
      ),
      openDatabase: (_, _) async =>
          fail('A superseded grant must not open local files'),
    );
    addTearDown(backend.close);
  });
  for (final scope in ['session/', 'other/a', 'session/b']) {
    test(
      'a cold refresh for $scope cannot restore a different session',
      () async {
        api.scope = scope;
        await expectLater(
          backend.refresh(),
          throwsA(isA<ApiFailure>().having((e) => e.status, 'status', 401)),
        );
        await backend.close();
        expect(secrets[key], isNull);
        expect(secrets['refresh'], isNull);
        expect(backend.signedIn, isFalse);
        expect(await backend.restoreOffline(), isFalse);
      },
    );
  }
  test('a matching refresh followed by a network outage retains the original offline deadline', () async {
    final original = secrets[key];
    await backend.refresh();
    await expectLater(
      backend.loadTenants(),
      throwsA(isA<NetworkUnavailable>()),
    );
    expect(secrets[key], original);
    expect(secrets['refresh'], 'next-refresh');
  });
  test('a confirmed membership removal cancels a cached lease before another tenant is chosen', () async {
    api.account = {
      'user': {'id': 'u'},
      'tenants': <RowData>[],
      'tenantId': null,
    };
    await backend.refresh();
    await backend.loadTenants();
    expect(backend.signedIn, isTrue);
    expect(backend.tenants, isEmpty);
    expect(secrets[key], isNull);
    expect(await backend.restoreOffline(), isFalse);
  });

  test(
    'downgraded rights on the same membership discard the old role cache',
    () async {
      api.account = {
        'user': {'id': 'u'},
        'tenantId': 'a',
        'tenants': [
          {
            'id': 'a',
            'name': 'Tenant',
            'industry': 'spitex',
            'enabledModules': ['spitex', 'planner'],
          },
        ],
        'memberships': [
          {'tenantId': 'a', 'userId': 'u', 'roleId': 'r', 'status': 'active'},
        ],
        'roles': [
          {
            'id': 'r',
            'tenantId': 'a',
            'kind': 'custom',
            'permissions': ['planner.read'],
          },
        ],
      };
      await backend.refresh();
      await backend.loadTenants();
      expect(backend.tenants.single.id, 'a');
      expect(secrets[key], isNull);
      expect(secrets['refresh'], 'next-refresh');
    },
  );
  test('an unbound legacy lease still works offline but cannot identify a newly confirmed session', () async {
    final value = encodeLease(accessFor());
    secrets[key] = value;
    final lease = StoredWorkspaceLease(
      SecretSlot(() async => secrets[key], (v) async => secrets[key] = v),
    );
    expect((await lease.read())?.tenant.id, 'a');
    await backend.refresh();
    expect(await backend.restoreOffline(), isFalse);
    expect(secrets[key], value);
  });
  test('stores the server binding with the grant and ignores a late directory result', () async {
    final lease = StoredWorkspaceLease(
      SecretSlot(() async => secrets[key], (v) async => secrets[key] = v),
    );
    await lease.renew(accessFor(), scopeKey: 'new/a');
    expect(await lease.savedScopeKey(), 'new/a');
    await lease.retainMatching(null, 'api', current: () => false);
    final saved = secrets[key];
    await lease.retainMatching(accessFor(), 'api', current: () => true);
    expect(secrets[key], saved);
    expect((await lease.read(scopeKey: 'new/a'))?.user, 'u');
    expect(await lease.read(scopeKey: 'other/a'), isNull);
  });
  for (final invalid in ['{', '[]', '{}']) {
    test(
      'an invalid lease ($invalid) never opens a local replica or prevents online recovery',
      () async {
        secrets[key] = invalid;
        expect(await backend.restoreOffline(), isFalse);
        api.account = {
          'user': {'id': 'u'},
          'tenantId': null,
          'tenants': <RowData>[],
        };
        await backend.refresh();
        await backend.loadTenants();
        expect(backend.directoryReady, isTrue);
        expect(secrets[key], isNull);
      },
    );
  }
}
