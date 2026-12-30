import 'package:material_ui/material_ui.dart';

import '../../data/care/care_repository.dart';
import '../../data/contacts/links.dart';
import '../../domain/agenda/agenda.dart';
import '../../domain/care/clinical_access.dart';
import '../../domain/care/records.dart';
import '../shared/clinical_directory.dart';
import '../shared/date_labels.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import '../shared/submit_button.dart';
import 'care_context.dart';
import 'care_file_model.dart';
import 'care_forms.dart';
import 'care_history.dart';
import 'care_person.dart';

class CareFile {
  final WorkspaceNavigation nav;
  final CareContext vm;
  final CareRepository care;
  final ContactLinks links;
  final Future<void> Function(String, String) audit;
  final Future<void> Function(Visit) claim, complete, handoff;
  final Future<void> Function(ClinicalSelection) dictate;
  CareFile({
    required this.nav,
    required this.vm,
    required this.care,
    required this.links,
    required this.audit,
    required this.claim,
    required this.complete,
    required this.handoff,
    required this.dictate,
  });
  late final forms = CareForms(nav, care);
  Label get t => nav.t;

  Future<void> openFile(String? id, {Visit? appointment}) async {
    final file = CareFileModel(vm, care, id, appointment);
    final clinical = file.clinical;
    if (file.subject == null) return nav.notify(t('access'));
    if (id != null &&
        clinical != null &&
        !await nav.run(() => audit(id, clinical.auditKind))) {
      return;
    }
    if (!nav.mounted) return;
    await nav.page<void>(
      Scaffold(
        appBar: AppBar(title: Text(t(file.title))),
        body: StatefulBuilder(
          builder: (ctx, update) => ListenableBuilder(
            listenable: vm,
            builder: (ctx, _) =>
                _body(file, (tab) => update(() => file.select(tab))),
          ),
        ),
      ),
    );
  }

  Widget _body(CareFileModel file, ValueChanged<CareTab> select) {
    final subject = file.subject;
    if (subject == null) return Center(child: Text(t('access')));
    final (:person, :visit) = subject;
    final tabs = file.tabs;
    return MobileList(
      children: [
        if (person != null)
          CarePerson(
            t: t,
            person: person,
            appointment: visit != null,
            call: () => links.call(person.phone),
            handoff: visit != null && file.clinical == ClinicalArea.spitex
                ? () => handoff(visit)
                : null,
            dictate: file.canDictate ? () => dictate(file.selection) : null,
          ),
        if (tabs.length > 1) ...[
          chips(
            t,
            [for (final tab in tabs) tab.name],
            file.active.name,
            (key) => select(tabs.byName(key)),
          ),
          const SizedBox(height: 10),
        ],
        if (file.active == CareTab.details && visit != null)
          _visit(file, visit),
        if (file.active == CareTab.vitals && person != null) ...[
          if (file.permissions.canRecord(visit)) ...[
            FilledButton.icon(
              onPressed: () => forms.vitals(person.id, visit, person.name),
              icon: const Icon(Icons.add),
              label: Text(t('record')),
            ),
            const SizedBox(height: 12),
          ],
          VitalHistory(file.vitals, t, vm.now()),
        ],
        if (file.active == CareTab.medicine || file.active == CareTab.reports)
          _history(file),
      ],
    );
  }

  Widget _history(CareFileModel file) =>
      RecordHistory(file.recordKind!, file.entries, t, vm.now());

  Widget _visit(CareFileModel file, Visit visit) {
    final id = visit.party;
    final permissions = file.permissions;
    return panel([
      title(visit.title),
      Text('${clock(visit.start)} – ${clock(visit.end)}'),
      Text(visit.notes),
      if (permissions.canClaim(visit))
        OutlinedButton.icon(
          onPressed: () async {
            if (await nav.run(() => claim(visit)) && nav.mounted) {
              nav.notify(t('claimed'));
            }
          },
          icon: const Icon(Icons.person_add_alt),
          label: Text(t('claim')),
        ),
      if (id != null && file.recordKind == RecordKind.services) ...[
        title(t('service')),
        _history(file),
        if (permissions.canRecord(visit))
          OutlinedButton(
            onPressed: () => forms.service(id, visit),
            child: Text(t('record')),
          ),
      ],
      if (permissions.canComplete(visit))
        SubmitButton(
          onPressed: () async {
            await nav.run(() => complete(visit));
          },
          child: Text(t('complete')),
        ),
    ]);
  }
}
