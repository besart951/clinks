import '../../domain/session/device_unlock.dart';
import '../session/devices.dart';

abstract interface class WorkspaceSession {
  bool get offline;
  bool get accessValid;
  Future<DeviceUnlock> unlock(String reason);
  Future<bool> pendingLogins();
  Future<void> validateAccess();
  Future<bool> hasPending();
}

abstract interface class HomeSession implements DeviceAccess, WorkspaceSession {
  String get locale;
}
