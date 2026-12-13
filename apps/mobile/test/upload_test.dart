import 'dart:async';

import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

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

class RecordingBackend extends MobileBackend {
  RecordingBackend() : super('de-CH');
  final batches = <List<dynamic>>[];
  @override
  Future<PowerSyncCredentials?> fetchCredentials() async =>
      PowerSyncCredentials(
        endpoint: 'https://sync.example.test',
        token: 'test',
      );
  @override
  Future<dynamic> request(String path, {Map<String, dynamic>? body}) async {
    batches.add(body!['ops']);
  }
}

class LogoutBackend extends MobileBackend {
  LogoutBackend() : super('de-CH');
  String? revoked;

  @override
  Future<PowerSyncCredentials?> fetchCredentials() async {
    final current = session;
    return current == null
        ? null
        : PowerSyncCredentials(
            endpoint: 'https://sync.example.test',
            token: current.accessToken,
          );
  }

  @override
  Future<dynamic> request(String path, {Map<String, dynamic>? body}) async {
    expect(path, '/auth/sign-out');
    revoked = body?['refreshToken'] as String?;
  }
}

class ExpiredBackend extends MobileBackend {
  ExpiredBackend(super.locale, {super.onSessionExpired});
  final paths = <String>[];
  @override
  Future<dynamic> request(String path, {Map<String, dynamic>? body}) async {
    paths.add(path);
    throw ApiFailure('Expired', 401);
  }
}

class DelayedBackend extends MobileBackend {
  DelayedBackend() : super('de-CH');
  final response = Completer<void>();
  int requests = 0;
  @override
  Future<dynamic> request(String path, {Map<String, dynamic>? body}) async {
    requests++;
    await response.future;
    throw ApiFailure('Expired', 401);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'sync uses only the active session after tenant changes and logout',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final backend = LogoutBackend();
      for (final token in ['practice', 'care', 'practice-again']) {
        await backend.adopt({
          'accessToken': token,
          'expiresAt': DateTime.now()
              .toUtc()
              .add(const Duration(hours: 1))
              .toIso8601String(),
        });
        expect((await backend.getCredentialsCached())?.token, token);
        expect((await backend.prefetchCredentials())?.token, token);
      }
      await backend.logout();
      expect(await backend.getCredentialsCached(), isNull);
    },
  );
  test(
    'a delayed authorization failure never retries in a new tenant',
    () async {
      final backend = DelayedBackend();
      await backend.adopt({
        'accessToken': 'a',
        'expiresAt': '2030-01-01T00:00:00Z',
      });
      final result = expectLater(
        backend.authorized('/sync/write', body: {'ops': []}),
        throwsA(isA<ApiFailure>()),
      );
      await backend.adopt({
        'accessToken': 'b',
        'expiresAt': '2030-01-01T00:00:00Z',
      });
      backend.response.complete();
      await result;
      expect(backend.requests, 1);
      expect(backend.session!.accessToken, 'b');
    },
  );
  test(
    'a failing refresh cannot retain the local session during logout',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final backend = LogoutBackend();
      await backend.adopt({
        'accessToken': 'old',
        'refreshToken': 'old',
        'expiresAt': '2030-01-01T00:00:00Z',
      });
      final delayed = Completer<void>();
      backend.refreshing = delayed.future;
      final result = expectLater(
        backend.logout(),
        throwsA(isA<TimeoutException>()),
      );
      delayed.completeError(TimeoutException('test'));
      await result;
      expect(backend.revoked, 'old');
      expect(backend.session, isNull);
      expect(await backend.store.read(key: 'refresh'), isNull);
    },
  );
  test('a rejected refresh clears the session and returns the directory to sign-in', () async {
    FlutterSecureStorage.setMockInitialValues({});
    var expired = false;
    final backend = ExpiredBackend(
      'de-CH',
      onSessionExpired: () => expired = true,
    );
    await backend.adopt({
      'accessToken': 'old',
      'refreshToken': 'old',
      'expiresAt': '2030-01-01T00:00:00Z',
    });
    await expectLater(backend.loadTenants(), throwsA(isA<ApiFailure>()));
    expect(backend.paths, ['/me', '/auth/refresh']);
    expect(expired, true);
    expect(backend.session, isNull);
    expect(await backend.store.read(key: 'refresh'), isNull);
  });
  test(
    'only acknowledges the uploaded prefix of an oversized transaction',
    () async {
      final db = QueueDatabase(), backend = RecordingBackend();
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
      expect(backend.batches.map((b) => b.length), [500, 1]);
      expect(
        backend.batches.expand((b) => b).any((op) => op.containsKey('data')),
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
