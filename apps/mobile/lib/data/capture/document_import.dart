import 'dart:convert';

import '../../domain/capture/capture.dart';
import '../local/records.dart';

/// Encode before acquiring SQLite's writer lock. The uploader comes from the checked transaction.
Future<String> Function(TenantRecords) prepareDocument(
  DocumentCapture document, {
  String? expenseId,
}) {
  final data = 'data:application/pdf;base64,${base64Encode(document.bytes)}';
  final targets = jsonEncode([
    if (expenseId != null) {'kind': 'expense', 'id': expenseId},
  ]);
  return (rows) => rows.insert('documents', {
    'name': '${document.title}.pdf',
    'mime_type': 'application/pdf',
    'size': document.bytes.length,
    'data_url': data,
    'targets': targets,
    'uploaded_by': rows.grant.user,
  });
}
