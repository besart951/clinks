import '../../domain/care/clinical_access.dart';
import '../../domain/shared/record_unavailable.dart';
import '../local/records.dart';

/// Resolve a direct contact selection again under the SQLite writer lock.
/// A visit-only client may legitimately lack a full contact card.
Future<ClinicalArea?> contactArea(RecordReader rows, String party) async {
  final contact = await rows.first('parties', 'id=?', [party]);
  final visitOnly =
      rows.grant.hasCare &&
      await rows.first('visit_parties', 'id=?', [party]) != null;
  if (contact?['archived'] == 1 || (contact == null && !visitOnly)) {
    throw RecordUnavailable();
  }
  final roles = <String>{};
  for (final role in ['client', 'patient']) {
    if (await rows.first('party_roles', 'party_id=? AND role=?', [
          party,
          role,
        ]) !=
        null) {
      roles.add(role);
    }
  }
  return ClinicalAccess(rows.grant).contactArea(roles, visitOnly: visitOnly);
}
