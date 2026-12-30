import 'dart:convert';

import '../../domain/session/phone_pairing.dart';
import '../secrets/secret_slot.dart';

/// A confirmed device uses the original plain alias. Only a resumable
/// confirmation needs a registration ID as well.
final class StoredPairing implements PairingStore {
  final SecretSlot slot;
  StoredPairing(this.slot);

  PhoneRegistration _decode(String raw) {
    if (!raw.startsWith('{')) return (alias: raw, pendingId: null);
    final value = jsonDecode(raw) as Map<String, Object?>;
    return (alias: value['alias'] as String, pendingId: value['id'] as String);
  }

  String? _encode(PhoneRegistration? value) {
    if (value == null) return null;
    return value.pendingId == null
        ? value.alias
        : jsonEncode({'id': value.pendingId, 'alias': value.alias});
  }

  @override
  Future<PhoneRegistration?> read() async {
    final value = await slot.read();
    return value == null ? null : _decode(value);
  }

  @override
  Future<bool> replace(PhoneRegistration? expected, PhoneRegistration? next) =>
      slot.replaceIf(
        (raw) => (raw == null ? null : _decode(raw)) == expected,
        _encode(next),
      );
}
