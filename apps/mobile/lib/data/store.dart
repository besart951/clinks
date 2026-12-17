import 'dart:async';

import 'package:powersync/powersync.dart' hide uuid;

import '../access.dart';
import '../common.dart';
import '../schema.g.dart';

abstract interface class WorkspaceReader {
  WorkspaceAccess get grant;
  Stream<Map<String, Rows>> watch();
}

class WorkspaceStore {
  final PowerSyncDatabase db;
  final WorkspaceAccess grant;
  final void Function() guard;
  WorkspaceStore(this.db, this.grant, this.guard);
  static final fields = {
    for (final table in workspaceSchema.tables)
      table.name: {for (final column in table.columns) column.name},
  };
  Future<String> insert(String table, RowData data, {String? id}) async {
    guard();
    final key = id ?? uuid();
    final values = {'tenant_id': grant.tenant.id, ...data};
    if (!fields[table]!.containsAll(values.keys)) throw ArgumentError(table);
    await db.execute(
      'INSERT INTO $table (id,${values.keys.join(",")}) VALUES (?,${values.keys.map((_) => "?").join(",")})',
      [key, ...values.values],
    );
    return key;
  }

  Future<void> update(String table, String id, RowData values) async {
    guard();
    if (!fields[table]!.containsAll(values.keys)) throw ArgumentError(table);
    await db.execute(
      'UPDATE $table SET ${values.keys.map((k) => "$k=?").join(",")} WHERE id=? AND tenant_id=?',
      [...values.values, id, grant.tenant.id],
    );
  }

  Stream<Rows> observe(String table, {String? party, String? visit}) {
    guard();
    final own =
        table.startsWith('work_time') ||
        table == 'employee_target_times' ||
        table == 'notifications';
    final local = table == 'users' || table == 'pending_actions';
    final columns = switch (table) {
      'pending_actions' => 'id,kind,failure',
      'parties' => 'id,display_name,archived',
      'users' => 'id,first_name,last_name',
      'work_time_days' => 'date,kind',
      'employee_target_times' => 'valid_from,weekly_target_minutes',
      _ => '*',
    };
    final sort = switch (table) {
      'appointments' => ' ORDER BY starts_at',
      'work_time_blocks' => ' ORDER BY starts_at DESC',
      'tasks' => ' ORDER BY due_date IS NULL,due_date,title',
      'vital_signs' => ' ORDER BY measured_at DESC',
      'care_orders' => ' ORDER BY valid_from DESC,id',
      _ => party != null ? ' ORDER BY created_at DESC' : '',
    };
    if (table != 'pending_actions' && !fields.containsKey(table)) {
      throw ArgumentError(table);
    }
    final filters = [
      if (!local) 'tenant_id=?',
      if (own) 'user_id=?',
      if (party != null) 'party_id=?',
      if (visit != null) 'appointment_id=?',
    ];
    final where = filters.isEmpty ? '' : ' WHERE ${filters.join(" AND ")}';
    return db
        .watch(
          'SELECT $columns FROM $table$where$sort',
          parameters: [
            if (!local) grant.tenant.id,
            if (own) grant.user,
            ?party,
            ?visit,
          ],
        )
        .map((rows) {
          guard();
          return List<RowData>.unmodifiable(
            rows.map((r) => Map<String, dynamic>.unmodifiable(r)),
          );
        });
  }
}

/// One subscription per projection. Keep unaffected lists intact and emit only
/// after all initial queries have returned. Cancellation also closes every watch.
Stream<Map<String, Rows>> combineRows(Map<String, Stream<Rows>> sources) {
  final cache = <String, Rows>{};
  final subscriptions = <StreamSubscription<Rows>>[];
  late StreamController<Map<String, Rows>> stream;
  stream = StreamController(
    onListen: () {
      for (final entry in sources.entries) {
        subscriptions.add(
          entry.value.listen((rows) {
            cache[entry.key] = rows;
            if (cache.length == sources.length) {
              stream.add(Map.unmodifiable(cache));
            }
          }, onError: stream.addError),
        );
      }
    },
    onCancel: () async {
      await Future.wait(subscriptions.map((s) => s.cancel()));
    },
  );
  return stream.stream;
}
