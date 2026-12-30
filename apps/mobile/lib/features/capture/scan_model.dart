import 'package:flutter/foundation.dart';

import '../../data/capture/capture_writer.dart';
import '../../data/capture/document_scanner.dart';
import '../../domain/capture/capture.dart';
import '../../domain/capture/contact_card.dart';
import '../../domain/capture/scan_kind.dart';
import '../../domain/capture/swiss_bill.dart';
import '../../domain/finance/money.dart';
import '../../domain/shared/dates.dart';
import 'scan_review.dart';

/// Keeps the review draft on failed writes. A cancelled scan leaves no partial result.
class ScanModel extends ChangeNotifier {
  final CaptureWriter writer;
  final DocumentScanner scanner;
  final bool Function(String) can;
  final DateTime Function() now;
  ScanModel(this.writer, this.scanner, this.can, {this.now = DateTime.now});
  ScanReview? _review;
  ScanReview? get review => _review;
  ScanKind? get kind => _review?.kind;
  String? errorKey;
  SwissBill? get bill => switch (_review) {
    BillReview(:final bill) => bill,
    _ => null,
  };
  bool busy = false, _disposed = false, _saved = false;
  String name = '', vendor = '', amount = '';

  Iterable<ScanKind> get sources =>
      ScanKind.values.where((kind) => kind.canRead(can));
  bool get canSave =>
      !_saved &&
      (kind?.canSave(can) ?? false) &&
      (bill == null || bill?.currency == 'CHF');

  Future<bool> _perform(Future<bool> Function() work) async {
    if (busy || _disposed || _saved) return false;
    busy = true;
    errorKey = null;
    notifyListeners();
    try {
      return await work();
    } on FormatException catch (e) {
      errorKey = switch (e.message) {
        'too_large' || 'duplicate' => e.message,
        'amount_limit' => 'error.ws.expense.amount_limit',
        _ => 'invalid',
      };
    } catch (_) {
      errorKey = 'ui.ws.state.error_title';
    } finally {
      busy = false;
      if (!_disposed) notifyListeners();
    }
    return false;
  }

  Future<bool> read(
    ScanKind key,
    String title,
    Future<String?> Function() scanCode,
  ) => _perform(() async {
    if (kind != null || !key.canRead(can)) return false;
    switch (key) {
      case ScanKind.receipt:
      case ScanKind.document:
        final bytes = await scanner.scan();
        if (bytes == null || _disposed || !key.canRead(can)) return false;
        final file = DocumentCapture('$title ${dayKey(now())}', bytes);
        _review = key == ScanKind.receipt
            ? PaperReview.receipt(file)
            : PaperReview.document(file);
        name = file.title;
      case ScanKind.bill:
      case ScanKind.vcard:
        final code = await scanCode();
        if (code == null || _disposed || !key.canRead(can)) return false;
        if (key == ScanKind.bill) {
          final parsed = SwissBill.parse(code);
          _review = BillReview(parsed);
          amount = parsed.amount;
          vendor = parsed.supplier;
        } else {
          _review = CardReview(ContactCard.parse(code));
        }
    }
    return true;
  });

  Future<bool> save() => _perform(() async {
    final source = _review;
    if (source == null || !canSave) return false;
    final input = switch (source) {
      CardReview(:final card) => ContactCapture(card),
      PaperReview(kind: ScanKind.receipt, :final file) =>
        ExpenseCapture.receipt(
          receipt: file.renamed(name),
          amount: rappen(amount) ?? 0,
          vendor: vendor,
        ),
      PaperReview(:final file) => file.renamed(name),
      BillReview(:final bill) => ExpenseCapture.bill(
        code: bill,
        amount: rappen(amount) ?? 0,
        vendor: vendor,
      ),
    };
    await writer.save(input);
    _saved = true;
    return true;
  });

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
