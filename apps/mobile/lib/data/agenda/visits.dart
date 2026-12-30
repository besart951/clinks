import '../../domain/agenda/agenda.dart';
import '../local/record_source.dart';
import '../local/records.dart';
import '../rows.dart';

const visitSource = RecordSource(
  'appointments',
  [
    'id',
    'party_id',
    'title',
    'kind',
    'status',
    'location',
    'notes',
    'assignee_id',
    'revision',
    'starts_at',
    'ends_at',
  ],
  order: [ColumnOrder('starts_at')],
);

Agenda readAgenda(Rows rows, {required bool care}) =>
    Agenda(rows.map(readVisit), care: care);

Visit readVisit(RowData row) => (
  id: row.id,
  party: row.optionalText('party_id'),
  title: row.text('title'),
  kind: row.text('kind'),
  status: row.text('status'),
  location: row.optionalText('location') ?? '',
  notes: row.optionalText('notes') ?? '',
  assignee: row.optionalText('assignee_id'),
  revision: row['revision'] as int?,
  start: row.instant('starts_at'),
  end: row.instant('ends_at'),
);

Future<Visit> requireVisit(RecordReader records, String id) async {
  final row = await records.first('appointments', 'id=?', [id]);
  if (row == null || row['status'] == 'cancelled') throw VisitUnavailable();
  return readVisit(row);
}
