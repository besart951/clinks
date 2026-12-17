import 'dart:async';
import 'dart:io';

import 'package:clinks_mobile/access.dart';
import 'package:clinks_mobile/backend.dart';
import 'package:clinks_mobile/data/chat_repository.dart';
import 'package:clinks_mobile/domain/phone_pairing.dart';
import 'package:clinks_mobile/domain/work_time.dart';
import 'package:clinks_mobile/features/chat_model.dart';
import 'package:clinks_mobile/schema.g.dart';
import 'package:clinks_mobile/workspace.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart' hide uuid;

import 'time_cases.g.dart';
import 'workspace_test.dart' show accessFor;

class Keys implements SigningKeys {
  final removed = <String>[];
  @override
  Future<String> create(String alias, String prompt) async => 'public';
  @override
  Future<String> prove(String alias, String text, String prompt) async =>
      '$alias:$text';
  @override
  Future<void> remove(String alias) async {
    removed.add(alias);
  }
}

class Phone implements PhoneApi {
  bool unavailable = false;
  final confirmations = <String>[];
  final decisions = <String>[];
  @override
  Future<({String id, List<String> codes})> stage(
    String token,
    String publicKey,
    String proof,
  ) async {
    if (unavailable) throw TimeoutException('stage');
    return (id: 'attempt', codes: ['private']);
  }

  @override
  Future<void> confirm(String id, String proof) async {
    confirmations.add(proof);
    if (confirmations.length == 1) throw TimeoutException('after commit');
  }

  @override
  Future<void> answer(String nonce, String answer, String proof) async {
    decisions.add(proof);
  }
}

void main() {
  group('phone', () {
    final qr = 'clinks:pair:${'a' * 43}';
    late Keys keys;
    late Phone api;
    String? saved;
    bool full = false;
    PhonePairing service() => PhonePairing(
      keys: keys,
      api: api,
      newAlias: () => 'alias',
      read: () async => saved,
      save: (value) async {
        if (full) throw StateError('full');
        saved = value;
      },
    );
    setUp(() {
      keys = Keys();
      api = Phone();
      saved = null;
      full = false;
    });
    test(
      'interrupted scan never activates and discards the unused key',
      () async {
        api.unavailable = true;
        await expectLater(
          service().begin(qr, ''),
          throwsA(isA<TimeoutException>()),
        );
        expect(keys.removed, ['alias']);
        expect(api.confirmations, isEmpty);
        expect(saved, isNull);
      },
    );
    test('requires durable storage before confirmation', () async {
      final stage = await service().begin(qr, '');
      expect(saved, isNull);
      full = true;
      await expectLater(service().activate(stage, ''), throwsStateError);
      expect(api.confirmations, isEmpty);
    });
    test(
      'lost confirmation response can be resumed and signed after restart',
      () async {
        final stage = await service().begin(qr, '');
        expect(stage.codes, ['private']);
        await expectLater(
          service().activate(stage, ''),
          throwsA(isA<TimeoutException>()),
        );
        expect(saved, isNot(contains('private')));
        final retry = (await service().pending())!;
        expect(retry.codes, isEmpty);
        await service().answer('nonce', '07', '');
        expect(api.decisions, ['alias:clinks.login.nonce.07']);
        await service().activate(retry, '');
        expect(api.confirmations, [
          'alias:clinks.confirm.attempt',
          'alias:clinks.confirm.attempt',
        ]);
        expect(await service().pending(), isNull);
        expect(saved, 'alias');
      },
    );
  });
  test('offline daily targets match the TypeScript domain', () {
    for (final row in targetCases) {
      final schedule = (row['targets'] as List).map(
        (t) => (
          from: t['validFrom'] as String,
          weekly: t['weeklyTargetMinutes'] as int,
        ),
      );
      expect(
        dailyTarget(
          DateTime.parse(row['date'] as String),
          schedule,
          off: row['off'] as bool,
        ),
        row['expected'],
        reason: row.toString(),
      );
    }
  });
  test('chat scopes direct, visit and team requests and reuses a draft id after timeout', () async {
    final calls = <Uri>[];
    final ids = <String>[];
    final repo = RemoteChat((path, {RowData? body}) async {
      if (body != null) {
        ids.add(body['id']);
        if (ids.length == 1) throw TimeoutException('response');
        return [];
      }
      calls.add(Uri.parse(path));
      return [
        {
          'id': 'one',
          'body': 'text',
          'createdAt': '2026-11-01T00:00:00Z',
          'authorId': 'one',
          'author': 'Tester',
          'read': false,
        },
      ];
    }, () {});
    final model = ChatModel(repo, null);
    addTearDown(model.dispose);
    await model.load();
    expect(calls.last.queryParameters, {'channel': 'team'});
    await model.select('peer');
    expect(calls.last.queryParameters, {
      'channel': 'direct',
      'recipientId': 'peer',
    });
    expect(await model.load(text: 'hello'), false);
    expect(await model.load(text: 'hello'), true);
    expect(ids[0], ids[1]);
    await model.load(text: 'hello');
    expect(ids[1], isNot(ids[2]));
    await model.load(older: true);
    expect(calls.last.queryParameters['beforeId'], 'one');
    await repo.messages((visit: 'visit', recipient: null), null);
    expect(calls.last.queryParameters, {
      'channel': 'visit',
      'appointmentId': 'visit',
    });
  });
  test('updates just the changed projection, and streams a single visit and patient', () async {
    final root = await Directory.systemTemp.createTemp('clinks-streams-');
    addTearDown(() => root.delete(recursive: true));
    final db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${root.path}/workspace.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    final backend = MobileBackend('de-CH')
      ..database = db
      ..access = accessFor();
    addTearDown(backend.close);
    final repo = WorkspaceRepository(backend);
    final stream = StreamIterator(repo.watch());
    addTearDown(stream.cancel);
    expect(await stream.moveNext(), true);
    final original = stream.current;
    expect(original.containsKey('vital_signs'), false);
    await repo.tasks.addTask('Task', null, 'u');
    expect(await stream.moveNext(), true);
    expect(stream.current['tasks']!.single['title'], 'Task');
    expect(
      identical(original['appointments'], stream.current['appointments']),
      true,
    );
    await repo.store.insert('work_time_days', {
      'user_id': 'u',
      'date': '2026-04-02',
      'kind': 'off',
    });
    expect(await stream.moveNext(), true);
    final vm = WorkspaceModel(repo)..data = stream.current;
    expect(vm.target(DateTime(2026, 4, 2)), 0);
    final care = repo.care;
    final records = StreamIterator(
      care.records('visit_services', 'p', visit: 'v'),
    );
    addTearDown(records.cancel);
    expect(await records.moveNext(), true);
    expect(records.current, isEmpty);
    await repo.store.insert('care_orders', {
      'party_id': 'p',
      'valid_from': '2026-01-01',
      'valid_until': '2026-12-31',
      'items': '[{"category":"b","activity":"Kontrolle"}]',
    });
    expect(await care.prescribed('p', '2025-01-01'), isEmpty);
    final item = (await care.prescribed('p', '2026-01-02')).single;
    for (final v in ['other', 'v']) {
      await care.record((
        party: 'p',
        visit: v,
        item: item,
        minutes: 10,
        extra: v != 'v',
      ));
    }
    do {
      expect(await records.moveNext(), true);
    } while (records.current.isEmpty);
    expect(records.current.single['outside_order'], 0);
    expect(records.current.single['appointment_id'], 'v');
    final vitals = StreamIterator(care.vitals('p'));
    addTearDown(vitals.cancel);
    expect(await vitals.moveNext(), true);
    await care.measure('other', null, {'pulse': 71});
    await care.measure('p', 'v', {'pulse': 74});
    do {
      expect(await vitals.moveNext(), true);
    } while (vitals.current['vital_signs']!.isEmpty);
    expect(vitals.current['vital_signs']!.single['pulse'], 74);
    vm.dispose();
  }, timeout: const Timeout(Duration(seconds: 12)));
}
