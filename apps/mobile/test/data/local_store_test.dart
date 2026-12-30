import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:clinks_mobile/data/agenda/visits.dart';
import 'package:clinks_mobile/data/agenda/workspace_visits.dart';
import 'package:clinks_mobile/data/capture/capture_repository.dart';
import 'package:clinks_mobile/data/care/local_care.dart';
import 'package:clinks_mobile/data/local/record_source.dart';
import 'package:clinks_mobile/data/local/schema.g.dart';
import 'package:clinks_mobile/data/local/store.dart';
import 'package:clinks_mobile/data/local/workspace_writes.dart';
import 'package:clinks_mobile/data/notifications/notices.dart';
import 'package:clinks_mobile/data/sync/local_outbox.dart';
import 'package:clinks_mobile/data/sync/sqlite_queue.dart';
import 'package:clinks_mobile/data/tasks/local_tasks.dart';
import 'package:clinks_mobile/data/time/local_time.dart';
import 'package:clinks_mobile/data/time/time_sheet.dart';
import 'package:clinks_mobile/domain/agenda/agenda.dart';
import 'package:clinks_mobile/domain/capture/capture.dart';
import 'package:clinks_mobile/domain/capture/contact_card.dart';
import 'package:clinks_mobile/domain/capture/swiss_bill.dart';
import 'package:clinks_mobile/domain/care/clinical_access.dart';
import 'package:clinks_mobile/domain/care/vitals.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

import '../support/workspace.dart';

void main() {
  late PowerSyncDatabase db;
  late WorkspaceStore store;
  late bool active;
  void guard() {
    if (!active) throw StateError('changed');
  }

  setUp(() async {
    active = true;
    final root = await Directory.systemTemp.createTemp('clinks-records-');
    addTearDown(() => root.delete(recursive: true));
    db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${root.path}/records.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    addTearDown(db.close);
    store = WorkspaceStore(WorkspaceWrites(), db, accessFor(), guard);
  });

  WorkspaceStore scannerStore(String tenant) => WorkspaceStore(
    WorkspaceWrites(),
    db,
    accessFor(
      id: tenant,
      modules: ['finance'],
      permissions: [
        'finance.read',
        'finance.write',
        'documents.write',
        'contacts.write',
      ],
    ),
    guard,
  );

  test('each personal feed filters both tenant and user and projects only selected columns', () async {
    final otherTenant = scannerStore('b');
    for (final source in [...timeSources, noticeSource]) {
      await otherTenant.insert(source.name, {'user_id': 'u'});
      await store.insert(source.name, {'user_id': 'other'});
      final marker = source.columns.firstWhere((field) => field != 'id');
      await store.insert(source.name, {
        'user_id': 'u',
        marker: marker == 'year' ? 2027 : 'selected',
      });
      final rows = await store.observe(source).first;
      expect(rows, hasLength(1), reason: source.name);
      expect(
        rows.single[marker],
        marker == 'year' ? 2027 : 'selected',
        reason: source.name,
      );
      expect(rows.single.keys, unorderedEquals(source.columns));
      expect(rows.single, isNot(contains('user_id')));
    }
  });

  test('invalid field and sort names are rejected before subscribing', () {
    for (final source in const [
      RecordSource('missing', ['id']),
      RecordSource('tasks', []),
      RecordSource('tasks', ['*']),
      RecordSource('tasks', ['unknown']),
      RecordSource('parties', ['id'], order: [ColumnOrder('unknown')]),
      RecordSource('parties', ['id'], own: true),
    ]) {
      expect(() => store.observe(source), throwsArgumentError);
    }
    expect(() => store.observe(noticeSource, visit: 'v'), throwsArgumentError);
  });

  Future<void> seedVisit() => db.execute(
    "INSERT INTO appointments (id,tenant_id,party_id,assignee_id,kind,status,revision,starts_at,ends_at,title) VALUES ('v','a','p','u','spitex','planned',2,'2026-09-02T08:00:00Z','2026-09-02T09:00:00Z','Test')",
  );

  test(
    'a stale completion never closes a visit reassigned since it was displayed',
    () async {
      await seedVisit();
      final planner = WorkspaceStore(
        WorkspaceWrites(),
        db,
        accessFor(
          permissions: ['spitex.read', 'spitex.write', 'calendar.write'],
        ),
        guard,
      );
      final actions = WorkspaceVisits(
        planner,
        (_, {body}) async => fail('Completion is local'),
        guard,
      );
      final shown = await requireVisit(planner, 'v');
      await db.execute(
        "UPDATE appointments SET assignee_id='other', revision=3 WHERE id='v'",
      );
      await expectLater(
        actions.complete(shown),
        throwsA(isA<VisitUnavailable>()),
      );
      final current = await requireVisit(planner, 'v');
      expect(current.status, 'planned');
      await actions.complete(current);
      expect((await requireVisit(planner, 'v')).done, isTrue);
    },
  );

  test(
    'a note can only be filed against a visit in the dictated area',
    () async {
      await seedVisit();
      final planner = WorkspaceStore(
        WorkspaceWrites(),
        db,
        accessFor(
          modules: ['spitex', 'physio'],
          permissions: [
            'spitex.read',
            'physio.read',
            'spitex.write',
            'physio.write',
          ],
        ),
        guard,
      );
      final clinical = LocalCare(
        planner,
        planner,
        now: () => DateTime(2026, 9, 2),
      );
      await expectLater(
        clinical.note(ClinicalArea.physio, 'p', 'v', 'Test'),
        throwsA(isA<VisitUnavailable>()),
      );
      expect(await db.getAll('SELECT id FROM physio_notes'), isEmpty);
      await clinical.note(ClinicalArea.spitex, 'p', 'v', 'Test');
      final saved = await db.get('SELECT subjective,date FROM spitex_notes');
      expect(saved['subjective'], 'Test');
      expect(saved['date'], '2026-09-02');
    },
  );

  test('own-visit measurements recheck assignment and patient in the local transaction', () async {
    await seedVisit();
    final care = LocalCare(store, store);
    await care.measure('p', 'v', VitalMeasurements({VitalField.pulse: 72}));
    await db.execute(
      "UPDATE appointments SET assignee_id='other' WHERE id='v'",
    );
    await expectLater(
      care.measure('p', 'v', VitalMeasurements({VitalField.pulse: 74})),
      throwsA(isA<StateError>()),
    );
    await db.execute(
      "UPDATE appointments SET assignee_id='u',party_id='changed' WHERE id='v'",
    );
    await expectLater(
      care.measure('p', 'v', VitalMeasurements({VitalField.pulse: 76})),
      throwsA(isA<StateError>()),
    );
    await expectLater(
      care.measure('p', null, VitalMeasurements({VitalField.pulse: 77})),
      throwsA(isA<StateError>()),
    );
    expect(
      (await db.getAll('SELECT pulse FROM vital_signs')).single['pulse'],
      72,
    );
  });

  test(
    'a service cannot be queued for a cancelled or repurposed visit',
    () async {
      await seedVisit();
      final care = LocalCare(store, store);
      const service = (
        party: 'p',
        visit: 'v',
        item: (category: 'b', activity: 'A'),
        minutes: 15,
        extra: false,
      );
      await db.execute(
        "UPDATE appointments SET status='cancelled' WHERE id='v'",
      );
      await expectLater(care.record(service), throwsA(isA<StateError>()));
      await db.execute(
        "UPDATE appointments SET status='planned',kind='physio' WHERE id='v'",
      );
      await expectLater(care.record(service), throwsA(isA<StateError>()));
      expect(await db.getAll('SELECT id FROM visit_services'), isEmpty);
    },
  );

  test('an offline completion is final only for a report reminder', () async {
    final tasks = LocalTasks(
      WorkspaceStore(
        WorkspaceWrites(),
        db,
        accessFor(
          permissions: [
            'spitex.read',
            'calendar.read',
            'planner.write',
            'planner.read',
          ],
        ),
        guard,
      ),
    );
    for (final id in ['normal', 'report']) {
      await db.execute(
        "INSERT INTO tasks (id,tenant_id,title,status,report_visit_id,report_recipient_id) VALUES (?, 'a', ?, 'todo', ?, ?)",
        [id, id, id == 'report' ? 'visit' : null, id == 'report' ? 'u' : null],
      );
      await tasks.complete(id, true);
      expect(
        (await db.get('SELECT status FROM tasks WHERE id=?', [id]))['status'],
        'done',
      );
      await tasks.complete(id, false);
      expect(
        (await db.get('SELECT status FROM tasks WHERE id=?', [id]))['status'],
        id == 'normal' ? 'todo' : 'done',
      );
    }
  });

  test(
    'two concurrent submissions create just one local row for the same week',
    () async {
      final time = LocalTime(store);
      await Future.wait([time.submit('2026-01-12'), time.submit('2026-01-12')]);
      final rows = await db.getAll('SELECT * FROM work_time_weeks');
      expect(rows, hasLength(1));
      expect(rows.single['user_id'], store.grant.user);
      expect(rows.single['status'], 'submitted');
    },
  );

  test(
    'closing the workspace rolls back all rows and the sync batch together',
    () async {
      final entered = Completer<void>(), finish = Completer<void>();
      final saving = store.write((rows) async {
        await rows.insert('tasks', {'title': 'first'});
        entered.complete();
        await finish.future;
        await rows.insert('tasks', {'title': 'second'});
      });
      await entered.future;
      active = false;
      finish.complete();
      await expectLater(saving, throwsStateError);
      expect(await db.getAll('SELECT id FROM tasks'), isEmpty);
      expect(await db.getNextCrudTransaction(), isNull);
      await expectLater(
        store.insert('tasks', {'title': 'late'}),
        throwsStateError,
      );
    },
  );

  test(
    'a scanner write rechecks every output before inserting a document',
    () async {
      final writer = CaptureRepository(store);
      final receipt = DocumentCapture('Receipt', [1, 2]);
      await expectLater(writer.save(receipt), throwsStateError);
      await expectLater(
        writer.save(
          ExpenseCapture.receipt(receipt: receipt, amount: 200, vendor: 'M'),
        ),
        throwsStateError,
      );
      expect(await db.getAll('select * from documents'), isEmpty);
      expect(await db.getAll('select * from expenses'), isEmpty);
      await CaptureRepository(scannerStore('a')).save(receipt);
      expect((await db.get('select * from documents'))['name'], 'Receipt.pdf');
    },
  );

  test('a scanned contact is one tenant-scoped change including all communication channels', () async {
    await CaptureRepository(scannerStore('a')).save(
      const ContactCapture(ContactCard('A Moser', 'a@example.test', '1234567')),
    );
    final party = await db.get('SELECT id,tenant_id FROM parties');
    final person = await db.get('SELECT * FROM party_people');
    expect(person['party_id'], party['id']);
    expect(person['id'], party['id']);
    expect(person['first_name'], 'A');
    expect(person['last_name'], 'Moser');
    final points = await db.getAll('SELECT * FROM party_contact_points');
    expect(
      points.map((p) => p['channel']),
      unorderedEquals(['email', 'phone']),
    );
    for (final row in [party, person, ...points]) {
      expect(row['tenant_id'], store.grant.tenant.id);
    }
    expect((await db.getNextCrudTransaction())!.crud, hasLength(4));
  });

  test('reference checks distinguish a complete reference from a prefix and never leave an extra receipt', () async {
    final capture = CaptureRepository(
      scannerStore('a'),
      now: () => DateTime(2026, 3, 4),
    );
    Future<void> scan(String reference) => capture.save(
      ExpenseCapture.bill(
        original: DocumentCapture('Test', [1, 2]),
        code: SwissBill('CH', 'Shop', reference, '10.00', 'CHF', 'Test'),
        vendor: 'Shop',
        amount: 1000,
      ),
    );
    await scan('RF1234');
    await scan('RF12');
    await expectLater(scan('RF12'), throwsFormatException);
    expect(await db.getAll('SELECT * FROM documents'), hasLength(2));
    expect(
      await db.getAll(
        "SELECT * FROM expenses e JOIN documents d ON d.id=e.receipt_id WHERE e.date='2026-03-04'",
      ),
      hasLength(2),
    );
    final linked = await db.getAll(
      'select e.id,d.targets from documents d join expenses e on e.receipt_id=d.id',
    );
    for (final entry in linked) {
      expect(jsonDecode(entry['targets'] as String), [
        {'kind': 'expense', 'id': entry['id']},
      ]);
    }
    final other = scannerStore('b');
    await CaptureRepository(other).save(
      ExpenseCapture.bill(
        code: const SwissBill('CH', 'Shop', 'RF12', '10.00', 'CHF', ''),
        vendor: 'Shop',
        amount: 1000,
      ),
    );
    expect(
      await db.getAll("SELECT * FROM expenses WHERE tenant_id='b'"),
      hasLength(1),
    );
  });

  test(
    'a late response cannot acknowledge a queue after a workspace switch',
    () async {
      final queue = SqliteQueue(WorkspaceWrites(), db, guard);
      await queue.addAudit({'entries': <Object>[]});
      final outbox = LocalOutbox(queue, (path, {body}) async {
        active = false;
      }, () => false);
      await outbox.flush();
      expect(await db.getAll('SELECT * FROM pending_actions'), hasLength(1));
      await expectLater(queue.addAudit({}), throwsStateError);
    },
  );
}
