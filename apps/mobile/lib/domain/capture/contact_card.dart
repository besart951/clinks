import 'dart:convert';

class ContactCard {
  final String name, email, phone;
  const ContactCard(this.name, this.email, this.phone);
  static ContactCard parse(String text) {
    final lines = const LineSplitter().convert(
      text.replaceAll(RegExp(r'\r?\n[ \t]'), ''),
    );
    if (text.length > 8192 ||
        lines.length < 3 ||
        lines.first.toUpperCase() != 'BEGIN:VCARD' ||
        lines.last.toUpperCase() != 'END:VCARD') {
      throw const FormatException();
    }
    String field(String key) {
      final row = lines
          .where(
            (l) =>
                l.split(':').first.split(';').first.toUpperCase() == key &&
                l.contains(':'),
          )
          .firstOrNull;
      return row == null ? '' : row.substring(row.indexOf(':') + 1).trim();
    }

    final name = field('FN'),
        phone = field('TEL')
            .replaceFirst(RegExp(r'^tel:', caseSensitive: false), ''),
        email = field('EMAIL');
    if (name.isEmpty ||
        name.length > 200 ||
        phone.isNotEmpty && !RegExp(r'^\+?[\d ()-]{5,30}$').hasMatch(phone) ||
        email.isNotEmpty &&
            !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email)) {
      throw const FormatException();
    }
    return ContactCard(name, email, phone);
  }
}
