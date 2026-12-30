import '../rows.dart';

enum PendingKind { audit, sync }

typedef QueuedRequest = ({String id, PendingKind kind, RowData body});
typedef SaveRejection = Future<void> Function(
  String id,
  RowData body,
  String failure,
);

abstract interface class PendingQueue {
  Future<void> addAudit(RowData body);
  Future<List<QueuedRequest>> load(int limit, {String? retry});
  Future<void> complete(String id);
  Future<void> reject(String id, String failure);
  Future<void> discardRejected(String id);
}
