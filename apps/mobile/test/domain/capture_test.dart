import 'package:clinks_mobile/domain/capture/capture.dart';
import 'package:clinks_mobile/domain/capture/scan_kind.dart';
import 'package:clinks_mobile/domain/capture/swiss_bill.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const bill = SwissBill('CH', 'Test', '', '10.00', 'CHF', '');
  test(
    'reviewing a code does not authorize saving an expense or its attachment',
    () {
      final rights = {'finance.read'};
      final standalone = ExpenseCapture.bill(
        code: bill,
        amount: 1000,
        vendor: 'A',
      );
      final attached = ExpenseCapture.bill(
        code: bill,
        amount: 1000,
        vendor: 'A',
        original: DocumentCapture('Original', [1]),
      );
      expect(ScanKind.bill.canRead(rights.contains), true);
      expect(standalone.allowed(rights.contains), false);
      rights.add('finance.write');
      expect(standalone.allowed(rights.contains), true);
      expect(attached.allowed(rights.contains), false);
      rights.add('documents.write');
      expect(attached.allowed(rights.contains), true);
    },
  );
  test(
    'rejects changes to a fixed QR amount and refuses foreign currencies',
    () {
      expect(
        () => ExpenseCapture.bill(code: bill, amount: 1001, vendor: 'A'),
        throwsFormatException,
      );
      expect(
        () => ExpenseCapture.bill(
          code: const SwissBill('CH', 'Test', '', '', 'EUR', ''),
          amount: 1200,
          vendor: 'A',
        ),
        throwsFormatException,
      );
      expect(
        () => ExpenseCapture.bill(code: bill, amount: 1000, vendor: ' '),
        throwsFormatException,
      );
    },
  );
  test(
    'a reviewed receipt owns an immutable PDF, a name and positive rappen',
    () {
      final bytes = [1, 2];
      final receipt = DocumentCapture(' Test ', bytes);
      bytes[0] = 3;
      expect(receipt.bytes, [1, 2]);
      expect(() => receipt.bytes[0] = 5, throwsUnsupportedError);
      expect(() => DocumentCapture(' ', [1]), throwsFormatException);
      expect(() => DocumentCapture('Test', []), throwsFormatException);
      expect(
        () => DocumentCapture(
          'Test',
          List.filled(DocumentCapture.maxBytes + 1, 1),
        ),
        throwsFormatException,
      );
      expect(
        () => ExpenseCapture.receipt(receipt: receipt, amount: 0, vendor: 'A'),
        throwsFormatException,
      );
      expect(
        ExpenseCapture.receipt(
          receipt: receipt,
          amount: 1,
          vendor: 'A',
        ).description,
        'Test',
      );
    },
  );
}
