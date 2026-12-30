import '../../domain/agenda/agenda.dart';
import '../../domain/care/clinical_access.dart';
import '../../domain/contacts/directory.dart';
import '../../domain/session/workspace_access.dart';

/// Resolves a clinical destination against the latest accessible contacts.
abstract interface class ClinicalDirectory {
  WorkspaceAccess get grant;
  Directory get directory;
  Agenda get agenda;
}

extension ClinicalDestination on ClinicalDirectory {
  ClinicalAccess get clinicalAccess => ClinicalAccess(grant);
  ClinicalArea? clinicalArea(String? id, Visit? appointment) =>
      clinicalAccess.area(directory.find(id), appointment);
}

typedef FileSubject = ({Person? person, Visit? visit});

/// An opened file and a dictation must continue to address the same person,
/// appointment and area that were authorized when the operation started.
class ClinicalSelection {
  final String? party;
  final Visit? appointment;
  final ClinicalArea? area;
  ClinicalSelection(ClinicalDirectory source, this.party, this.appointment)
    : area = source.clinicalArea(party, appointment);

  FileSubject? resolve(ClinicalDirectory source) {
    final person = source.directory.find(party);
    if (party != null && person == null) return null;
    final opened = appointment;
    final visit = opened == null ? null : source.agenda.byId(opened.id);
    if (opened != null &&
        (visit == null || visit.party != party || visit.kind != opened.kind)) {
      return null;
    }
    if (source.clinicalArea(party, visit) != area) return null;
    if (visit != null &&
        area == ClinicalArea.spitex &&
        !source.grant.can('spitex.read') &&
        visit.assignee != source.grant.user) {
      return null;
    }
    return (person: person, visit: visit);
  }

  bool canDictate(ClinicalDirectory source) {
    final opened = appointment;
    if (opened != null && ClinicalArea.forVisit(opened) != area) return false;
    return source.directory.find(party)?.archived == false &&
        source.clinicalAccess.allowsDictation(area);
  }
}
