import 'package:clinks_mobile/domain/care/vitals.dart';
import 'package:flutter_test/flutter_test.dart';

import '../vital_cases.g.dart';

void main() {
  test('each field agrees with TypeScript at boundaries and with individual one-sided limits', () {
    for (final sample in warningCases) {
      final field = sample.field;
      final result = vitalReadings(
        {field: sample.value},
        {field: ?sample.limit},
      ).single;
      expect(result, (
        field: field,
        value: sample.value,
        warning: sample.warning,
      ), reason: sample.toString());
    }
  });
  test('input bounds apply before a reading is queued and the value cannot be mutated', () {
    Map<VitalField, int> input(VitalField field, int number) => {
      if (field == VitalField.systolic || field == VitalField.diastolic) ...{
        VitalField.systolic: 120,
        VitalField.diastolic: 80,
      },
      field: number,
    };
    for (final field in VitalField.values) {
      for (final value in [field.min, field.max]) {
        final original = input(field, value);
        final saved = VitalMeasurements(original);
        original.clear();
        expect(saved.values[field], value);
        expect(saved.values.clear, throwsUnsupportedError);
      }
      for (final value in [field.min - 1, field.max + 1]) {
        expect(
          () => VitalMeasurements(input(field, value)),
          throwsFormatException,
        );
      }
    }
    expect(() => VitalMeasurements({}), throwsFormatException);
    expect(
      () => VitalMeasurements({VitalField.diastolic: 80}),
      throwsFormatException,
    );
  });
  test(
    'a tenth must be explicit and whole values cannot be rounded silently',
    () {
      for (final input in ['36.74', '36,70', '36.', 'NaN', '3600', '-36.7']) {
        expect(
          () => VitalMeasurements.parse({VitalField.temperatureTenths: input}),
          throwsFormatException,
        );
      }
      expect(
        () => VitalMeasurements.parse({VitalField.pulse: '70.5'}),
        throwsFormatException,
      );
    },
  );
}
