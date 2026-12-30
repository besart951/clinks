import 'vitals.dart';

typedef OrderItem = ({String category, String activity});
typedef VisitService = ({
  String party,
  String visit,
  OrderItem item,
  int minutes,
  bool extra,
});

enum RecordKind { medication, services, spitexNotes, physioNotes }

sealed class CareRecord {
  const CareRecord();
  bool activeOn(String date) => true;
}

final class Medication extends CareRecord {
  final String name, from, asNeeded;
  final String? stoppedOn;
  final List<String> doses;
  Medication({
    required this.name,
    required this.from,
    this.stoppedOn,
    required this.asNeeded,
    required List<String> doses,
  }) : doses = List.unmodifiable(doses);

  @override
  bool activeOn(String date) =>
      from.compareTo(date) <= 0 &&
      (stoppedOn == null || stoppedOn!.compareTo(date) > 0);
}

final class CareReport extends CareRecord {
  final String date, text;
  const CareReport(this.date, this.text);
}

final class RecordedService extends CareRecord {
  final String visit, activity;
  final int minutes;
  final bool extra;
  const RecordedService({
    required this.visit,
    required this.activity,
    required this.minutes,
    required this.extra,
  });
}

class VitalSample {
  final DateTime measuredAt;
  final int? systolic;
  final List<VitalReading> readings;
  VitalSample(this.measuredAt, this.systolic, Iterable<VitalReading> readings)
    : readings = List.unmodifiable(readings);
}

Iterable<VitalSample> recentPressure(
  Iterable<VitalSample> values,
  DateTime now,
) {
  final start = now.subtract(const Duration(days: 7));
  return values
      .where((v) => v.systolic != null && v.measuredAt.isAfter(start))
      .take(14);
}

class ServiceDraft {
  OrderItem? ordered;
  String activity = '', category = 'a';
  int minutes = 0;

  bool get valid =>
      minutes >= 1 &&
      minutes <= 600 &&
      (ordered != null ||
          activity.trim().isNotEmpty &&
              activity.trim().length <= 200 &&
              const {'a', 'b', 'c'}.contains(category));

  VisitService value(String party, String visit) {
    if (!valid) throw const FormatException();
    return (
      party: party,
      visit: visit,
      item: ordered ?? (activity: activity.trim(), category: category),
      minutes: minutes,
      extra: ordered == null,
    );
  }
}
