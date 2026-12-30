import 'dart:convert';

import '../../domain/agenda/agenda.dart';
import '../../domain/care/clinical_access.dart';
import '../../domain/shared/record_unavailable.dart';
import '../agenda/visits.dart';
import '../care/contact_area.dart';
import '../local/records.dart';
import 'current_party.dart';

/// A contact comment is visible outside the clinical file. Never redirect
/// a dictation after the selected party or appointment has changed.
Future<void> saveContactComment(
  Transactions transactions,
  String party,
  String text, {
  Visit? visit,
}) => transactions.write((rows) async {
  if (!rows.grant.canComment || text.trim().isEmpty) throw RecordUnavailable();
  if (visit == null) {
    if (await contactArea(rows, party) != null) throw RecordUnavailable();
  } else {
    await requireActiveParty(rows, party);
    final current = await requireVisit(rows, visit.id);
    if (current.party != party ||
        current.assignee != visit.assignee ||
        current.kind != visit.kind ||
        ClinicalArea.forVisit(current) != null) {
      throw VisitUnavailable();
    }
  }
  await rows.insert('contact_comments', {
    'target': jsonEncode({'kind': 'party', 'id': party}),
    'body': text,
    'author_id': rows.grant.user,
    'mentions': '[]',
  });
});
