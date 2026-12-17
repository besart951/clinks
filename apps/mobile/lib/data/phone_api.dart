import 'dart:io';

import '../access.dart';
import '../domain/phone_pairing.dart';

class RemotePhoneApi implements PhoneApi {
  final Future<dynamic> Function(String, {RowData? body}) send;
  RemotePhoneApi(this.send);
  @override
  Future<({String id, List<String> codes})> stage(
    String token,
    String publicKey,
    String proof,
  ) async {
    final data = await send(
      '/me/phones/pair',
      body: {
        'token': token,
        'publicKey': publicKey,
        'proof': proof,
        'label': Platform.isIOS ? 'iPhone' : 'Android',
      },
    );
    return (
      id: data['id'] as String,
      codes: List<String>.from(data['recoveryCodes']),
    );
  }

  @override
  Future<void> confirm(String id, String proof) async {
    await send('/me/phones/confirm', body: {'id': id, 'proof': proof});
  }

  @override
  Future<void> answer(String nonce, String answer, String proof) async {
    await send(
      '/me/phones/answer',
      body: {'nonce': nonce, 'answer': answer, 'proof': proof},
    );
  }
}
