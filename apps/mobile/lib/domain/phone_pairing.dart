import 'dart:convert';

abstract interface class SigningKeys {
  Future<String> create(String alias, String prompt);
  Future<String> prove(String alias, String text, String prompt);
  Future<void> remove(String alias);
}

abstract interface class PhoneApi {
  Future<({String id, List<String> codes})> stage(
    String token,
    String publicKey,
    String proof,
  );
  Future<void> confirm(String id, String proof);
  Future<void> answer(String nonce, String answer, String proof);
}

typedef Pairing = ({String id, String alias, List<String> codes});

/// Only an acknowledged pairing is resumable. Neither QR tokens nor recovery codes go to disk.
class PhonePairing {
  final SigningKeys keys;
  final PhoneApi api;
  final String Function() newAlias;
  final Future<String?> Function() read;
  final Future<void> Function(String value) save;
  PhonePairing({
    required this.keys,
    required this.api,
    required this.newAlias,
    required this.read,
    required this.save,
  });

  Future<Pairing> begin(String raw, String prompt) async {
    if (!RegExp(r'^clinks:pair:[\w-]{43}$').hasMatch(raw)) {
      throw const FormatException();
    }
    final token = raw.split(':').last;
    final alias = newAlias();
    final publicKey = await keys.create(alias, prompt);
    try {
      final proof = await keys.prove(alias, 'clinks.pair.$token', prompt);
      final staged = await api.stage(token, publicKey, proof);
      return (id: staged.id, alias: alias, codes: staged.codes);
    } catch (_) {
      await keys.remove(alias);
      rethrow;
    }
  }

  Future<void> activate(Pairing pair, String prompt) async {
    final proof = await keys.prove(
      pair.alias,
      'clinks.confirm.${pair.id}',
      prompt,
    );
    await save(jsonEncode({'id': pair.id, 'alias': pair.alias}));
    await api.confirm(pair.id, proof);
    await save(pair.alias);
  }

  Future<Pairing?> pending() async {
    final value = await read();
    if (value == null || !value.startsWith('{')) return null;
    final entry = jsonDecode(value);
    return (
      id: entry['id'] as String,
      alias: entry['alias'] as String,
      codes: const <String>[],
    );
  }

  Future<void> answer(String nonce, String answer, String prompt) async {
    final value = await read();
    if (value == null) throw const FormatException();
    final String alias = value.startsWith('{')
        ? jsonDecode(value)['alias']
        : value;
    final proof = await keys.prove(
      alias,
      'clinks.login.$nonce.$answer',
      prompt,
    );
    await api.answer(nonce, answer, proof);
  }
}
