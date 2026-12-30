import 'dart:async';

abstract interface class PushPreferences {
  bool get available;
  bool get login;
  bool get activity;
  Future<void> change(bool login, bool activity);
  Future<void> load();
}

abstract interface class PushProvider {
  Future<void> connect(bool ask);
  Future<String?> token();
  Stream<String> get renewals;
  Future<void> disable();
}
