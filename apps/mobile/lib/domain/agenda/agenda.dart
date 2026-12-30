import '../shared/dates.dart';
import '../shared/record_unavailable.dart';

typedef Visit = ({
  String id,
  String? party,
  String title,
  String kind,
  String status,
  String location,
  String notes,
  String? assignee,
  int? revision,
  DateTime start,
  DateTime end,
});

extension VisitStatus on Visit {
  bool get done => status == 'done';
  bool get unassigned => !done && assignee == null;
}

typedef DaySummary = ({Visit? next, int total, int done, int unassigned});

class Agenda {
  final Map<String, Visit> _byId;
  Agenda(Iterable<Visit> visits, {required bool care})
    : _byId = Map.unmodifiable({
        for (final visit in visits)
          if (visit.status != 'cancelled' && (care || visit.kind != 'spitex'))
            visit.id: visit,
      });

  Visit? byId(String id) => _byId[id];

  List<Visit> on(DateTime date, {bool week = false, String filter = 'all'}) {
    final from = week ? monday(date) : dayOffset(date, 0);
    final end = dayOffset(from, week ? 7 : 1);
    return List.unmodifiable(
      _byId.values.where((visit) {
        if (visit.start.isBefore(from) || !visit.start.isBefore(end)) {
          return false;
        }
        return switch (filter) {
          'done' => visit.done,
          'pending' => !visit.done,
          'unassigned' => visit.unassigned,
          _ => true,
        };
      }),
    );
  }

  DaySummary summary(DateTime today) {
    final list = on(today);
    return (
      next: list.where((v) => !v.done && v.end.isAfter(today)).firstOrNull,
      total: list.length,
      done: list.where((v) => v.done).length,
      unassigned: list.where((v) => v.unassigned).length,
    );
  }
}

/// The visit was changed, removed from the workspace or is no longer accessible.
class VisitUnavailable extends RecordUnavailable {}
