import 'rows.dart';

export 'api_failure.dart';

typedef Request = Future<Object?> Function(String path, {RowData? body});
typedef SendCommand = Future<void> Function(String path, {RowData? body});

abstract interface class Transport {
  Future<Object?> request(
    String path,
    String? token, {
    RowData? body,
    bool delete = false,
  });
}
