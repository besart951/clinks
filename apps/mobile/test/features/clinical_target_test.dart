import 'package:clinks_mobile/data/care/care_repository.dart';
import 'package:clinks_mobile/domain/agenda/agenda.dart';
import 'package:clinks_mobile/domain/care/clinical_access.dart';
import 'package:clinks_mobile/domain/care/records.dart';
import 'package:clinks_mobile/domain/contacts/directory.dart';
import 'package:clinks_mobile/domain/session/workspace_access.dart';
import 'package:clinks_mobile/features/care/care_context.dart';
import 'package:clinks_mobile/features/care/care_file_model.dart';
import 'package:clinks_mobile/features/dictation/voice_target.dart';
import 'package:clinks_mobile/features/shared/clinical_directory.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/workspace.dart';

Visit visit({
  String kind = 'physio',
  String assignee = 'u',
  String party = 'p',
}) => (
  id: 'v',
  kind: kind,
  party: party,
  assignee: assignee,
  title: 'Test',
  revision: 1,
  notes: '',
  location: '',
  status: 'planned',
  start: DateTime(2026, 4, 2, 9),
  end: DateTime(2026, 4, 2, 10),
);
Directory contacts({Set<String> roles = const {'patient', 'client'}}) =>
    Directory(
      {
        'p': (
          id: 'p',
          name: 'A',
          address: '',
          phone: '',
          roles: roles,
          visitOnly: false,
          archived: false,
        ),
      },
      [],
      hasRoles: true,
    );

class _Source extends ChangeNotifier implements CareContext {
  @override
  WorkspaceAccess grant = accessFor(
    modules: ['physio', 'spitex', 'planner'],
    permissions: [
      'physio.read',
      'physio.write',
      'spitex.read',
      'spitex.write',
      'contacts.read',
      'contacts.write',
      'planner.write',
    ],
  );
  @override
  Directory directory = contacts();
  @override
  Agenda agenda = Agenda([visit()], care: true);
  @override
  DateTime Function() get now => DateTime.now;
}

class _History implements CareHistory {
  final kinds = <RecordKind>[];
  @override
  Stream<List<CareRecord>> records(
    RecordKind kind,
    String party, {
    String? visit,
  }) {
    kinds.add(kind);
    return Stream.value([]);
  }

  @override
  Stream<List<VitalSample>> vitals(String party) => Stream.value([]);
}

void main() {
  late _Source source;
  setUp(() => source = _Source());
  tearDown(() => source.dispose());
  test(
    'the selected area decides which history opens and owns each stream',
    () {
      final history = _History();
      final file = CareFileModel(source, history, 'p', visit());
      expect(file.clinical, ClinicalArea.physio);
      expect(file.tabs, [CareTab.details, CareTab.reports]);
      file.select(CareTab.medicine);
      expect(file.active, CareTab.details);
      file.select(CareTab.reports);
      final stream = file.entries;
      expect(file.entries, same(stream));
      file.select(CareTab.details);
      file.select(CareTab.reports);
      expect(file.entries, isNot(same(stream)));
      expect(history.kinds, [RecordKind.physioNotes, RecordKind.physioNotes]);
      source.agenda = Agenda([visit(kind: 'spitex')], care: true);
      expect(file.subject, isNull);
    },
  );
  test('an own-visit file closes after assignment to a colleague', () {
    source.grant = accessFor();
    final current = visit(kind: 'spitex');
    source.agenda = Agenda([current], care: true);
    final file = CareFileModel(source, _History(), 'p', current);
    expect(file.subject?.visit, current);
    expect(file.tabs, [CareTab.vitals, CareTab.details, CareTab.medicine]);
    source.agenda = Agenda([
      visit(kind: 'spitex', assignee: 'other'),
    ], care: true);
    expect(file.subject, isNull);
  });
  test('a dictated note tracks the original area, person and assignee', () {
    final target = VoiceTarget.available(
      source,
      ClinicalSelection(source, 'p', visit()),
    )!;
    expect(target.current(source), isTrue);
    for (final replacement in [
      visit(kind: 'spitex'),
      visit(party: 'q'),
      visit(assignee: 'other'),
    ]) {
      source.agenda = Agenda([replacement], care: true);
      expect(target.current(source), isFalse);
    }
  });
  test('a clinical note cannot turn into a comment or task after a permission change', () {
    final file = ClinicalSelection(source, 'p', null);
    final target = VoiceTarget.available(source, file)!;
    expect(target.current(source), isTrue);
    source.directory = contacts(roles: {});
    expect(target.current(source), isFalse);
    final comment = VoiceTarget.available(
      source,
      ClinicalSelection(source, 'p', null),
    )!;
    expect(comment.current(source), isTrue);
    source.grant = accessFor(permissions: ['planner.write']);
    expect(comment.current(source), isFalse);
  });
}
