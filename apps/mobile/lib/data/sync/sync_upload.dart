import 'package:powersync/powersync.dart';

import '../transport.dart';
import 'pending_queue.dart';

class SyncUpload {
  final SaveRejection saveRejection;
  final bool Function() valid;
  final Future<bool> Function() canUpload;
  final SendCommand authorized;
  SyncUpload({
    required this.saveRejection,
    required this.valid,
    required this.canUpload,
    required this.authorized,
  });
  static const _permanentSyncStatuses = {400, 403, 404, 409, 410, 413};

  Future<void> uploadTransaction(
    CrudTransaction tx,
    Future<CrudBatch?> Function({int limit}) readBatch,
  ) async {
    final batch = tx.crud.length > 500 ? await readBatch(limit: 500) : null;
    if (tx.crud.length > 500 && batch == null) return;
    final entries = batch?.crud ?? tx.crud;
    final operations = [
      for (final op in entries)
        {
          'op': op.op.json,
          'table': op.table,
          'id': op.id,
          if (op.opData != null) 'data': op.opData,
        },
    ];
    if (!valid() || !await canUpload() || !valid()) return;
    try {
      await authorized('/sync/write', body: {'ops': operations});
    } on ApiFailure catch (error) {
      if (!_permanentSyncStatuses.contains(error.status) || !valid()) {
        rethrow;
      }
      await saveRejection('crud-${entries.first.clientId}', {
        'ops': operations,
      }, error.message);
    }
    if (!valid()) return;
    await (batch?.complete ?? tx.complete)();
  }
}
