import '../../data/care/care_repository.dart';
import '../../domain/agenda/agenda.dart';
import '../../domain/care/clinical_access.dart';
import '../../domain/care/records.dart';
import '../shared/clinical_directory.dart';
import 'care_context.dart';

enum CareTab { vitals, details, medicine, reports }

class CareFileModel {
  final CareContext context;
  final CareHistory _history;
  final ClinicalSelection selection;
  CareFileModel(this.context, this._history, String? party, Visit? appointment)
    : selection = ClinicalSelection(context, party, appointment);
  ClinicalArea? get clinical => selection.area;
  String? get party => selection.party;
  Visit? get _opened => selection.appointment;

  ClinicalAccess get permissions => context.clinicalAccess;
  String get title => switch (_opened?.kind) {
    null => 'contacts',
    'spitex' => 'visits',
    _ => 'appointments',
  };

  FileSubject? get subject => selection.resolve(context);
  bool get canDictate => selection.canDictate(context);

  List<CareTab> get tabs {
    final area = clinical;
    if (party == null || area == null) return const [CareTab.details];
    return [
      if (area == ClinicalArea.spitex) CareTab.vitals,
      CareTab.details,
      if (area == ClinicalArea.spitex) CareTab.medicine,
      if (context.grant.can('${area.name}.read')) CareTab.reports,
    ];
  }

  late CareTab _selected = tabs.first;
  CareTab get active => tabs.contains(_selected) ? _selected : CareTab.details;
  Stream<List<VitalSample>>? _measurements;
  Stream<List<CareRecord>>? _entries;

  void select(CareTab tab) {
    if (tab == active || !tabs.contains(tab)) return;
    _selected = tab;
    _measurements = null;
    _entries = null;
  }

  /// A tab owns its subscription. Other workspace updates must not restart
  /// the query, and returning to a tab must create a fresh single-use stream.
  Stream<List<VitalSample>> get vitals =>
      _measurements ??= _history.vitals(party!);

  RecordKind? get recordKind => switch (active) {
    CareTab.vitals => null,
    CareTab.details =>
      clinical == ClinicalArea.spitex && _opened != null && party != null
          ? RecordKind.services
          : null,
    CareTab.medicine => RecordKind.medication,
    CareTab.reports =>
      clinical == ClinicalArea.spitex
          ? RecordKind.spitexNotes
          : RecordKind.physioNotes,
  };

  Stream<List<CareRecord>> get entries {
    final kind = recordKind!;
    return _entries ??= _history.records(
      kind,
      party!,
      visit: kind == RecordKind.services ? _opened?.id : null,
    );
  }
}
