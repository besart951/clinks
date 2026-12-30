import 'dart:convert';

import 'package:biometric_signature/biometric_signature.dart';

import '../../domain/session/phone_pairing.dart';

class DeviceKeys implements SigningKeys {
  final vault = BiometricSignature();
  @override
  Future<String> create(String alias, String prompt) async {
    final created = await vault.createKeys(
      config: CreateKeysConfig(
        enforceBiometric: true,
        useDeviceCredentials: false,
        requireAuthentication: true,
      ),
      keyAlias: alias,
      promptMessage: prompt,
    );
    if (created.publicKey == null) throw const FormatException();
    return created.publicKey!;
  }

  @override
  Future<void> remove(String alias) async {
    await vault.deleteKeys(keyAlias: alias);
  }

  String encode(List<int> bytes) => base64Url.encode(bytes).replaceAll('=', '');
  @override
  Future<String> prove(String alias, String text, String prompt) async {
    final entry =
        '${encode(utf8.encode('{"alg":"RS256"}'))}.${encode(utf8.encode(text))}';
    final signature = await vault.createSignature(
      keyAlias: alias,
      payload: entry,
      promptMessage: prompt,
    );
    if (signature.signature == null) throw const FormatException();
    return '$entry.${encode(base64Decode(signature.signature!))}';
  }
}
