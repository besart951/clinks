import '../../domain/capture/capture.dart';
import '../../domain/capture/contact_card.dart';
import '../../domain/capture/scan_kind.dart';
import '../../domain/capture/swiss_bill.dart';

/// A review owns exactly one successfully decoded scan.
sealed class ScanReview {
  final ScanKind kind;
  const ScanReview(this.kind);
}

final class CardReview extends ScanReview {
  final ContactCard card;
  const CardReview(this.card) : super(ScanKind.vcard);
}

final class BillReview extends ScanReview {
  final SwissBill bill;
  const BillReview(this.bill) : super(ScanKind.bill);
}

final class PaperReview extends ScanReview {
  final DocumentCapture file;
  const PaperReview.receipt(this.file) : super(ScanKind.receipt);
  const PaperReview.document(this.file) : super(ScanKind.document);
}
