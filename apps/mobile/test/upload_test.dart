import 'dart:async';

import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/data/contacts/directory.dart';
import 'package:clinks_mobile/data/local/workspace_writes.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/sync/sync_connector.dart';
import 'package:clinks_mobile/data/sync/sync_upload.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

class QueueDatabase {
  final queue = List.generate(
    501,
    (i) => CrudEntry(i, UpdateType.delete, 'contacts', 'id-$i', 1, null),
  );
  Future<CrudTransaction?> getNextCrudTransaction() async => queue.isEmpty
      ? null
      : CrudTransaction(
          crud: List.of(queue),
          transactionId: 1,
          complete: ({writeCheckpoint}) async => queue.clear(),
        );
  Future<CrudBatch?> getCrudBatch({int limit = 100}) async => CrudBatch(
    crud: queue.take(limit).toList(),
    haveMore: queue.length > limit,
    complete: ({writeCheckpoint}) async => queue.removeRange(0, limit),
  );
}

class FakeTransport implements Transport {
  final Future<dynamic> Function(String path, RowData? body) respond;
  FakeTransport(this.respond);
  @override
  Future<dynamic> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  }) => respond(path, body);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'sync uses only the active session after tenant changes and logout',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final backend = MobileBackend(
        'de-CH',
        accessMessage: 'access changed',
        transport: FakeTransport((_, _) async => null),
      );
      WorkspaceConnector connector() {
        final scope = backend.tokens.scope;
        return WorkspaceConnector(
          writes: WorkspaceWrites(),
          endpoint: 'https://sync.example.test',
          token: () async => backend.session?.accessToken,
          send: backend.authorized,
          valid: () => scope == backend.tokens.scope,
        );
      }

      final prior = <WorkspaceConnector>[];
      for (final token in ['practice', 'care', 'practice-again']) {
        await backend.tokens.adopt({
          'accessToken': token,
          'expiresAt': DateTime.now()
              .toUtc()
              .add(const Duration(hours: 1))
              .toIso8601String(),
        });
        for (final stale in prior) {
          expect(await stale.getCredentialsCached(), isNull);
          expect(await stale.prefetchCredentials(), isNull);
        }
        final active = connector();
        prior.add(active);
        expect((await active.getCredentialsCached())?.token, token);
        expect((await active.prefetchCredentials())?.token, token);
      }
      await backend.logout();
      expect(await prior.last.getCredentialsCached(), isNull);
    },
  );
  test(
    'a delayed authorization failure never retries in a new tenant',
    () async {
      final response = Completer<void>();
      int requests = 0;
      final backend = MobileBackend(
        'de-CH',
        accessMessage: 'access changed',
        transport: FakeTransport((_, _) async {
          requests++;
          await response.future;
          throw ApiFailure('Expired', 401);
        }),
      );
      await backend.tokens.adopt({
        'accessToken': 'a',
        'expiresAt': '2030-01-01T00:00:00Z',
      });
      final result = expectLater(
        backend.authorized(
          '/sync/write',
          body: {'ops': <Map<String, dynamic>>[]},
        ),
        throwsA(isA<ApiFailure>()),
      );
      await backend.tokens.adopt({
        'accessToken': 'b',
        'expiresAt': '2030-01-01T00:00:00Z',
      });
      response.complete();
      await result;
      expect(requests, 1);
      expect(backend.session!.accessToken, 'b');
    },
  );
  test(
    'a failing refresh cannot retain the local session during logout',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final delayed = Completer<void>(), started = Completer<void>();
      String? revoked;
      final backend = MobileBackend(
        'de-CH',
        accessMessage: 'access changed',
        transport: FakeTransport((path, body) async {
          if (path == '/auth/refresh') {
            started.complete();
            await delayed.future;
            fail('expected a timeout');
          }
          expect(path, '/auth/sign-out');
          revoked = body?['refreshToken'] as String?;
        }),
      );
      await backend.tokens.adopt({
        'accessToken': 'old',
        'refreshToken': 'old',
        'expiresAt': '2030-01-01T00:00:00Z',
      });
      final rotating = expectLater(
        backend.refresh(),
        throwsA(isA<TimeoutException>()),
      );
      await started.future;
      final result = expectLater(
        backend.logout(),
        throwsA(isA<TimeoutException>()),
      );
      delayed.completeError(TimeoutException('test'));
      await result;
      await rotating;
      expect(revoked, 'old');
      expect(backend.session, isNull);
      expect(await backend.hasRefresh, isFalse);
    },
  );
  test('a rejected refresh clears the session and returns the directory to sign-in', () async {
    FlutterSecureStorage.setMockInitialValues({});
    var expired = false;
    final paths = <String>[];
    final backend = MobileBackend(
      'de-CH',
      accessMessage: 'access changed',
      onSessionExpired: () => expired = true,
      transport: FakeTransport((path, _) async {
        paths.add(path);
        throw ApiFailure('Expired', 401);
      }),
    );
    await backend.tokens.adopt({
      'accessToken': 'old',
      'refreshToken': 'old',
      'expiresAt': '2030-01-01T00:00:00Z',
    });
    await expectLater(backend.loadTenants(), throwsA(isA<ApiFailure>()));
    expect(paths, ['/me', '/auth/refresh']);
    expect(expired, true);
    expect(backend.session, isNull);
    expect(await backend.hasRefresh, isFalse);
  });
  test(
    'only acknowledges the uploaded prefix of an oversized transaction',
    () async {
      final db = QueueDatabase();
      final batches = <List<RowData>>[];
      final backend = SyncUpload(
        saveRejection: (_, _, _) async => fail('unexpected rejection'),
        valid: () => true,
        canUpload: () async => true,
        authorized: (path, {body}) async {
          batches.add((body!['ops'] as List).cast<RowData>());
        },
      );
      await backend.uploadTransaction(
        (await db.getNextCrudTransaction())!,
        db.getCrudBatch,
      );
      expect(db.queue.length, 1);
      await backend.uploadTransaction(
        (await db.getNextCrudTransaction())!,
        db.getCrudBatch,
      );
      expect(db.queue, isEmpty);
      expect(batches.map((b) => b.length), [500, 1]);
      expect(
        batches.expand((b) => b).any((op) => op.containsKey('data')),
        false,
      );
    },
  );
  test('a party shows its stored display name', () {
    expect(partyDisplayName({'display_name': 'Ana Moser'}), 'Ana Moser');
    expect(partyDisplayName({'display_name': 'Planning AG'}), 'Planning AG');
    expect(partyDisplayName({}), '');
  });
}
