import '../../domain/capture/capture.dart';
import '../../domain/capture/swiss_bill.dart';
import '../../domain/shared/dates.dart';
import '../ids.dart';
import '../local/records.dart';
import 'document_import.dart';

Future<void> _checkReference(RecordReader rows, SwissBill? bill) async {
  if (bill != null && bill.reference.isNotEmpty) {
    final reference = '${bill.iban} · ${bill.reference}';
    if (await rows.first(
          'expenses',
          'description=? OR instr(description,?)=1',
          [reference, '$reference · '],
        ) !=
        null) {
      throw const FormatException('duplicate');
    }
  }
}

Future<void> Function(TenantRecords) prepareExpense(
  ExpenseCapture input,
  DateTime date,
) {
  final id = uuid();
  final file = input.document;
  final attach = file == null ? null : prepareDocument(file, expenseId: id);
  return (rows) async {
    await _checkReference(rows, input.bill);
    final receipt = await attach?.call(rows);
    await rows.insert('expenses', {
      'date': dayKey(date),
      'description': input.description,
      'supplier': input.vendor,
      'category': 'other',
      'amount': input.amount,
      'vat_rate': 0,
      'receipt_id': receipt,
      'status': 'open',
    }, id: id);
  };
}
