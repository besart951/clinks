import 'dart:async';
import 'dart:io';

import 'package:clinks_mobile/data/chat/remote_chat.dart';
import 'package:clinks_mobile/data/local/schema.g.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/secrets/secret_slot.dart';
import 'package:clinks_mobile/data/session/stored_pairing.dart';
import 'package:clinks_mobile/data/workspace/repository.dart';
import 'package:clinks_mobile/data/workspace/snapshot.dart';
import 'package:clinks_mobile/domain/care/records.dart';
import 'package:clinks_mobile/domain/care/vitals.dart';
import 'package:clinks_mobile/domain/chat/conversation.dart';
import 'package:clinks_mobile/domain/session/phone_pairing.dart';
import 'package:clinks_mobile/domain/time/work_time.dart';
import 'package:clinks_mobile/features/chat/chat_model.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart' hide uuid;

import 'support/workspace.dart';
import 'time_cases.g.dart';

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
      store: StoredPairing(
        SecretSlot(() async => saved, (value) async {
          if (full) throw StateError('full');
          saved = value;
        }),
      ),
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
      expect(
        dailyTarget(DateTime.parse(row.date), row.targets, off: row.off),
        row.expected,
        reason: row.toString(),
      );
    }
  });
  test('chat scopes direct, visit and team requests and reuses a draft id after timeout', () async {
    final calls = <Uri>[];
    final ids = <String>[];
    final repo = RemoteChat((path, {RowData? body}) async {
      if (body != null) {
        ids.add(body.id);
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
    await model.latest();
    expect(calls.last.queryParameters, {'channel': 'team'});
    await model.select('peer');
    expect(calls.last.queryParameters, {
      'channel': 'direct',
      'recipientId': 'peer',
    });
    expect(await model.send('hello'), false);
    expect(await model.send('hello'), true);
    expect(ids[0], ids[1]);
    await model.send('hello');
    expect(ids[1], isNot(ids[2]));
    await model.older();
    expect(calls.last.queryParameters['beforeId'], 'one');
    await repo.messages(const Conversation.handoff('visit'), null);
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
    final backend = TestWorkspace(
      db,
      grant: accessFor(
        permissions: [
          'spitex.read',
          'spitex.write',
          'planner.write',
          'time.track',
        ],
      ),
    );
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
    final snapshot = WorkspaceSnapshot(repo.grant, stream.current);
    expect(snapshot.time.target(DateTime(2026, 4, 2)), 0);
    final care = repo.care;
    final records = StreamIterator(
      care.records(RecordKind.services, 'p', visit: 'v'),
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
      await repo.store.insert('appointments', {
        'party_id': 'p',
        'kind': 'spitex',
        'status': 'planned',
        'title': 'Visit',
        'assignee_id': 'u',
        'starts_at': '2026-01-02T09:00:00Z',
        'ends_at': '2026-01-02T10:00:00Z',
      }, id: v);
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
    expect((records.current.single as RecordedService).extra, false);
    expect((records.current.single as RecordedService).visit, 'v');
    final vitals = StreamIterator(care.vitals('p'));
    addTearDown(vitals.cancel);
    expect(await vitals.moveNext(), true);
    await repo.store.insert('parties', {
      'display_name': 'Other',
      'archived': 0,
    }, id: 'other');
    await repo.store.insert('party_roles', {
      'party_id': 'other',
      'role': 'client',
    });
    await care.measure(
      'other',
      null,
      VitalMeasurements({VitalField.pulse: 71}),
    );
    await care.measure('p', 'v', VitalMeasurements({VitalField.pulse: 74}));
    do {
      expect(await vitals.moveNext(), true);
    } while (vitals.current.isEmpty);
    expect(vitals.current.single.readings.single.value, 74);
  }, timeout: const Timeout(Duration(seconds: 12)));
}
