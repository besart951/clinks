import 'dart:convert';

import '../finance/money.dart';

bool _mod97(String code) {
  var n = 0;
  for (final c in (code.substring(4) + code.substring(0, 4)).codeUnits) {
    n = (c >= 65 ? n * 100 + c - 55 : n * 10 + c - 48) % 97;
  }
  return n == 1;
}

bool _qrRef(String ref) {
  if (!RegExp(r'^\d{27}$').hasMatch(ref)) return false;
  var carry = 0;
  for (final n in ref.codeUnits) {
    carry = const [0, 9, 4, 6, 8, 2, 7, 1, 3, 5][(carry + n - 48) % 10];
  }
  return carry == 0;
}

class SwissBill {
  final String iban, supplier, reference, amount, currency, message;
  const SwissBill(
    this.iban,
    this.supplier,
    this.reference,
    this.amount,
    this.currency,
    this.message,
  );
  static SwissBill parse(String code) {
    final l = const LineSplitter().convert(code);
    if (code.length > 4096 ||
        l.length < 31 ||
        l.length > 34 ||
        l[0] != 'SPC' ||
        l[1] != '0200' ||
        l[2] != '1' ||
        l[4] != 'S' ||
        l[5].trim().isEmpty ||
        l[8].isEmpty ||
        l[9].isEmpty ||
        !RegExp('^[A-Z]{2}\$').hasMatch(l[10]) ||
        l[30] != 'EPD' ||
        l.sublist(11, 18).any((v) => v.isNotEmpty) ||
        !['CHF', 'EUR'].contains(l[19])) {
      throw const FormatException();
    }
    final iban = l[3], type = l[27], ref = l[28];
    if (!RegExp(r'^(CH|LI)\d{7}[A-Z0-9]{12}$').hasMatch(iban) ||
        !_mod97(iban)) {
      throw const FormatException();
    }
    final qr = iban.substring(4, 6) == '30' || iban.substring(4, 6) == '31';
    if (qr != (type == 'QRR') ||
        !switch (type) {
          'QRR' => _qrRef(ref),
          'SCOR' =>
            RegExp(r'^RF\d{2}[A-Z0-9]{1,21}$').hasMatch(ref) && _mod97(ref),
          'NON' => ref.isEmpty,
          _ => false,
        }) {
      throw const FormatException();
    }
    if (l[18].isNotEmpty &&
        (!RegExp(r'^\d{1,9}\.\d{2}$').hasMatch(l[18]) ||
            (rappen(l[18]) ?? 0) == 0)) {
      throw const FormatException();
    }
    return SwissBill(iban, l[5], ref, l[18], l[19], l[29]);
  }
}
