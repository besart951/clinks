import 'dart:convert';

import 'package:powersync/powersync.dart';

import 'transport.dart';
import '../access.dart';

class SyncUpload {
  final PowerSyncDatabase? db;
  final bool Function() valid;
  final Future<PowerSyncCredentials?> Function() fetchCredentials;
  final Future<dynamic> Function(String, {RowData? body}) authorized;
  SyncUpload({
    required this.db,
    required this.valid,
    required this.fetchCredentials,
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
    await fetchCredentials();
    if (!valid()) return;
    try {
      await authorized('/sync/write', body: {'ops': operations});
    } on ApiFailure catch (error) {
      final db = this.db;
      if (!_permanentSyncStatuses.contains(error.status) ||
          db == null ||
          !valid()) {
        rethrow;
      }
      // A rejected mutation stays recoverable in the same encrypted tenant database.
      await db.execute(
        'INSERT OR REPLACE INTO pending_actions (id,kind,payload,failure) VALUES (?,?,?,?)',
        [
          'crud-${entries.first.clientId}',
          'sync',
          jsonEncode({'ops': operations}),
          error.message,
        ],
      );
    }
    if (!valid()) return;
    await (batch?.complete ?? tx.complete)();
  }
}
