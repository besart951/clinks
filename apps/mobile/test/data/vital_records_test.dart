import 'package:clinks_mobile/data/care/vital_records.dart';
import 'package:clinks_mobile/domain/care/vitals.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('writes only measurement columns and converts custom limits once for the history', () {
    final values = VitalMeasurements.parse({
      VitalField.pulse: '80',
      VitalField.temperatureTenths: '38,2',
      VitalField.glucoseTenths: '6.5',
      VitalField.spo2: '98',
    });
    final columns = vitalColumns(values);
    expect(columns, {
      'pulse': 80,
      'temperature_tenths': 382,
      'glucose_tenths': 65,
      'spo2': 98,
    });
    final history = decodeVitals({
      'vital_signs': [
        {'measured_at': '2027-01-01T12:00:00Z', ...columns},
      ],
      'vital_limits': [
        {'limits': '{"temperatureTenths":{"max":390},"spo2":{"min":99}}'},
      ],
    });
    expect(
      history.single.readings.where((v) => v.warning).map((v) => v.field),
      [VitalField.spo2],
    );
  });
}
