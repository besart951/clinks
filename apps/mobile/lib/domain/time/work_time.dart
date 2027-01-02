import '../shared/dates.dart';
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

typedef StampLocation = ({double lat, double lng, int? accuracyM});
typedef TimeBlock = ({
  String date,
  String kind,
  DateTime start,
  DateTime? end,
  StampLocation? startLocation,
  StampLocation? endLocation,
});
typedef AnnualBalance = ({double vacationDays, int carryoverMinutes});

class TimeSheet {
  final List<TimeBlock> blocks;
  final List<TargetPeriod> targets;
  final Set<String> daysOff;
  final Set<String> submitted;
  final Map<int, AnnualBalance> accounts;
  TimeSheet({
    required Iterable<TimeBlock> blocks,
    required Iterable<TargetPeriod> targets,
    required Iterable<String> daysOff,
    required Iterable<String> submitted,
    required Map<int, AnnualBalance> accounts,
  }) : blocks = List.unmodifiable(blocks),
       targets = List.unmodifiable(targets),
       daysOff = Set.unmodifiable(daysOff),
       submitted = Set.unmodifiable(submitted),
       accounts = Map.unmodifiable(accounts);

  TimeBlock? get running => blocks.where((b) => b.end == null).firstOrNull;
  int target(DateTime day) =>
      dailyTarget(day, targets, off: daysOff.contains(dayKey(day)));
  int minutes(DateTime day, {String kind = 'work', required DateTime now}) {
    final from = dayOffset(day, 0), to = dayOffset(day, 1);
    return blocks.where((b) => b.kind == kind).fold(0, (sum, block) {
      final end = block.end ?? now;
      final span = (end.isAfter(to) ? to : end)
          .difference(block.start.isBefore(from) ? from : block.start)
          .inMinutes;
      return sum + (span > 0 ? span : 0);
    });
  }
}
