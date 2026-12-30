import 'package:clinks_mobile/data/capture/capture_writer.dart';
import 'package:clinks_mobile/data/capture/document_scanner.dart';
import 'package:clinks_mobile/domain/capture/capture.dart';
import 'package:clinks_mobile/domain/capture/scan_kind.dart';
import 'package:clinks_mobile/features/capture/scan_model.dart';
import 'package:clinks_mobile/features/capture/scan_review.dart';
import 'package:flutter_test/flutter_test.dart';

class _Scanner implements DocumentScanner {
  List<int>? data;
  @override
  Future<List<int>?> scan() async => data;
}

class _Writer extends Fake implements CaptureWriter {
  int? saved;
  List<int>? contents;
  int writes = 0;
  @override
  Future<void> save(Capture input) async {
    if (++writes == 1) throw const FormatException('duplicate');
    final expense = input as ExpenseCapture;
    saved = expense.amount;
    contents = expense.document?.bytes;
  }
}

void main() {
  test(
    'does not reveal a result returned after access was withdrawn',
    () async {
      bool allowed = true;
      final scanner = _Scanner()..data = [1];
      final model = ScanModel(_Writer(), scanner, (_) => allowed);
      addTearDown(model.dispose);
      final reading = model.read(ScanKind.receipt, 'Paper', () async => null);
      allowed = false;
      expect(await reading, false);
      expect(model.kind, isNull);
      expect(model.review, isNull);
      allowed = true;
      expect(
        await model.read(ScanKind.vcard, 'Contact', () async {
          allowed = false;
          return 'BEGIN:VCARD\nFN:Lisa Keller\nEND:VCARD';
        }),
        false,
      );
      expect(model.review, isNull);
    },
  );

  test('the reviewed bytes survive scanner buffer reuse, failed writes and a retry', () async {
    final bytes = [1, 2, 3];
    final writer = _Writer();
    final model = ScanModel(writer, _Scanner()..data = bytes, (_) => true);
    addTearDown(model.dispose);
    expect(await model.read(ScanKind.receipt, 'Paper', () async => null), true);
    model.vendor = 'Test';
    model.amount = '1.40';
    expect(await model.save(), false);
    bytes[1] = 0;
    expect(await model.save(), true);
    expect(writer.contents, [1, 2, 3]);
    expect(
      () => (model.review as PaperReview).file.bytes[1] = 7,
      throwsUnsupportedError,
    );
  });

  test(
    'rejects incomplete scans before opening the review and allows a new scan',
    () async {
      final scanner = _Scanner()..data = [];
      final model = ScanModel(_Writer(), scanner, (_) => true);
      addTearDown(model.dispose);
      Future<bool> scan() =>
          model.read(ScanKind.document, 'PDF', () async => null);
      expect(await scan(), false);
      expect(model.errorKey, 'invalid');
      expect(model.kind, isNull);
      scanner.data = List.filled(DocumentCapture.maxBytes + 1, 0);
      expect(await scan(), false);
      expect(model.errorKey, 'too_large');
      expect(model.kind, isNull);
      scanner.data = [1];
      expect(await scan(), true);
      expect(model.errorKey, isNull);
    },
  );

  test('the scanner never launches a disallowed source', () async {
    final model = ScanModel(_Writer(), _Scanner(), (_) => false);
    addTearDown(model.dispose);
    bool opened = false;
    expect(
      await model.read(ScanKind.bill, 'QR', () async {
        opened = true;
        return null;
      }),
      false,
    );
    expect(opened, false);
  });

  test('refuses an amount that the expense ledger cannot store', () async {
    final writer = _Writer()..writes = 1;
    final model = ScanModel(writer, _Scanner()..data = [2], (_) => true);
    addTearDown(model.dispose);
    await model.read(ScanKind.receipt, 'Paper', () async => null);
    model.vendor = 'Test';
    model.amount = '21474836.48';
    expect(await model.save(), false);
    expect(writer.writes, 1);
    expect(model.errorKey, 'error.ws.expense.amount_limit');
    model.amount = '21474836.47';
    expect(await model.save(), true);
    expect(writer.saved, 2147483647);
    expect(await model.save(), false);
    expect(writer.writes, 2);
  });

  test(
    'cancelled scans, refused writes and retries retain the correct draft',
    () async {
      final scanner = _Scanner();
      final writer = _Writer();
      bool allowed = true;
      final model = ScanModel(
        writer,
        scanner,
        (_) => allowed,
        now: () => DateTime(2026, 12, 5),
      );
      addTearDown(model.dispose);
      Future<bool> scan() =>
          model.read(ScanKind.receipt, 'Test', () async => null);
      expect(await scan(), false);
      expect(model.kind, isNull);
      scanner.data = [1, 2];
      expect(await scan(), true);
      model.vendor = 'Beispiel';
      model.amount = '12,30';
      expect(await model.save(), false);
      expect(model.errorKey, 'duplicate');
      expect(model.name, 'Test 2026-12-05');
      expect((model.review as PaperReview).file.bytes, [1, 2]);
      allowed = false;
      expect(await model.save(), false);
      expect(writer.writes, 1);
      allowed = true;
      expect(await model.save(), true);
      expect(writer.saved, 1230);
    },
  );
}
