/// Values at the SQLite and JSON boundaries. Decode fields once in the owning projection.
typedef RowData = Map<String, Object?>;
typedef Rows = List<RowData>;

extension RowFields on RowData {
  String text(String key) => this[key] as String;
  String? optionalText(String key) => this[key] as String?;
  String get id => text('id');
  DateTime instant(String key) => DateTime.parse(text(key)).toLocal();
}
