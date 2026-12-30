int? rappen(String input) {
  final match = RegExp(r'^(\d{1,9})(?:[.,](\d{1,2}))?$')
      .firstMatch(input.trim());
  if (match == null) return null;
  return 100 * int.parse(match[1]!) +
      int.parse((match[2] ?? '').padRight(2, '0'));
}
