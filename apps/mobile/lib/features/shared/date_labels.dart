String two(int value) => value.toString().padLeft(2, '0');
String clock(DateTime date) => '${two(date.hour)}:${two(date.minute)}';
String durationText(int minutes) =>
    '${minutes < 0 ? "−" : ""}${minutes.abs() ~/ 60}:${two(minutes.abs() % 60)}';
String dayLabel(DateTime d) => '${two(d.day)}.${two(d.month)}.';
