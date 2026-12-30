import '../../domain/session/phone_pairing.dart';
import '../rows.dart';
import '../secrets/secret_slot.dart';
import '../transport.dart';
import 'devices.dart';
import 'phone_api.dart';
import 'stored_pairing.dart';

typedef DeviceSession = ({String user, int scope});

/// A device screen belongs to the login that opened it, including while a
/// biometric prompt, QR scanner or confirmation dialog is on top of the app.
class RemoteDevices implements DeviceRepository {
  final Request _send;
  final Future<void> Function(String) delete;
  final SigningKeys Function() makeKeys;
  final String Function() newAlias;
  final DeviceSession Function() _session;
  final DeviceSession _owner;
  final SecretProvider secrets;
  RemoteDevices({
    required this._send,
    required this.delete,
    required this.makeKeys,
    required this.newAlias,
    required DeviceSession Function() session,
    required this.secrets,
  }) : _session = session,
       _owner = session();

  void _requireSession() {
    if (_session() != _owner) throw StateError('Device session changed');
  }

  Future<Object?> _request(String path, {RowData? body}) async {
    _requireSession();
    final response = await _send(path, body: body);
    _requireSession();
    return response;
  }

  @override
  PairingFlow phonePairing() {
    _requireSession();
    return PhonePairing(
      keys: makeKeys(),
      api: RemotePhoneApi(_request),
      newAlias: newAlias,
      store: StoredPairing(secrets('phone.${_owner.user}')),
    );
  }

  @override
  Future<PhoneStatus> phoneStatus() async {
    final data = await _request('/me/phones') as RowData;
    return (
      devices: List<PairedDevice>.unmodifiable(
        (data['devices'] as List? ?? const <RowData>[]).cast<RowData>().map(
          (d) =>
              (id: d.id, label: d.text('label'), current: d['current'] == true),
        ),
      ),
      requests: List<LoginRequest>.unmodifiable(
        (data['requests'] as List).cast<RowData>().map(
          (r) => (nonce: r.text('nonce'), label: r.text('label')),
        ),
      ),
    );
  }

  @override
  Future<List<BrowserSession>> listSessions() async {
    final sessions = (await _request('/me/sessions') as List).cast<RowData>();
    return List.unmodifiable(
      sessions.map(
        (s) => (
          id: s.id,
          device: s.text('device'),
          ip: s.optionalText('ip'),
          current: s['current'] == true,
        ),
      ),
    );
  }

  @override
  Future<void> revokePhone(String id) async {
    await _request('/me/phones/revoke', body: {'id': id});
  }

  @override
  Future<void> endSession(String id) async {
    _requireSession();
    await delete('/me/sessions/$id');
  }
}
