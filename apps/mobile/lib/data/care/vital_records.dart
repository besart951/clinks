import 'dart:convert';

import '../../domain/care/records.dart';
import '../../domain/care/vitals.dart';
import '../local/record_source.dart';
import '../rows.dart';

extension _VitalColumn on VitalField {
  String get column => switch (this) {
    VitalField.glucoseTenths => 'glucose_tenths',
    VitalField.temperatureTenths => 'temperature_tenths',
    VitalField.systolic ||
    VitalField.diastolic ||
    VitalField.pulse ||
    VitalField.spo2 => name,
  };
}

final vitalSources = [
  RecordSource(
    'vital_signs',
    ['measured_at', for (final field in VitalField.values) field.column],
    order: const [ColumnOrder('measured_at', descending: true)],
  ),
  const RecordSource(
    'vital_limits',
    ['limits'],
    order: [ColumnOrder('created_at', descending: true)],
  ),
];

RowData vitalColumns(VitalMeasurements measurement) => {
  for (final MapEntry(key: field, value: value) in measurement.values.entries)
    field.column: value,
};

Map<VitalField, VitalRange> _ranges(String? json) {
  if (json == null) return const {};
  final values = jsonDecode(json) as RowData;
  return {
    for (final field in VitalField.values)
      if (values[field.name] case final RowData range)
        field: (min: range['min'] as int?, max: range['max'] as int?),
  };
}

List<VitalSample> decodeVitals(Map<String, Rows> rows) {
  final limits = _ranges(
    rows['vital_limits']?.firstOrNull?.optionalText('limits'),
  );
  return List.unmodifiable([
    for (final row in rows['vital_signs'] ?? const <RowData>[])
      VitalSample(
        row.instant('measured_at'),
        row['systolic'] as int?,
        vitalReadings({
          for (final field in VitalField.values)
            if (row[field.column] case final int value) field: value,
        }, limits),
      ),
  ]);
}
