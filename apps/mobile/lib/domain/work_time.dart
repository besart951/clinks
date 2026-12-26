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

/// Inclusive calendar-day entitlement, in tenths. Full years retain legacy precision.
int vacationGrant(int year, int annual, String? from, String? until) {
  final jan = DateTime.utc(year);
  final next = DateTime.utc(year + 1);
  DateTime utc(String day) => DateTime.parse('${day}T00:00:00Z');
  final first = from == null ? jan : utc(from);
  final end = until == null ? next : utc(until).add(const Duration(days: 1));
  final days = next.difference(jan).inDays;
  final employed = (end.isBefore(next) ? end : next)
      .difference(first.isAfter(jan) ? first : jan)
      .inDays;
  if (employed <= 0) return 0;
  if (employed == days) return annual;
  return 5 * (annual * employed / (days * 5)).round();
}
