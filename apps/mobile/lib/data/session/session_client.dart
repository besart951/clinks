import '../rows.dart';

/// Login and tenant selection can replace a session. Neither needs to read
/// refresh tokens or access device storage.
abstract interface class SessionBinding {
  int get scope;
  Future<void> adopt(RowData session);
}

abstract interface class AccountSession implements SessionBinding {
  Future<RowData> authenticate(String path, RowData body);
  Future<Object?> authorized(String path, {void Function()? guard});
}

abstract interface class WorkspaceSession implements SessionBinding {
  bool get signedIn;
  String? get scopeKey;
  Future<bool> get hasRefresh;
  Future<void> refresh();
  void invalidate();
  Future<String?> validToken(DateTime now);
  Future<Object?> authorized(
    String path, {
    RowData? body,
    bool delete = false,
    required void Function() guard,
  });
}
