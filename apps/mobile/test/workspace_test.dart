import 'dart:async';
import 'dart:io';

import 'package:clinks_mobile/data/local/schema.g.dart';
import 'package:clinks_mobile/data/local/workspace_writes.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/sync/local_outbox.dart';
import 'package:clinks_mobile/data/sync/sqlite_queue.dart';
import 'package:clinks_mobile/data/sync/sync_connector.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:clinks_mobile/data/workspace/active.dart';
import 'package:clinks_mobile/data/workspace/cache_key.dart';
import 'package:clinks_mobile/data/workspace/repository.dart';
import 'package:clinks_mobile/data/workspace/snapshot.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

import 'support/workspace.dart';

class RejectOnce implements Transport {
  bool reject = true;
  @override
  Future<dynamic> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  }) async {
    expect(path, '/sync/write');
    if (reject) throw ApiFailure('rejected', 409);
    return null;
  }
}

void main() {
  test('manual retry waits for a running outbox and drains batches without resending failures', () async {
    final root = await Directory.systemTemp.createTemp('clinks-outbox-');
    addTearDown(() => root.delete(recursive: true));
    final db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${root.path}/outbox.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    addTearDown(db.close);
    final calls = <String>[];
    final started = Completer<void>(), resume = Completer<void>();
    final outbox = LocalOutbox(SqliteQueue(WorkspaceWrites(), db, () {}), (
      path, {
      body,
    }) async {
      if (!started.isCompleted) {
        started.complete();
        await resume.future;
      }
      calls.add(path);
    }, () => false);
    for (int i = 0; i < 52; i++) {
      await db.execute(
        "insert into pending_actions (id,kind,payload,failure) values (?,?,?,?)",
        [
          i.toString(),
          i == 51 ? 'sync' : 'audit',
          '{}',
          i == 51 ? 'rejected' : null,
        ],
      );
    }
    final background = outbox.flush();
    await started.future;
    final retry = outbox.flush(retry: '51');
    resume.complete();
    await Future.wait([background, retry]);
    expect(calls.where((p) => p == '/parties/opened'), hasLength(51));
    expect(calls.last, '/sync/write');
    expect(await pendingChanges(db), false);
  });

  test('permanent rejections can be retried or discarded without deleting audit events', () async {
    final root = await Directory.systemTemp.createTemp('clinks-queue-');
    addTearDown(() => root.delete(recursive: true));
    final db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${root.path}/workspace.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    final transport = RejectOnce();
    final client = TestWorkspace(db, transport: transport);
    final connector = WorkspaceConnector(
      writes: WorkspaceWrites(),
      endpoint: 'https://sync.example.test',
      token: () async => 'test',
      send: client.authorized,
      valid: () => client.accessValid,
    );
    addTearDown(client.close);
    final repo = WorkspaceRepository(client);
    for (final retry in [true, false]) {
      transport.reject = true;
      await repo.tasks.addTask('Kontrolle', null, 'u');
      await connector.uploadData(db);
      expect(await db.getNextCrudTransaction(), isNull);
      final failed = await db.get('select * from pending_actions');
      expect(failed['failure'], 'rejected');
      expect(failed['kind'], 'sync');
      if (retry) {
        transport.reject = false;
        await repo.outbox.flush(retry: failed['id'] as String);
      } else {
        await repo.outbox.discardRejected(failed['id'] as String);
      }
      expect(await pendingChanges(client.database), false);
    }
    await db.execute(
      "insert into pending_actions (id,kind,payload,failure) values ('a','audit','{}','refused')",
    );
    await repo.outbox.discardRejected('a');
    expect(await pendingChanges(client.database), true);
  });

  test('leases expire exactly at 24 hours, reject clock rollback, separate tenants and permission changes', () {
    final a = accessFor();
    expect(a.valid(a.checked.add(const Duration(hours: 24))), isFalse);
    expect(
      a.valid(a.checked.add(const Duration(hours: 23, minutes: 59))),
      isTrue,
    );
    expect(a.valid(a.checked.subtract(const Duration(seconds: 1))), isFalse);
    expect(a.can('spitex.read'), false);
    expect(a.can('spitex.own.read'), true);
    expect(a.can('finance.read'), false);
    expect(a.scope('one'), isNot(accessFor(id: 'b').scope('one')));
    expect(a.scope('one'), isNot(accessFor(permissions: []).scope('one')));
  });
  test(
    'encrypted offline changes survive reopening and keep one running shift',
    () async {
      final root = await Directory.systemTemp.createTemp('clinks-offline-');
      addTearDown(() => root.delete(recursive: true));
      final path = '${root.path}/test.db';
      Future<PowerSyncDatabase> connect() async {
        final db = PowerSyncDatabase(
          schema: workspaceSchema,
          path: path,
          encryption: const EncryptionOptions(key: 'test only 24806'),
        );
        await db.initialize();
        return db;
      }

      final client = TestWorkspace(await connect());
      final repo = WorkspaceRepository(client);
      for (final action in [
        () => repo.store.insert('tasks', {'tenant_id': 'foreign'}),
        () => repo.store.update('tasks', 'id', {'tenant_id': 'foreign'}),
        () => repo.store.insert('unknown', {'title': 'x'}),
      ]) {
        await expectLater(action(), throwsArgumentError);
      }
      await repo.tasks.addTask('Kontrollbesuch', null, 'u');
      final d = DateTime(2026, 10, 1, 8);
      await repo.time.clockChange(
        'work',
        d,
        location: (lat: 47.136812, lng: 7.246734, accuracyM: 14),
      );
      await repo.time.clockChange('work', d);
      await repo.time.clockChange(
        'break',
        d.add(const Duration(hours: 1)),
        location: (lat: 47.141234, lng: 7.250987, accuracyM: 19),
      );
      final rows = await repo.watch().first.timeout(
        const Duration(seconds: 10),
      );
      expect(rows['work_time_blocks'], hasLength(2));
      expect(
        rows['work_time_blocks']!.first.keys,
        unorderedEquals([
          'date',
          'kind',
          'starts_at',
          'ends_at',
          'start_lat',
          'start_lng',
          'start_accuracy_m',
          'end_lat',
          'end_lng',
          'end_accuracy_m',
        ]),
      );
      final snapshot = WorkspaceSnapshot(repo.grant, rows);
      final workBlock = snapshot.time.blocks.firstWhere(
        (b) => b.kind == 'work',
      );
      expect(
        workBlock.startLocation,
        (lat: 47.136812, lng: 7.246734, accuracyM: 14),
      );
      expect(
        workBlock.endLocation,
        (lat: 47.141234, lng: 7.250987, accuracyM: 19),
      );
      expect(snapshot.time.minutes(d, now: DateTime.now()), 60);
      expect(
        snapshot.tasks.where((task) => task.mine).single.title,
        'Kontrollbesuch',
      );
      expect(await pendingChanges(client.database), true);
      await client.close();
      expect(
        String.fromCharCodes(await File(path).readAsBytes()),
        isNot(contains('Kontrollbesuch')),
      );
      final reopened = TestWorkspace(await connect());
      expect(repo.guard, throwsStateError);
      expect(await pendingChanges(reopened.database), true);
      expect(
        (await WorkspaceRepository(
          reopened,
        ).watch().first)['tasks']!.single['title'],
        'Kontrollbesuch',
      );
      await reopened.close();
    },
  );
}
