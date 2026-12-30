import 'package:clinks_mobile/domain/time/work_time.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('vacation allowance', () {
    test('uses inclusive days and half-day rounding', () {
      expect(vacationGrant(2026, 250, '2026-05-01', null), 170);
      expect(vacationGrant(2026, 250, '2026-05-18', null), 155);
      expect(vacationGrant(2028, 250, null, '2028-06-30'), 125);
    });
    test('keeps full year grants and excludes years outside employment', () {
      expect(vacationGrant(2026, 247, null, null), 247);
      expect(vacationGrant(2026, 250, '2027-01-01', null), 0);
    });
  });
}
