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

typedef PhoneRegistration = ({String alias, String? pendingId});

final class Pairing {
  final String id;
  final String alias;
  final List<String> codes;
  final PhoneRegistration? _previous;
  const Pairing._(this.id, this.alias, this.codes, this._previous);
  // The server can return zero new codes when the account already has some.
  bool get restored => _previous?.pendingId != null;
  PhoneRegistration get _registration => (pendingId: id, alias: alias);
}

final class PairingRejected implements Exception {
  final String message;
  const PairingRejected(this.message);
}

abstract interface class PairingStore {
  Future<PhoneRegistration?> read();
  Future<bool> replace(PhoneRegistration? expected, PhoneRegistration? next);
}

abstract interface class PairingFlow {
  Future<Pairing> begin(String raw, String prompt);
  Future<void> activate(Pairing pair, String prompt);
  Future<void> abandon(Pairing pair);
  Future<Pairing?> pending();
  Future<void> answer(String nonce, String answer, String prompt);
}

/// Only an acknowledged pairing is resumable. Neither QR tokens nor recovery codes go to disk.
final class PhonePairing implements PairingFlow {
  final SigningKeys _keys;
  final PhoneApi _api;
  final String Function() _newAlias;
  final PairingStore _store;
  PhonePairing({
    required this._keys,
    required this._api,
    required this._newAlias,
    required this._store,
  });

  @override
  Future<Pairing> begin(String raw, String prompt) async {
    if (!RegExp(r'^clinks:pair:[\w-]{43}$').hasMatch(raw)) {
      throw const FormatException();
    }
    final token = raw.split(':').last;
    final previous = await _store.read();
    if (previous?.pendingId != null) throw StateError('Pairing in progress');
    final alias = _newAlias();
    final publicKey = await _keys.create(alias, prompt);
    try {
      final proof = await _keys.prove(alias, 'clinks.pair.$token', prompt);
      final staged = await _api.stage(token, publicKey, proof);
      return Pairing._(
        staged.id,
        alias,
        List.unmodifiable(staged.codes),
        previous,
      );
    } catch (_) {
      await _keys.remove(alias);
      rethrow;
    }
  }

  @override
  Future<void> activate(Pairing pair, String prompt) async {
    final proof = await _keys.prove(
      pair.alias,
      'clinks.confirm.${pair.id}',
      prompt,
    );
    final pending = pair._registration;
    final active = (pendingId: null, alias: pair.alias);
    // The prompt may have outlived this screen. Claim only the state we
    // observed when staging or the exact same attempt after a lost response.
    if (!await _store.replace(pair._previous, pending)) {
      final current = await _store.read();
      if (current == active) return;
      if (current != pending) throw StateError('Registration changed');
    }
    try {
      await _api.confirm(pair.id, proof);
    } on PairingRejected {
      if (await _store.replace(pending, null)) await _keys.remove(pair.alias);
      rethrow;
    }
    await _store.replace(pending, active);
  }

  @override
  Future<void> abandon(Pairing pair) async {
    if ((await _store.read())?.alias != pair.alias) {
      await _keys.remove(pair.alias);
    }
  }

  @override
  Future<Pairing?> pending() async {
    final entry = await _store.read();
    if (entry == null || entry.pendingId == null) return null;
    return Pairing._(entry.pendingId!, entry.alias, const [], entry);
  }

  @override
  Future<void> answer(String nonce, String answer, String prompt) async {
    final entry = await _store.read();
    if (entry == null) throw const FormatException();
    final alias = entry.alias;
    final proof = await _keys.prove(
      alias,
      'clinks.login.$nonce.$answer',
      prompt,
    );
    await _api.answer(nonce, answer, proof);
  }
}
