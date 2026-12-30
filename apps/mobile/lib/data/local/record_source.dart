/// A projection belongs to the repository that decodes it. The store validates
/// all column names and applies the tenant filter before starting the stream.
final class RecordSource {
  final String name;
  final List<String> columns;
  final List<ColumnOrder> order;
  final bool own;

  const RecordSource(
    this.name,
    this.columns, {
    this.order = const [],
    this.own = false,
  });
}

final class ColumnOrder {
  final String column;
  final bool descending;
  final bool nullsLast;
  const ColumnOrder(
    this.column, {
    this.descending = false,
    this.nullsLast = false,
  });
}
