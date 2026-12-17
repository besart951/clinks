import 'dart:io';

import 'package:clinks_mobile/access.dart';
import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/schema.g.dart';
import 'package:clinks_mobile/workspace.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

WorkspaceAccess accessFor({
  String id = 'a',
  List<String> permissions = const [
    'spitex.own.read',
    'planner.write',
    'time.track',
  ],
}) => WorkspaceAccess.restore({
  'tenant': {
    'id': id,
    'name': 'Stille Spitex Seeland',
    'industry': 'spitex',
    'enabledModules': ['spitex', 'planner'],
  },
  'user': 'u',
  'role': 'r',
  'admin': false,
  'permissions': permissions,
  'checked': DateTime.now().toUtc().toIso8601String(),
});

class RejectOnce extends MobileBackend {
  RejectOnce() : super('de-CH');
  bool reject = true;
  @override
  bool get offline => false;
  @override
  Future<PowerSyncCredentials?> fetchCredentials() async => null;
  @override
  Future<dynamic> request(String path, {RowData? body}) async {
    expect(path, '/sync/write');
    if (reject) throw ApiFailure('rejected', 409);
    return null;
  }
}

void main() {
  test('permanent rejections can be retried or discarded without deleting audit events', () async {
    final root = await Directory.systemTemp.createTemp('clinks-queue-');
    addTearDown(() => root.delete(recursive: true));
    final db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${root.path}/workspace.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    final client = RejectOnce()
      ..database = db
      ..access = accessFor();
    addTearDown(client.close);
    final repo = WorkspaceRepository(client);
    for (final retry in [true, false]) {
      client.reject = true;
      await repo.tasks.addTask('Kontrolle', null, 'u');
      await client.uploadData(db);
      expect(await db.getNextCrudTransaction(), isNull);
      final failed = await db.get('select * from pending_actions');
      expect(failed['failure'], 'rejected');
      expect(failed['kind'], 'sync');
      if (retry) {
        client.reject = false;
        await repo.outbox.flush(retry: failed['id'] as String);
      } else {
        await repo.outbox.discardRejected(failed['id'] as String);
      }
      expect(await client.hasPending(), false);
    }
    await db.execute(
      "insert into pending_actions (id,kind,payload,failure) values ('a','audit','{}','refused')",
    );
    await repo.outbox.discardRejected('a');
    expect(await client.hasPending(), true);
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

      final client = MobileBackend('de-CH')
        ..access = accessFor()
        ..database = await connect();
      final repo = WorkspaceRepository(client);
      await repo.tasks.addTask('Kontrollbesuch', null, 'u');
      final d = DateTime(2026, 10, 1, 8);
      await repo.time.clockChange('work', d);
      await repo.time.clockChange('work', d);
      await repo.time.clockChange('break', d.add(const Duration(hours: 1)));
      final rows = await repo.watch().first.timeout(
        const Duration(seconds: 10),
      );
      expect(rows['work_time_blocks'], hasLength(2));
      final vm = WorkspaceModel(repo)..data = rows;
      expect(vm.minutes(d), 60);
      expect(vm.mine.single['title'], 'Kontrollbesuch');
      expect(await client.hasPending(), true);
      await client.close();
      expect(
        String.fromCharCodes(await File(path).readAsBytes()),
        isNot(contains('Kontrollbesuch')),
      );
      client.database = await connect();
      expect(await client.hasPending(), true);
      expect(
        (await WorkspaceRepository(
          client,
        ).watch().first)['tasks']!.single['title'],
        'Kontrollbesuch',
      );
      await client.close();
    },
  );
}
