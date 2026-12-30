// Generated from @clinks/domain/work-time.
import 'package:clinks_mobile/domain/time/work_time.dart';

const targetCases = [
  (date: '2026-01-05', targets: <TargetPeriod>[], off: false, expected: 504),
  (date: '2025-12-29', targets: <TargetPeriod>[(from: '2026-04-01', weekly: 2016), (from: '2026-01-01', weekly: 2400)], off: false, expected: 480),
  (date: '2026-04-01', targets: <TargetPeriod>[(from: '2026-04-01', weekly: 2016), (from: '2026-01-01', weekly: 2400)], off: false, expected: 403),
  (date: '2026-04-02', targets: <TargetPeriod>[(from: '2026-04-01', weekly: 2016), (from: '2026-01-01', weekly: 2400)], off: true, expected: 0),
  (date: '2026-04-04', targets: <TargetPeriod>[(from: '2026-04-01', weekly: 2016), (from: '2026-01-01', weekly: 2400)], off: false, expected: 0),
];
