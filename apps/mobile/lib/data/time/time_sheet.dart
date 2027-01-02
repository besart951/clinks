import '../../domain/time/work_time.dart';
import '../local/record_source.dart';
import '../rows.dart';

const timeSources = [
  RecordSource(
    'work_time_blocks',
    [
      'date',
      'kind',
      'starts_at',
      'ends_at',
      'start_lat',
      'start_lng',
      'start_accuracy_m',
      'end_lat',
      'end_lng',
      'end_accuracy_m',
    ],
    own: true,
    order: [ColumnOrder('starts_at', descending: true)],
  ),
  RecordSource('work_time_days', ['date', 'kind'], own: true),
  RecordSource('work_time_accounts', [
    'year',
    'vacation_tenths',
    'employed_from',
    'employed_until',
    'carryover_vacation_tenths',
    'carryover_minutes',
  ], own: true),
  RecordSource('work_time_weeks', ['week_start'], own: true),
  RecordSource('employee_target_times', [
    'valid_from',
    'weekly_target_minutes',
  ], own: true),
];

StampLocation? _readLocation(RowData row, String prefix) {
  final lat = (row['${prefix}_lat'] as num?)?.toDouble();
  final lng = (row['${prefix}_lng'] as num?)?.toDouble();
  if (lat == null || lng == null || !lat.isFinite || !lng.isFinite) return null;
  final accuracy = (row['${prefix}_accuracy_m'] as num?)?.toInt();
  return (lat: lat, lng: lng, accuracyM: accuracy);
}

TimeSheet readTimeSheet(Map<String, Rows> data) {
  final accounts = <int, AnnualBalance>{};
  for (final row in data['work_time_accounts'] ?? const <RowData>[]) {
    final year = row['year'] as int;
    final grant = vacationGrant(
      year,
      row['vacation_tenths'] as int,
      row.optionalText('employed_from'),
      row.optionalText('employed_until'),
    );
    accounts[year] = (
      vacationDays: (grant + (row['carryover_vacation_tenths'] as int)) / 10,
      carryoverMinutes: row['carryover_minutes'] as int,
    );
  }
  return TimeSheet(
    accounts: accounts,
    blocks: [
      for (final row in data['work_time_blocks'] ?? const <RowData>[])
        (
          date: row.text('date'),
          kind: row.text('kind'),
          start: row.instant('starts_at'),
          end: row['ends_at'] == null ? null : row.instant('ends_at'),
          startLocation: _readLocation(row, 'start'),
          endLocation: _readLocation(row, 'end'),
        ),
    ],
    targets: [
      for (final row in data['employee_target_times'] ?? const <RowData>[])
        (
          from: row.text('valid_from'),
          weekly: row['weekly_target_minutes'] as int,
        ),
    ],
    daysOff: [
      for (final row in data['work_time_days'] ?? const <RowData>[])
        if (row['kind'] == 'off') row.text('date'),
    ],
    submitted: [
      for (final row in data['work_time_weeks'] ?? const <RowData>[])
        row.text('week_start'),
    ],
  );
}
