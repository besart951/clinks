import 'dart:io';

import 'package:cunning_document_scanner/cunning_document_scanner.dart';

import '../data/capture/document_scanner.dart';
import '../domain/capture/capture.dart';

class NativeDocumentScanner implements DocumentScanner {
  const NativeDocumentScanner();
  @override
  Future<List<int>?> scan() async {
    try {
      final result = await CunningDocumentScanner.scanDocuments(
        output: ScanOutput.pdf,
      );
      if (result?.pdf == null) return null;
      final file = File(result!.pdf!);
      if (result.discardedPages > 0 ||
          await file.length() > DocumentCapture.maxBytes) {
        throw const FormatException('too_large');
      }
      return await file.readAsBytes();
    } finally {
      await CunningDocumentScanner.cleanCache();
    }
  }
}
