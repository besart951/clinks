import 'package:local_auth/local_auth.dart';

import '../../domain/session/device_unlock.dart';
export '../../domain/session/device_unlock.dart';

class DeviceLock {
  const DeviceLock({this.authenticate = _authenticate});

  final Future<bool> Function(String reason) authenticate;

  static Future<bool> _authenticate(String reason) => LocalAuthentication()
      .authenticate(localizedReason: reason, persistAcrossBackgrounding: true);

  Future<DeviceUnlock> unlock(String reason) async {
    try {
      return await authenticate(reason)
          ? DeviceUnlock.confirmed
          : DeviceUnlock.cancelled;
    } on LocalAuthException catch (error) {
      return switch (error.code) {
        LocalAuthExceptionCode.noCredentialsSet => DeviceUnlock.setupRequired,
        LocalAuthExceptionCode.userCanceled ||
        LocalAuthExceptionCode.systemCanceled => DeviceUnlock.cancelled,
        _ => DeviceUnlock.unavailable,
      };
    } catch (_) {
      // Keep platform errors local and never treat an exception as consent.
      return DeviceUnlock.unavailable;
    }
  }
}
