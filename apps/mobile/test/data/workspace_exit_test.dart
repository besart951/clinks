import 'dart:async';
import 'dart:io';

import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/data/local/schema.g.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:clinks_mobile/data/workspace/lease.dart';
import 'package:clinks_mobile/data/workspace/repository.dart';
import 'package:clinks_mobile/domain/sync/pending_changes.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

import '../support/workspace.dart';

class _Requests implements Transport {
  final paths = <String>[];
  @override
  Future<Object?> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  }) async {
    paths.add(path);
    return null;
  }
}

void main() {
  const key = 'workspace.v1.${MobileBackend.api}';
  late MobileBackend backend;
  late WorkspaceRepository repo;
  late Map<String, String?> secrets;
  late _Requests requests;
  setUp(() async {
    final dir = await Directory.systemTemp.createTemp('clinks-exit-');
    addTearDown(() => dir.delete(recursive: true));
    final db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${dir.path}/exit.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    secrets = {'refresh': 'r', key: encodeLease(accessFor())};
    requests = _Requests();
    backend = MobileBackend(
      'de-CH',
      accessMessage: 'changed',
      transport: requests,
      secrets: (name) => SecretSlot(
        () async => secrets[name],
        (value) async => secrets[name] = value,
      ),
      openDatabase: (_, _) async => db,
    );
    addTearDown(backend.close);
    expect(await backend.restoreOffline(), isTrue);
    repo = backend.workspace! as WorkspaceRepository;
    expect(await backend.hasPending(), isFalse);
  });

  for (final action in ['logout', 'leave', 'open']) {
    test(
      '$action keeps a change that arrived after the screen checked the queue',
      () async {
        if (action == 'leave') {
          await repo.outbox.accessFile('p', 'client');
        } else {
          await repo.store.insert('tasks', {'title': 'late'});
        }
        final exit = switch (action) {
          'logout' => backend.logout(),
          'leave' => backend.leave(),
          _ => backend.open(accessFor(id: 'b').tenant),
        };
        await expectLater(exit, throwsA(isA<PendingChanges>()));
        expect(backend.workspace, same(repo));
        expect(await backend.hasPending(), isTrue);
        expect(requests.paths, isEmpty);
        expect(secrets['refresh'], 'r');
        expect(secrets[key], isNotNull);
        await repo.store.insert('tasks', {'title': 'still writable'});
      },
    );
  }

  test(
    'exit waits for an accepted write and rejects new work until it settles',
    () async {
      final started = Completer<void>(), finish = Completer<void>();
      final commit = repo.store.write((tx) async {
        started.complete();
        await finish.future;
        await tx.insert('tasks', {'title': 'in flight'});
      });
      await started.future;
      final exit = expectLater(backend.leave(), throwsA(isA<PendingChanges>()));
      final audit = expectLater(
        repo.outbox.accessFile('p', 'client'),
        throwsA(isA<PendingChanges>()),
      );
      finish.complete();
      await Future.wait([commit, exit, audit]);
      expect(await backend.hasPending(), isTrue);
      expect(await repo.db.getAll('SELECT id FROM pending_actions'), isEmpty);
      await repo.outbox.accessFile('p', 'client');
      expect(
        await repo.db.getAll('SELECT id FROM pending_actions'),
        hasLength(1),
      );
    },
  );

  test('a drained queue permits logout and clears the offline lease', () async {
    await backend.logout();
    expect(requests.paths, ['/auth/sign-out']);
    expect(backend.workspace, isNull);
    expect(repo.guard, throwsStateError);
    expect(secrets['refresh'], isNull);
    expect(secrets[key], isNull);
  });
}
