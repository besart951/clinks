import 'package:powersync/powersync.dart' hide uuid;

import '../../domain/session/workspace_access.dart';
import '../ids.dart';
import '../rows.dart';
import 'record_source.dart';
import 'records.dart';
import 'schema.g.dart';
import 'workspace_writes.dart';

final _fields = {
  for (final table in workspaceSchema.tables)
    table.name: {for (final column in table.columns) column.name},
};

void _tenantTable(String table) {
  if (_fields[table]?.contains('tenant_id') != true) throw ArgumentError(table);
}

void _validate(String table, RowData values) {
  _tenantTable(table);
  if (values.containsKey('tenant_id') ||
      !_fields[table]!.containsAll(values.keys)) {
    throw ArgumentError(table);
  }
}

/// SQL and the tenant key live here. Commands only provide domain columns.
class _Records implements TenantRecords {
  @override
  final WorkspaceAccess grant;
  final Execute _execute;
  final QueryOne _query;
  _Records(this.grant, this._execute, this._query);

  @override
  Future<RowData?> first(
    String table,
    String condition,
    List<Object?> parameters, {
    String? orderBy,
  }) {
    _tenantTable(table);
    final order = orderBy == null ? '' : ' ORDER BY $orderBy';
    return _query(
      'SELECT * FROM $table WHERE tenant_id=? AND ($condition)$order LIMIT 1',
      [grant.tenant.id, ...parameters],
    );
  }

  @override
  Future<String> insert(String table, RowData data, {String? id}) async {
    _validate(table, data);
    final key = id ?? uuid();
    final values = {'tenant_id': grant.tenant.id, ...data};
    await _execute(
      'INSERT INTO $table (id,${values.keys.join(",")}) VALUES (?,${values.keys.map((_) => "?").join(",")})',
      [key, ...values.values],
    );
    return key;
  }

  @override
  Future<void> update(String table, String id, RowData values) async {
    _validate(table, values);
    if (values.isEmpty) return;
    await _execute(
      'UPDATE $table SET ${values.keys.map((k) => "$k=?").join(",")} WHERE id=? AND tenant_id=?',
      [...values.values, id, grant.tenant.id],
    );
  }
}

class WorkspaceStore implements ObservableRecords, TenantRecords, Transactions {
  final PowerSyncDatabase _db;
  @override
  final WorkspaceAccess grant;
  final void Function() _guard;
  final WorkspaceWrites _writes;
  WorkspaceStore(this._writes, this._db, this.grant, this._guard);

  @override
  Future<T> write<T>(Future<T> Function(TenantRecords) action) =>
      _writes.transaction(
        _db,
        _guard,
        (execute, first) => action(_Records(grant, execute, first)),
      );

  @override
  Future<String> insert(String table, RowData data, {String? id}) =>
      write((rows) => rows.insert(table, data, id: id));
  @override
  Future<void> update(String table, String id, RowData values) =>
      write((rows) => rows.update(table, id, values));

  @override
  Future<RowData?> first(
    String table,
    String condition,
    List<Object?> parameters, {
    String? orderBy,
  }) async {
    _guard();
    final row = await _Records(
      grant,
      _db.execute,
      _db.getOptional,
    ).first(table, condition, parameters, orderBy: orderBy);
    _guard();
    return row;
  }

  @override
  Stream<Rows> observe(RecordSource source, {String? party, String? visit}) {
    _guard();
    final table = source.name;
    final own = source.own;
    final local = table == 'users' || table == 'pending_actions';
    if (!local) _tenantTable(table);
    final fields = _fields[table];
    final needed = {
      ...source.columns,
      for (final order in source.order) order.column,
      if (own) 'user_id',
      if (party != null) 'party_id',
      if (visit != null) 'appointment_id',
    }..remove('id');
    if (fields == null ||
        source.columns.isEmpty ||
        !fields.containsAll(needed)) {
      throw ArgumentError(table);
    }
    final columns = source.columns.join(',');
    final ordering = [
      for (final order in source.order) ...[
        if (order.nullsLast) '${order.column} IS NULL',
        order.descending ? '${order.column} DESC' : order.column,
      ],
    ];
    final sort = ordering.isEmpty ? '' : ' ORDER BY ${ordering.join(",")}';
    final filters = [
      if (!local) 'tenant_id=?',
      if (own) 'user_id=?',
      if (party != null) 'party_id=?',
      if (visit != null) 'appointment_id=?',
    ];
    final where = filters.isEmpty ? '' : ' WHERE ${filters.join(" AND ")}';
    return _db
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
          _guard();
          return List<RowData>.unmodifiable(
            rows.map((r) => Map<String, Object?>.unmodifiable(r)),
          );
        });
  }
}
