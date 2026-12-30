import 'dart:async';

import 'package:powersync/powersync.dart';

import '../../domain/sync/pending_changes.dart';
import '../rows.dart';

typedef Execute = Future<void> Function(String, List<Object?>);
typedef QueryOne = Future<RowData?> Function(String, List<Object?>);

/// Both PowerSync mutations and the local outbox must finish committing before
/// the session checks for unsent work. Stop admitting new writes during exit.
final class WorkspaceWrites {
  int _active = 0;
  Completer<void>? _drained;

  Future<T> transaction<T>(
    PowerSyncDatabase db,
    void Function() guard,
    Future<T> Function(Execute, QueryOne) change,
  ) async {
    guard();
    if (_drained != null) throw const PendingChanges();
    _active++;
    try {
      return await db.writeTransaction((tx) async {
        // Waiting for SQLite's writer lock can outlive the access grant.
        guard();
        final result = await change(tx.execute, tx.getOptional);
        guard();
        return result;
      });
    } finally {
      if (--_active == 0) _drained?.complete();
    }
  }

  /// Serialize opening and leaving even before a database has been attached.
  Future<T> whenIdle<T>(Future<T> Function() transition) async {
    if (_drained != null) throw const PendingChanges();
    final drained = _drained = Completer<void>();
    try {
      if (_active > 0) await drained.future;
      return await transition();
    } finally {
      _drained = null;
    }
  }
}
