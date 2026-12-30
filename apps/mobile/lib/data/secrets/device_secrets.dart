import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'secret_slot.dart';

/// Share one ordering queue for each native storage key.
final class DeviceSecrets {
  final _store = const FlutterSecureStorage();
  final _slots = <String, SecretSlot>{};

  SecretSlot open(String key) => _slots.putIfAbsent(
    key,
    () => SecretSlot(
      () => _store.read(key: key),
      (value) => value == null
          ? _store.delete(key: key)
          : _store.write(key: key, value: value),
    ),
  );
}
