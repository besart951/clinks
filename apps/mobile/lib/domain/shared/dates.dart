String dayKey(DateTime date) =>
    date.toLocal().toIso8601String().substring(0, 10);
DateTime dayOffset(DateTime date, int days) =>
    DateTime(date.year, date.month, date.day + days);
DateTime monday(DateTime date) => dayOffset(date, 1 - date.weekday);
String iso(DateTime d) => d.toUtc().toIso8601String();
