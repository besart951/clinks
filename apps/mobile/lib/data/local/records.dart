import '../../domain/session/workspace_access.dart';
import '../rows.dart';
import 'record_source.dart';

abstract interface class RowWriter {
  Future<String> insert(String table, RowData data, {String? id});
  Future<void> update(String table, String id, RowData values);
}

abstract interface class RecordReader {
  WorkspaceAccess get grant;
  Future<RowData?> first(
    String table,
    String condition,
    List<Object?> parameters, {
    String? orderBy,
  });
}

abstract interface class TenantRecords implements RecordReader, RowWriter {}

abstract interface class ObservableRecords implements RecordReader {
  Stream<Rows> observe(RecordSource source, {String? party, String? visit});
}

/// A command either commits every change to its original tenant or rolls back.
abstract interface class Transactions {
  Future<T> write<T>(Future<T> Function(TenantRecords) action);
}
