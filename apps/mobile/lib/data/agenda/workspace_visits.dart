import '../../domain/agenda/agenda.dart';
import '../../domain/care/clinical_access.dart';
import '../local/records.dart';
import '../transport.dart';
import 'visit_actions.dart';
import 'visits.dart';

/// A claim is confirmed by the server. Completion can be queued offline only
/// against the same appointment the user saw.
class WorkspaceVisits implements VisitActions {
  final Transactions _transactions;
  final Request _request;
  final void Function() _guard;
  WorkspaceVisits(this._transactions, this._request, this._guard);

  @override
  Future<void> claim(Visit visit) async {
    _guard();
    await _request(
      '/spitex/visits/${visit.id}/reserve/claim',
      body: {'revision': visit.revision},
    );
    _guard();
  }

  @override
  Future<void> complete(Visit visit) => _transactions.write((rows) async {
    final current = await requireVisit(rows, visit.id);
    if (current.revision != visit.revision ||
        current.party != visit.party ||
        current.kind != visit.kind ||
        current.assignee != visit.assignee ||
        !ClinicalAccess(rows.grant).canComplete(current)) {
      throw VisitUnavailable();
    }
    await rows.update('appointments', current.id, {'status': 'done'});
  });
}
