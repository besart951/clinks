import '../../data/api_failure.dart';
import '../../data/session/sign_in.dart';
import '../../domain/session/device_unlock.dart';

/// Handles a single attempt to reopen a session approved by the device.
/// Return a translation key only if the sign-in screen needs to explain why.
final class SessionRecovery {
  final SessionStartup _startup;
  const SessionRecovery(this._startup);

  Future<String?> reopen(String reason, bool Function() active) async {
    final scope = _startup.sessionScope;
    bool current() => active() && _startup.sessionScope == scope;
    if (!await _startup.hasRefresh || !current()) return null;
    final result = await _startup.unlock(reason);
    if (!current()) return null;
    if (result != DeviceUnlock.confirmed) return result.messageKey;
    try {
      await _startup.refresh();
      if (current() && _startup.signedIn) await _startup.loadTenants();
    } on NetworkUnavailable {
      if (!current()) return null;
      final opened = await _startup.restoreOffline();
      if (!opened && current()) return 'ui.mobile.reopen_online';
    }
    return null;
  }
}
