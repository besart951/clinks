import 'limits.g.dart';

export 'limits.g.dart' show VitalField;

typedef VitalRange = ({int? min, int? max});
typedef VitalReading = ({VitalField field, int value, bool warning});

/// An individual range replaces both defaults, even when only one endpoint is set.
Iterable<VitalReading> vitalReadings(
  Map<VitalField, int> values,
  Map<VitalField, VitalRange> limits,
) sync* {
  for (final field in VitalField.values) {
    final value = values[field];
    if (value == null) continue;
    final (min: min, max: max) =
        limits[field] ?? (min: field.warningMin, max: field.warningMax);
    yield (
      field: field,
      value: value,
      warning: min != null && value < min || max != null && value > max,
    );
  }
}

/// New measurements are immutable whole units or tenths. History remains
/// readable if the bounds for new entries change in a later version.
final class VitalMeasurements {
  final Map<VitalField, int> values;
  VitalMeasurements(Map<VitalField, int> input)
    : values = Map.unmodifiable(input) {
    if (values.isEmpty ||
        values.containsKey(VitalField.systolic) !=
            values.containsKey(VitalField.diastolic)) {
      throw const FormatException();
    }
    for (final MapEntry(key: field, value: value) in values.entries) {
      if (value < field.min || value > field.max) throw const FormatException();
    }
  }
  factory VitalMeasurements.parse(Map<VitalField, String> input) {
    final data = <VitalField, int>{};
    for (final MapEntry(key: field, value: text) in input.entries) {
      if (text.isEmpty) continue;
      final pattern = field.factor == 1
          ? RegExp(r'^\d{1,3}$')
          : RegExp(r'^\d{1,3}([.,]\d)?$');
      if (!pattern.hasMatch(text)) throw const FormatException();
      data[field] = (double.parse(text.replaceAll(',', '.')) * field.factor)
          .round();
    }
    return VitalMeasurements(data);
  }
}
