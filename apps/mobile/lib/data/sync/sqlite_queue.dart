import 'dart:convert';

import 'package:powersync/powersync.dart' hide uuid;

import '../ids.dart';
import '../local/workspace_writes.dart';
import '../rows.dart';
import 'pending_queue.dart';

/// The queue is local to the original encrypted PowerSync database. A change
/// of session cancels pending writes before the transaction can commit.
class SqliteQueue implements PendingQueue {
  final PowerSyncDatabase _db;
  final void Function() _guard;
  final WorkspaceWrites _writes;
  SqliteQueue(this._writes, this._db, this._guard);

  Future<void> _write(String sql, List<Object?> parameters) => _writes
      .transaction(_db, _guard, (execute, _) => execute(sql, parameters));

  @override
  Future<void> addAudit(RowData body) => _write(
    "INSERT INTO pending_actions (id,kind,payload) VALUES (?,'audit',?)",
    [uuid(), jsonEncode(body)],
  );

  Future<void> saveRejection(String id, RowData body, String failure) => _write(
    "INSERT OR REPLACE INTO pending_actions (id,kind,payload,failure) VALUES (?,'sync',?,?)",
    [id, jsonEncode(body), failure],
  );

  @override
  Future<List<QueuedRequest>> load(int limit, {String? retry}) async {
    _guard();
    final rows = await _db.getAll(
      retry == null
          ? 'SELECT * FROM pending_actions WHERE failure IS NULL ORDER BY id LIMIT ?'
          : 'SELECT * FROM pending_actions WHERE id=?',
      [retry ?? limit],
    );
    _guard();
    return [
      for (final row in rows)
        (
          id: row.id,
          kind: PendingKind.values.byName(row.text('kind')),
          body: jsonDecode(row.text('payload')) as RowData,
        ),
    ];
  }

  @override
  Future<void> complete(String id) =>
      _write('DELETE FROM pending_actions WHERE id=?', [id]);

  @override
  Future<void> reject(String id, String failure) =>
      _write('UPDATE pending_actions SET failure=? WHERE id=?', [failure, id]);

  @override
  Future<void> discardRejected(String id) => _write(
    "DELETE FROM pending_actions WHERE id=? AND kind='sync' AND failure IS NOT NULL",
    [id],
  );
}
