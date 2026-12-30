import 'dart:io';

import '../../domain/session/phone_pairing.dart';
import '../rows.dart';
import '../transport.dart';

class RemotePhoneApi implements PhoneApi {
  final Request send;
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
    ) as RowData;
    return (
      id: data.id,
      codes: List<String>.unmodifiable(data['recoveryCodes'] as List),
    );
  }

  @override
  Future<void> confirm(String id, String proof) async {
    try {
      await send('/me/phones/confirm', body: {'id': id, 'proof': proof});
    } on ApiFailure catch (error) {
      if (error.status == 400 || error.status == 409) {
        throw PairingRejected(error.message);
      }
      rethrow;
    }
  }

  @override
  Future<void> answer(String nonce, String answer, String proof) async {
    await send(
      '/me/phones/answer',
      body: {'nonce': nonce, 'answer': answer, 'proof': proof},
    );
  }
}
