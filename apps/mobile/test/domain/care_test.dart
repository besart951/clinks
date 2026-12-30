import 'package:clinks_mobile/domain/agenda/agenda.dart';
import 'package:clinks_mobile/domain/care/clinical_access.dart';
import 'package:clinks_mobile/domain/care/records.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/workspace.dart';

void main() {
  test(
    'a booked treatment selects its own area even for a dual-role contact',
    () {
      final clinical = ClinicalAccess(
        accessFor(
          modules: ['spitex', 'physio'],
          permissions: ['spitex.read', 'physio.read'],
        ),
      );
      final person = (
        id: 'p',
        name: 'Alex',
        phone: '',
        address: '',
        visitOnly: false,
        archived: false,
        roles: {'client', 'patient'},
      );
      Visit booked(String kind) => (
        id: 'v',
        party: 'p',
        kind: kind,
        title: 'Session',
        status: 'planned',
        notes: '',
        location: '',
        assignee: 'u',
        revision: 1,
        start: DateTime(2026),
        end: DateTime(2026, 1, 1, 1),
      );
      expect(clinical.area(person, booked('physio')), ClinicalArea.physio);
      expect(clinical.area(person, booked('spitex')), ClinicalArea.spitex);
      expect(clinical.area(person, booked('general')), isNull);
      expect(clinical.area(person, null), ClinicalArea.spitex);
      final limited = ClinicalAccess(accessFor());
      expect(limited.area(person, booked('physio')), isNull);
    },
  );

  test(
    'medications start on the prescribed day and stop before the stopped date',
    () {
      final value = Medication(
        name: 'Test',
        from: '2026-04-02',
        stoppedOn: '2026-04-04',
        asNeeded: '',
        doses: const [],
      );
      expect(value.activeOn('2026-04-01'), false);
      expect(value.activeOn('2026-04-02'), true);
      expect(value.activeOn('2026-04-03'), true);
      expect(value.activeOn('2026-04-04'), false);
    },
  );

  test(
    'prescribed and additional services have different input requirements',
    () {
      final draft = ServiceDraft()..minutes = 600;
      expect(draft.valid, false);
      expect(() => draft.value('p', 'v'), throwsFormatException);
      draft.activity = '  Pflege  ';
      expect(draft.value('p', 'v').extra, true);
      expect(draft.value('p', 'v').item.activity, 'Pflege');
      draft.ordered = (category: 'b', activity: 'Kontrolle');
      final service = draft.value('p', 'v');
      expect(service.extra, false);
      expect(service.item, draft.ordered);
      draft.minutes = 601;
      expect(draft.valid, false);
      draft.minutes = 0;
      expect(draft.valid, false);
    },
  );

  test('an own-visit role cannot take over an unassigned visit', () {
    final Visit visit = (
      id: 'v',
      party: 'p',
      title: '',
      kind: 'spitex',
      status: 'planned',
      location: '',
      notes: '',
      assignee: null,
      revision: 1,
      start: DateTime(2026, 4, 3, 10),
      end: DateTime(2026, 4, 3, 11),
    );
    final own = ClinicalAccess(
      accessFor(
        permissions: ['spitex.own.read', 'spitex.write', 'calendar.write'],
      ),
    );
    expect(own.area(null, visit), ClinicalArea.spitex);
    expect(own.canClaim(visit), false);
    expect(own.canComplete(visit), true);
    final planner = ClinicalAccess(
      accessFor(permissions: ['spitex.read', 'spitex.write', 'calendar.write']),
    );
    expect(planner.canClaim(visit), true);
    expect(
      ClinicalAccess(accessFor(permissions: ['calendar.write']))
          .canComplete(visit),
      false,
    );
  });
}
