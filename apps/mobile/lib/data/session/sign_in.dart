import '../../domain/session/device_unlock.dart';
import '../../domain/session/tenant.g.dart';

abstract interface class SessionStartup {
  int get sessionScope;
  bool get signedIn;
  Future<bool> get hasRefresh;
  Future<DeviceUnlock> unlock(String reason);
  Future<void> refresh();
  Future<void> loadTenants();
  Future<bool> restoreOffline();
}

abstract interface class SignIn {
  bool get signedIn;

  /// An authenticated token can precede its verified directory after a network failure.
  bool get directoryReady;
  bool get needsCode;
  List<TenantSummary> get tenants;
  Future<void> login(String email, String password);
  Future<void> confirm(String code);
  void cancelChallenge();
  Future<void> loadTenants();
  Future<void> open(TenantSummary tenant);
  Future<void> leave();
  Future<void> logout();
  Future<void> close();
}
