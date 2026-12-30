import 'dart:io';

import 'package:clinks_mobile/data/local/schema.g.dart';
import 'package:clinks_mobile/data/workspace/repository.dart';
import 'package:clinks_mobile/domain/care/clinical_access.dart';
import 'package:clinks_mobile/domain/care/vitals.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:powersync/powersync.dart';

import '../support/workspace.dart';

void main() {
  late PowerSyncDatabase db;
  late WorkspaceRepository repo;
  setUp(() async {
    final dir = await Directory.systemTemp.createTemp('clinks-recipient-');
    addTearDown(() => dir.delete(recursive: true));
    db = PowerSyncDatabase(
      schema: workspaceSchema,
      path: '${dir.path}/local.db',
      encryption: const EncryptionOptions(key: 'test only'),
    );
    await db.initialize();
    addTearDown(db.close);
    repo = WorkspaceRepository(
      TestWorkspace(
        db,
        grant: accessFor(
          permissions: [
            'contacts.read',
            'contacts.write',
            'spitex.read',
            'spitex.write',
            'planner.write',
          ],
        ),
      ),
    );
  });

  test('marking a notification as read is restricted to its recipient and idempotent', () async {
    for (final user in ['u', 'other']) {
      await repo.store.insert('notifications', {
        'user_id': user,
        'is_read': 0,
      }, id: user);
    }
    await repo.markRead('other');
    expect(
      (await db.get(
        "SELECT is_read FROM notifications WHERE id='other'",
      ))['is_read'],
      0,
    );
    await repo.markRead('u');
    expect(
      (await db.get(
        "SELECT is_read FROM notifications WHERE id='u'",
      ))['is_read'],
      1,
    );
    final edits = await repo.pendingWrites();
    await repo.markRead('u');
    await repo.markRead('missing');
    expect(await repo.pendingWrites(), edits);
  });

  test(
    'a comment cannot follow an archived contact or cross into a care file',
    () async {
      await repo.store.insert('parties', {
        'display_name': 'Test',
        'archived': 0,
      }, id: 'p');
      await repo.comment('p', 'first');
      await repo.store.insert('party_roles', {
        'party_id': 'p',
        'role': 'client',
      }, id: 'client');
      await expectLater(repo.comment('p', 'clinical'), throwsStateError);
      await repo.care.note(ClinicalArea.spitex, 'p', null, 'note');
      await repo.store.update('parties', 'p', {'archived': 1});
      await expectLater(repo.comment('p', 'archived'), throwsStateError);
      await expectLater(
        repo.care.note(ClinicalArea.spitex, 'p', null, 'after'),
        throwsStateError,
      );
      await expectLater(
        repo.tasks.addTask('after', null, null, party: 'p'),
        throwsStateError,
      );
      expect(await db.getAll("SELECT body FROM contact_comments"), [
        {'body': 'first'},
      ]);
      expect(await db.getAll("SELECT subjective FROM spitex_notes"), [
        {'subjective': 'note'},
      ]);
      expect(await db.getAll("SELECT id FROM tasks"), isEmpty);
    },
  );

  test(
    'a role in another tenant cannot authorize an unattached clinical note',
    () async {
      await repo.store.insert('parties', {
        'display_name': 'Test',
        'archived': 0,
      }, id: 'p');
      await db.execute(
        "INSERT INTO party_roles(id,tenant_id,party_id,role) VALUES ('client','b','p','client')",
      );
      await expectLater(
        repo.care.note(ClinicalArea.spitex, 'p', null, 'wrong'),
        throwsStateError,
      );
      await expectLater(
        repo.care.measure('p', null, VitalMeasurements({VitalField.pulse: 70})),
        throwsStateError,
      );
      await repo.comment('p', 'contact');
      final unprivileged = WorkspaceRepository(TestWorkspace(db));
      await expectLater(unprivileged.comment('p', 'wrong'), throwsStateError);
      await expectLater(repo.comment('missing', 'wrong'), throwsStateError);
      expect(await db.getAll("SELECT body FROM contact_comments"), [
        {'body': 'contact'},
      ]);
    },
  );
}
