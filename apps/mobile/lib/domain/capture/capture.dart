import 'dart:typed_data';

import '../finance/money.dart';
import '../finance/money.g.dart';
import 'contact_card.dart';
import 'scan_kind.dart';
import 'swiss_bill.dart';

/// Only reviewed input may reach the local write queue.
sealed class Capture {
  const Capture();
  ScanKind get kind;
  bool allowed(Capability can) => kind.canSave(can);
}

final class ContactCapture extends Capture {
  final ContactCard card;
  const ContactCapture(this.card);
  @override
  ScanKind get kind => ScanKind.vcard;
}

final class DocumentCapture extends Capture {
  static const maxBytes = 1000000;
  final String title;
  final Uint8List bytes;
  @override
  ScanKind get kind => ScanKind.document;

  factory DocumentCapture(String title, List<int> pdf) {
    if (pdf.length > maxBytes) throw const FormatException('too_large');
    if (pdf.isEmpty || title.trim().isEmpty) throw const FormatException();
    return DocumentCapture._(
      title.trim(),
      Uint8List.fromList(pdf).asUnmodifiableView(),
    );
  }
  const DocumentCapture._(this.title, this.bytes);

  /// Editing metadata reuses the immutable scan inspected by the user.
  DocumentCapture renamed(String name) {
    if (name.trim().isEmpty) throw const FormatException();
    return DocumentCapture._(name.trim(), bytes);
  }
}

/// A receipt needs a document. A QR bill can optionally carry its original PDF.
final class ExpenseCapture extends Capture {
  final int amount;
  final String vendor, description;
  final SwissBill? bill;
  final DocumentCapture? document;
  @override
  ScanKind get kind => bill == null ? ScanKind.receipt : ScanKind.bill;

  ExpenseCapture.receipt({
    required DocumentCapture receipt,
    required int amount,
    required String vendor,
  }) : this._(amount, vendor, null, receipt, receipt.title);
  ExpenseCapture.bill({
    required SwissBill code,
    required int amount,
    required String vendor,
    DocumentCapture? original,
  }) : this._(
         amount,
         vendor,
         code,
         original,
         [
           code.iban,
           code.reference,
           code.message,
         ].where((value) => value.isNotEmpty).join(' · '),
       );

  ExpenseCapture._(
    this.amount,
    String vendor,
    this.bill,
    this.document,
    this.description,
  ) : vendor = vendor.trim() {
    if (amount > maxStoredRappen) throw const FormatException('amount_limit');
    if (this.vendor.isEmpty || amount < 1) throw const FormatException();
    final code = bill;
    if (code != null &&
        (code.currency != 'CHF' ||
            code.amount.isNotEmpty && rappen(code.amount) != amount)) {
      throw const FormatException();
    }
  }
  @override
  bool allowed(Capability can) =>
      super.allowed(can) && (document?.allowed(can) ?? true);
}
