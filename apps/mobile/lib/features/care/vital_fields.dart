import '../../domain/care/vitals.dart';

extension VitalLabel on VitalField {
  String get label => switch (this) {
    VitalField.systolic => 'sys',
    VitalField.diastolic => 'dia',
    VitalField.pulse => 'pulse',
    VitalField.glucoseTenths => 'glucose',
    VitalField.temperatureTenths => 'temp',
    VitalField.spo2 => 'oxygen',
  };
}

extension VitalDisplay on VitalReading {
  String get display =>
      (field.factor == 1 ? value : value / field.factor).toString();
}
