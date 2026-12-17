import 'time_rules.g.dart';

typedef TargetPeriod = ({String from, int weekly});

/// Offline equivalent of weeklyTargetOn and dayBalance, checked against domain fixtures.
int dailyTarget(
  DateTime date,
  Iterable<TargetPeriod> schedule, {
  required bool off,
}) {
  if (off || date.weekday > 5) return 0;
  final key = date.toIso8601String().substring(0, 10);
  TargetPeriod? earliest, active;
  for (final entry in schedule) {
    if (earliest == null || entry.from.compareTo(earliest.from) < 0) {
      earliest = entry;
    }
    if (entry.from.compareTo(key) <= 0 &&
        (active == null || entry.from.compareTo(active.from) > 0)) {
      active = entry;
    }
  }
  return (((active ?? earliest)?.weekly ?? defaultWeeklyTargetMinutes) / 5)
      .round();
}
