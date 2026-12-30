import '../../domain/care/records.dart';
import '../local/record_source.dart';
import '../rows.dart';

const _latest = [ColumnOrder('created_at', descending: true)];
const _notes = ['date', 'subjective', 'objective', 'assessment', 'plan'];
RecordSource historySource(RecordKind kind) => switch (kind) {
  RecordKind.medication => const RecordSource('medications', [
    'name',
    'valid_from',
    'stopped_on',
    'dose_morning',
    'dose_noon',
    'dose_evening',
    'dose_night',
    'as_needed',
  ], order: _latest),
  RecordKind.services => const RecordSource('visit_services', [
    'appointment_id',
    'activity',
    'minutes',
    'outside_order',
  ], order: _latest),
  RecordKind.spitexNotes => const RecordSource(
    'spitex_notes',
    _notes,
    order: _latest,
  ),
  RecordKind.physioNotes => const RecordSource(
    'physio_notes',
    _notes,
    order: _latest,
  ),
};
List<CareRecord> decodeRecords(RecordKind kind, Rows rows) => List.unmodifiable(
  [
    for (final row in rows)
      switch (kind) {
        RecordKind.medication => Medication(
          name: row.text('name'),
          from: row.text('valid_from'),
          stoppedOn: row.optionalText('stopped_on'),
          doses: [
            for (final key in ['morning', 'noon', 'evening', 'night'])
              row.optionalText('dose_$key') ?? '',
          ],
          asNeeded: row.optionalText('as_needed') ?? '',
        ),
        RecordKind.services => RecordedService(
          visit: row.text('appointment_id'),
          activity: row.text('activity'),
          minutes: row['minutes'] as int,
          extra: row['outside_order'] == 1,
        ),
        RecordKind.spitexNotes || RecordKind.physioNotes => CareReport(
          row.text('date'),
          [
            for (final key in ['subjective', 'objective', 'assessment', 'plan'])
              row.optionalText(key),
          ].nonNulls.where((value) => value.isNotEmpty).join('\n'),
        ),
      },
  ],
);
