import '../agenda/agenda.dart';
import '../contacts/directory.dart';
import '../session/workspace_access.dart';

enum ClinicalArea {
  spitex('client'),
  physio('patient');

  final String auditKind;
  const ClinicalArea(this.auditKind);

  static ClinicalArea? forVisit(Visit visit) => switch (visit.kind) {
    'spitex' => spitex,
    'physio' => physio,
    _ => null,
  };
}

/// Controls the actions offered offline. The server checks permissions and
/// whether the visit is published again when it receives each mutation.
class ClinicalAccess {
  final WorkspaceAccess grant;
  const ClinicalAccess(this.grant);

  bool canClaim(Visit visit) =>
      visit.kind == 'spitex' &&
      visit.status != 'cancelled' &&
      visit.unassigned &&
      grant.can('calendar.write') &&
      grant.can('spitex.write') &&
      grant.can('spitex.read');

  bool canComplete(Visit visit) {
    final clinical = ClinicalArea.forVisit(visit);
    return !visit.done &&
        visit.status != 'cancelled' &&
        grant.can('calendar.write') &&
        (clinical == null || grant.can('${clinical.name}.write'));
  }

  bool canRecord(Visit? visit) {
    if (!grant.hasCare) return false;
    if (visit == null) return grant.can('spitex.write');
    return visit.kind == 'spitex' &&
        visit.status != 'cancelled' &&
        (grant.can('spitex.write') || visit.assignee == grant.user);
  }

  bool allowsDictation(ClinicalArea? area) => area != null
      ? grant.can('${area.name}.write')
      : grant.canComment || grant.can('planner.write');

  /// A contact can be both a patient and a client. Only a direct contact
  /// lookup falls back to roles. An appointment always fixes the destination.
  ClinicalArea? area(Person? person, Visit? appointment) {
    if (appointment != null) {
      return switch (ClinicalArea.forVisit(appointment)) {
        ClinicalArea.spitex when grant.hasCare => ClinicalArea.spitex,
        ClinicalArea.physio when grant.can('physio.read') =>
          ClinicalArea.physio,
        _ => null,
      };
    }
    if (person == null) return null;
    return contactArea(person.roles, visitOnly: person.visitOnly);
  }

  ClinicalArea? contactArea(Set<String> roles, {required bool visitOnly}) {
    if (grant.hasCare && (roles.contains('client') || visitOnly)) {
      return ClinicalArea.spitex;
    }
    if (grant.can('physio.read') && roles.contains('patient')) {
      return ClinicalArea.physio;
    }
    return null;
  }
}
