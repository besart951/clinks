import '../../domain/capture/capture.dart';
import '../../domain/shared/record_unavailable.dart';
import '../contacts/contact_import.dart';
import '../local/records.dart';
import 'capture_writer.dart';
import 'document_import.dart';
import 'expense_import.dart';

/// A contact and its profile, or a receipt and its expense, form one local transaction.
class CaptureRepository implements CaptureWriter {
  final Transactions _transactions;
  final DateTime Function() now;
  CaptureRepository(this._transactions, {this.now = DateTime.now});

  @override
  Future<void> save(Capture input) async {
    final Future<void> Function(TenantRecords) apply = switch (input) {
      ContactCapture(:final card) => (rows) => importContact(rows, card),
      final DocumentCapture file => prepareDocument(file),
      final ExpenseCapture expense => prepareExpense(expense, now()),
    };
    await _transactions.write((rows) async {
      if (!input.allowed(rows.grant.can)) throw RecordUnavailable();
      await apply(rows);
    });
  }
}
