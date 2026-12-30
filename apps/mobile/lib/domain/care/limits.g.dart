// Generated from @clinks/domain/care-record.
enum VitalField {
  systolic(40, 300, 1, 90, 160),
  diastolic(20, 200, 1, 50, 100),
  pulse(20, 250, 1, 50, 110),
  temperatureTenths(300, 450, 10, 355, 380),
  glucoseTenths(5, 500, 10, 40, 150),
  spo2(1, 100, 1, null, null);

  final int min, max, factor;
  final int? warningMin, warningMax;
  const VitalField(this.min, this.max, this.factor, this.warningMin, this.warningMax);
}
