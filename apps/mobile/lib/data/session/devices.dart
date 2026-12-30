import '../../domain/session/phone_pairing.dart';
import 'push.dart';

typedef PairedDevice = ({String id, String label, bool current});
typedef LoginRequest = ({String nonce, String label});
typedef BrowserSession = ({String id, String device, String? ip, bool current});
typedef PhoneStatus = ({
  List<PairedDevice> devices,
  List<LoginRequest> requests,
});

abstract interface class DeviceAccess {
  DeviceRepository get devices;
  PushPreferences get push;
  Future<void> validateAccess();
}

abstract interface class DeviceRepository {
  PairingFlow phonePairing();
  Future<PhoneStatus> phoneStatus();
  Future<List<BrowserSession>> listSessions();
  Future<void> revokePhone(String id);
  Future<void> endSession(String id);
}
