import 'package:uuid/uuid.dart';

import 'access.dart';

String dayKey(DateTime date) =>
    date.toLocal().toIso8601String().substring(0, 10);
DateTime stamp(dynamic value) => DateTime.parse(value as String).toLocal();
String two(int value) => value.toString().padLeft(2, '0');
String clock(DateTime date) => '${two(date.hour)}:${two(date.minute)}';
String durationText(int minutes) =>
    '${minutes < 0 ? "−" : ""}${minutes.abs() ~/ 60}:${two(minutes.abs() % 60)}';
String uuid() => const Uuid().v7();
String dayLabel(DateTime d) => '${two(d.day)}.${two(d.month)}.';
DateTime monday(DateTime d) => DateTime(d.year, d.month, d.day - d.weekday + 1);
String iso(DateTime d) => d.toUtc().toIso8601String();
typedef Rows = List<RowData>;
